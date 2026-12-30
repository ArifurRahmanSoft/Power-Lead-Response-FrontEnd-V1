import { DatePipe, DOCUMENT, KeyValuePipe } from '@angular/common';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, switchMap, take, takeWhile, timer } from 'rxjs';

import { PERMISSIONS, PermissionKey } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import {
  IMPORT_CANONICAL_FIELDS,
  IMPORT_FIELD_LABELS,
  LeadImportBatch,
  LeadImportRow,
} from '../../models/lead.models';
import { leadErrorDetails } from '../../services/lead-errors';
import { LeadsService } from '../../services/leads.service';

interface MappingRow {
  source: string;
  target: string;
}

const CLINIC_IMPORT_PERMISSIONS: readonly PermissionKey[] = [
  PERMISSIONS.leadsImport,
  PERMISSIONS.leadsCreate,
  PERMISSIONS.leadsAssign,
];
const FINAL_IMPORT_STATUSES = new Set(['completed', 'completed_with_errors']);

@Component({
  selector: 'app-lead-import',
  imports: [DatePipe, KeyValuePipe, RouterLink],
  templateUrl: './lead-import.component.html',
})
export class LeadImportComponent {
  private readonly leads = inject(LeadsService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly completedRefreshes = new Set<string>();

  protected readonly maxFileBytes = 5 * 1024 * 1024;
  protected readonly maxRows = 5000;
  protected readonly canonicalFields = IMPORT_CANONICAL_FIELDS;
  protected readonly canCreateImport = computed(() =>
    this.auth.hasEveryPermission(CLINIC_IMPORT_PERMISSIONS),
  );
  protected readonly file = signal<File | null>(null);
  protected readonly mappingRows = signal<MappingRow[]>([]);
  protected readonly batch = signal<LeadImportBatch | null>(null);
  protected readonly rows = signal<LeadImportRow[]>([]);
  protected readonly rowPage = signal(1);
  protected readonly rowPageSize = 25;
  protected readonly rowTotal = signal(0);
  protected readonly uploading = signal(false);
  protected readonly committing = signal(false);
  protected readonly downloading = signal(false);
  protected readonly loadingRows = signal(false);
  protected readonly loadingBatch = signal(false);
  protected readonly checkingStatus = signal(false);
  protected readonly uncertainCommit = signal(false);
  protected readonly message = signal('');
  protected readonly confirmOpen = signal(false);

  constructor() {
    const batchId = this.route.snapshot.queryParamMap.get('batch');
    if (batchId) this.recover(batchId, 'initial');
  }

  protected chooseFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const selected = input.files?.[0] || null;
    this.message.set('');
    this.batch.set(null);
    this.rows.set([]);
    this.rowTotal.set(0);
    this.uncertainCommit.set(false);
    if (!selected) {
      this.file.set(null);
      return;
    }
    if (!selected.name.toLowerCase().endsWith('.xlsx')) {
      this.message.set('Choose a macro-free .xlsx workbook.');
      input.value = '';
      return;
    }
    if (selected.size > this.maxFileBytes) {
      this.message.set('The file is larger than the configured 5 MB limit.');
      input.value = '';
      return;
    }
    this.file.set(selected);
  }

  protected addMapping(): void {
    this.mappingRows.update((rows) => [...rows, { source: '', target: '' }]);
  }

  protected updateMapping(index: number, field: keyof MappingRow, event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.mappingRows.update((rows) =>
      rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)),
    );
  }

  protected removeMapping(index: number): void {
    this.mappingRows.update((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
  }

  protected preview(): void {
    const file = this.file();
    if (!file || this.uploading() || !this.canCreateImport()) return;
    const mapping: Record<string, string> = {};
    for (const row of this.mappingRows()) {
      const source = row.source.trim();
      if (!source && !row.target) continue;
      if (!source || !row.target) {
        this.message.set('Each header mapping needs both a source header and a target field.');
        return;
      }
      if (mapping[source] || Object.values(mapping).includes(row.target)) {
        this.message.set('Source headers and target fields can each be mapped only once.');
        return;
      }
      mapping[source] = row.target;
    }
    this.uploading.set(true);
    this.message.set('');
    this.leads
      .previewImport(file, mapping)
      .pipe(
        finalize(() => this.uploading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.acceptBatch(data, false);
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { batch: data.id },
            replaceUrl: true,
          });
        },
        error: (error: unknown) =>
          void this.setError(error, 'Unable to preview this workbook.', 'preview'),
      });
  }

  protected commit(): void {
    const batch = this.batch();
    if (
      !batch ||
      batch.status !== 'previewed' ||
      this.isExpired(batch) ||
      this.committing() ||
      !this.canCreateImport()
    ) {
      return;
    }
    this.confirmOpen.set(false);
    this.committing.set(true);
    this.uncertainCommit.set(false);
    this.message.set('');
    this.leads
      .commitImport(batch.id)
      .pipe(
        finalize(() => this.committing.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data, message }) => {
          this.acceptBatch(data, false);
          this.message.set(message || 'Import completed.');
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 0) {
            this.uncertainCommit.set(true);
            this.message.set(
              'The commit response was interrupted. The commit will not be retried; checking this same batch for a confirmed backend status.',
            );
            this.recover(batch.id, 'commit');
            return;
          }
          void this.setError(error, 'Unable to commit this import.', 'commit');
        },
      });
  }

  protected downloadTemplate(): void {
    if (this.downloading() || !this.canCreateImport()) return;
    this.downloading.set(true);
    this.message.set('');
    this.leads
      .downloadImportTemplate()
      .pipe(
        finalize(() => this.downloading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => this.saveResponse(response, 'clinic-v4-template.xlsx'),
        error: (error: unknown) =>
          void this.setError(error, 'Unable to download the template.', 'download'),
      });
  }

  protected loadRowPage(page: number): void {
    const batch = this.batch();
    const pageCount = Math.max(1, Math.ceil(this.rowTotal() / this.rowPageSize));
    if (!batch || page < 1 || (this.rowTotal() > 0 && page > pageCount) || this.loadingRows()) {
      return;
    }
    this.loadingRows.set(true);
    this.leads
      .getImportRows(batch.id, page, this.rowPageSize)
      .pipe(
        finalize(() => this.loadingRows.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.rows.set(data.items);
          this.rowPage.set(data.page);
          this.rowTotal.set(data.total);
        },
        error: (error: unknown) =>
          void this.setError(error, 'Unable to load import rows.', 'status'),
      });
  }

  protected downloadErrorReport(): void {
    const batch = this.batch();
    if (!batch || !this.affectedRowCount(batch) || this.downloading()) return;
    this.downloading.set(true);
    this.message.set('');
    this.leads
      .downloadImportErrors(batch.id)
      .pipe(
        finalize(() => this.downloading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => this.saveResponse(response, `lead-import-${batch.id}-errors.xlsx`),
        error: (error: unknown) =>
          void this.setError(error, 'Unable to download the error workbook.', 'download'),
      });
  }

  protected checkStatus(): void {
    const batch = this.batch();
    if (!batch || this.checkingStatus()) return;
    this.recover(batch.id, 'manual');
  }

  protected reset(): void {
    this.file.set(null);
    this.batch.set(null);
    this.rows.set([]);
    this.rowTotal.set(0);
    this.message.set('');
    this.uncertainCommit.set(false);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { batch: null },
      replaceUrl: true,
    });
  }

  protected rowPageCount(): number {
    return Math.max(1, Math.ceil(this.rowTotal() / this.rowPageSize));
  }

  protected fieldLabel(field: string): string {
    if (field in IMPORT_FIELD_LABELS) {
      return IMPORT_FIELD_LABELS[field as keyof typeof IMPORT_FIELD_LABELS];
    }
    const label = field.replace(/_id$/, '').replaceAll('_', ' ').trim();
    return label ? label.charAt(0).toUpperCase() + label.slice(1) : 'Row';
  }

  protected valueEntries(row: LeadImportRow): Array<{ field: string; value: unknown }> {
    return Object.entries(row.values || {}).map(([field, value]) => ({ field, value }));
  }

  protected displayValue(value: unknown): string {
    if (value === true) return 'Yes';
    if (value === false) return 'No';
    if (value === null || value === undefined || value === '') return '—';
    if (Array.isArray(value)) return value.map((item) => this.displayValue(item)).join(', ');
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  protected isExpired(batch: LeadImportBatch): boolean {
    const expiresAt = Date.parse(batch.expires_at);
    return Number.isFinite(expiresAt) && expiresAt <= Date.now();
  }

  protected affectedRowCount(batch: LeadImportBatch): number {
    return batch.summary.invalid + batch.summary.duplicate + batch.summary.failed;
  }

  private recover(batchId: string, reason: 'initial' | 'commit' | 'manual'): void {
    if (this.checkingStatus()) return;
    const maxChecks = 6;
    this.checkingStatus.set(true);
    if (!this.batch()) this.loadingBatch.set(true);
    let requestFailed = false;
    timer(0, 2000)
      .pipe(
        take(maxChecks),
        switchMap(() => this.leads.getImport(batchId)),
        takeWhile(({ data }) => data.status === 'committing', true),
        finalize(() => {
          this.checkingStatus.set(false);
          this.loadingBatch.set(false);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.acceptBatch(data, true);
          if (FINAL_IMPORT_STATUSES.has(data.status)) {
            this.uncertainCommit.set(false);
            if (reason !== 'initial')
              this.message.set('Backend status confirmed: import completed.');
          } else if (data.status === 'previewed' && reason === 'commit') {
            this.uncertainCommit.set(false);
            this.message.set(
              'Backend status confirmed: this batch is still previewed and no Leads were inserted. Review it before choosing Import valid rows again.',
            );
          } else if (data.status === 'previewed' && reason === 'manual') {
            this.uncertainCommit.set(false);
            this.message.set(
              'Backend status confirmed: this batch is previewed and has not been inserted.',
            );
          }
        },
        error: (error: unknown) => {
          requestFailed = true;
          this.uncertainCommit.set(reason === 'commit' || this.uncertainCommit());
          void this.setError(error, 'Unable to recover this import batch.', 'status');
        },
        complete: () => {
          if (!requestFailed && this.batch()?.status === 'committing') {
            this.uncertainCommit.set(true);
            this.message.set(
              'The batch is still processing after the bounded status check. Its outcome is not yet confirmed; use Check status to query this same batch again.',
            );
          }
        },
      });
  }

  private acceptBatch(batch: LeadImportBatch, refreshRecoveredCompletion: boolean): void {
    const previous = this.batch();
    this.batch.set(batch);
    if (!previous || previous.id !== batch.id || previous.status !== batch.status) {
      this.rowTotal.set(batch.summary.total);
      this.loadRowPage(1);
    }
    if (
      refreshRecoveredCompletion &&
      FINAL_IMPORT_STATUSES.has(batch.status) &&
      !this.completedRefreshes.has(batch.id)
    ) {
      this.completedRefreshes.add(batch.id);
      this.leads.notifyImportCompleted();
    }
  }

  private saveResponse(response: HttpResponse<Blob>, fallbackFileName: string): void {
    const blob = response.body;
    const view = this.document.defaultView;
    if (!blob || !view) return;
    const fileName = this.responseFileName(response, fallbackFileName);
    const url = view.URL.createObjectURL(blob);
    const anchor = this.document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    view.URL.revokeObjectURL(url);
  }

  private responseFileName(response: HttpResponse<Blob>, fallback: string): string {
    const disposition = response.headers.get('content-disposition') || '';
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
    try {
      return encoded ? decodeURIComponent(encoded) : plain || fallback;
    } catch {
      return fallback;
    }
  }

  private async setError(
    error: unknown,
    fallback: string,
    operation: 'preview' | 'commit' | 'download' | 'status',
  ): Promise<void> {
    const normalized = await this.normalizeBlobError(error);
    if (normalized instanceof HttpErrorResponse) {
      if (normalized.status === 403) {
        this.message.set(
          operation === 'status'
            ? 'You do not have permission to view this import batch.'
            : 'Clinic import actions require leads.import, leads.create, and leads.assign.',
        );
        return;
      }
      if (normalized.status === 404) {
        this.message.set('This import batch was not found or is not available to your account.');
        return;
      }
    }
    const details = leadErrorDetails(normalized, fallback);
    const validation = Object.entries(details.fieldErrors)
      .map(([field, message]) => `${this.fieldLabel(field)}: ${message}`)
      .join(' ');
    const detail = validation ? `${details.message} ${validation}` : details.message;
    if (operation === 'preview' && /missing required clinic columns|template/i.test(detail)) {
      this.message.set(
        `${detail} Old general workbooks are not accepted; download a fresh clinic template.`,
      );
      return;
    }
    this.message.set(detail);
  }

  private async normalizeBlobError(error: unknown): Promise<unknown> {
    if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) return error;
    try {
      const text = await error.error.text();
      const body = JSON.parse(text) as unknown;
      return new HttpErrorResponse({
        error: body,
        headers: error.headers,
        status: error.status,
        statusText: error.statusText,
        url: error.url || undefined,
      });
    } catch {
      return error;
    }
  }
}
