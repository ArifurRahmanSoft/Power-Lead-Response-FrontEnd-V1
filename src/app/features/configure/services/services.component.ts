import { DOCUMENT, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, finalize } from 'rxjs';

import { PERMISSIONS } from '../../../core/models/auth.models';
import { AuthService } from '../../../core/services/auth.service';
import {
  ServiceCreateRequest,
  ServiceRecord,
  ServiceStatus,
  ServiceUpdateRequest,
} from '../models/service.models';
import { serviceErrorMessage, serviceFieldErrors, ServiceFieldErrors } from './service-errors';
import { ServicesService } from './services.service';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function nonWhitespace(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim().length === 0
    ? { whitespace: true }
    : null;
}

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

@Component({
  selector: 'app-services',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './services.component.html',
  styleUrls: ['../../settings/settings.shared.css', './services.component.css'],
})
export class ServicesComponent {
  private readonly servicesApi = inject(ServicesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  protected readonly auth = inject(AuthService);
  protected readonly permissions = PERMISSIONS;

  @ViewChild('dialog') private dialog?: ElementRef<HTMLElement>;

  protected readonly services = signal<ServiceRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly listError = signal('');
  protected readonly notice = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = 20;
  protected readonly total = signal(0);
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly statusControl = new FormControl<ServiceStatus | ''>('', {
    nonNullable: true,
  });
  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize)),
  );

  protected readonly modalMode = signal<'create' | 'view' | 'edit' | null>(null);
  protected readonly selectedService = signal<ServiceRecord | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly modalError = signal('');
  protected readonly backendFieldErrors = signal<ServiceFieldErrors>({});
  protected readonly conflict = signal(false);
  protected readonly saving = signal(false);

  protected readonly deleteCandidate = signal<ServiceRecord | null>(null);
  protected readonly deleteError = signal('');
  protected readonly deleteConflict = signal(false);

  protected readonly serviceForm = new FormGroup({
    service_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, nonWhitespace, Validators.maxLength(150)],
    }),
    service_short_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, nonWhitespace, Validators.maxLength(50)],
    }),
    status: new FormControl<ServiceStatus>('active', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  private listRequestId = 0;
  private focusReturnElement: HTMLElement | null = null;

  constructor() {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadServices(1));
    this.statusControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadServices(1));
    this.loadServices();
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.modalMode() && !this.deleteCandidate()) return;
    if (event.key === 'Escape') {
      if (this.saving() || this.detailLoading()) return;
      event.preventDefault();
      this.modalMode() ? this.closeModal() : this.closeDelete();
      return;
    }
    if (event.key === 'Tab') this.trapDialogFocus(event);
  }

  protected loadServices(page = this.page()): void {
    const requestId = ++this.listRequestId;
    this.loading.set(true);
    this.listError.set('');
    this.servicesApi
      .list(page, this.pageSize, this.searchControl.value, this.statusControl.value || undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          if (requestId !== this.listRequestId) return;
          this.services.set(data.items);
          this.page.set(data.page);
          this.total.set(data.total);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (requestId !== this.listRequestId) return;
          this.loading.set(false);
          this.listError.set(serviceErrorMessage(error, 'Unable to load services.'));
        },
      });
  }

  protected openCreate(): void {
    this.rememberFocus();
    this.selectedService.set(null);
    this.serviceForm.reset({
      service_name: '',
      service_short_name: '',
      status: 'active',
    });
    this.clearModalErrors();
    this.modalMode.set('create');
    this.focusDialog();
  }

  protected openDetail(service: ServiceRecord, mode: 'view' | 'edit'): void {
    this.rememberFocus();
    this.selectedService.set(null);
    this.clearModalErrors();
    this.modalMode.set(mode);
    this.fetchDetail(service.oid, mode);
    this.focusDialog();
  }

  protected closeModal(): void {
    if (this.saving()) return;
    this.modalMode.set(null);
    this.selectedService.set(null);
    this.serviceForm.reset({ service_name: '', service_short_name: '', status: 'active' });
    this.restoreFocus();
  }

  protected startEditing(): void {
    const service = this.selectedService();
    if (!service || !this.auth.hasPermission(PERMISSIONS.servicesUpdate)) return;
    this.modalMode.set('edit');
    this.populateForm(service);
    this.clearModalErrors();
    this.focusDialog();
  }

  protected saveService(): void {
    if (this.saving()) return;
    this.clearModalErrors();
    if (this.serviceForm.invalid) {
      this.serviceForm.markAllAsTouched();
      return;
    }

    const values = this.serviceForm.getRawValue();
    const normalized = {
      service_name: normalizeText(values.service_name),
      service_short_name: normalizeText(values.service_short_name),
      status: values.status,
    };
    const selected = this.selectedService();
    let operation;
    if (this.modalMode() === 'edit' && selected) {
      const request: ServiceUpdateRequest = { row_version: selected.row_version };
      if (normalized.service_name !== selected.service_name) {
        request.service_name = normalized.service_name;
      }
      if (normalized.service_short_name !== selected.service_short_name) {
        request.service_short_name = normalized.service_short_name;
      }
      if (normalized.status !== selected.status) request.status = normalized.status;
      if (Object.keys(request).length === 1) {
        this.modalError.set('Make at least one change before saving.');
        return;
      }
      operation = this.servicesApi.update(selected.oid, request);
    } else {
      const request: ServiceCreateRequest = normalized;
      operation = this.servicesApi.create(request);
    }

    this.saving.set(true);
    operation
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ message }) => {
          this.notice.set(message);
          this.modalMode.set(null);
          this.selectedService.set(null);
          this.restoreFocus();
          this.loadServices(this.page());
        },
        error: (error: HttpErrorResponse) => this.handleSaveError(error),
      });
  }

  protected reloadAfterConflict(): void {
    const selected = this.selectedService();
    if (!selected) return;
    this.fetchDetail(selected.oid, 'edit');
  }

  protected confirmDelete(service: ServiceRecord): void {
    this.rememberFocus();
    this.deleteCandidate.set(service);
    this.deleteError.set('');
    this.deleteConflict.set(false);
    this.focusDialog();
  }

  protected closeDelete(): void {
    if (this.saving()) return;
    this.deleteCandidate.set(null);
    this.deleteError.set('');
    this.deleteConflict.set(false);
    this.restoreFocus();
  }

  protected deleteService(): void {
    const service = this.deleteCandidate();
    if (!service || this.saving()) return;
    this.saving.set(true);
    this.deleteError.set('');
    this.deleteConflict.set(false);
    this.servicesApi
      .delete(service.oid, service.row_version)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ message }) => {
          const targetPage =
            this.services().length === 1 && this.page() > 1 ? this.page() - 1 : this.page();
          this.notice.set(message);
          this.deleteCandidate.set(null);
          this.restoreFocus();
          this.loadServices(targetPage);
        },
        error: (error: HttpErrorResponse) => {
          this.deleteError.set(serviceErrorMessage(error, 'Unable to delete this service.'));
          this.deleteConflict.set(error.status === 409);
        },
      });
  }

  protected reloadDeleteCandidate(): void {
    const service = this.deleteCandidate();
    if (!service || this.detailLoading()) return;
    this.detailLoading.set(true);
    this.deleteError.set('');
    this.servicesApi
      .get(service.oid)
      .pipe(
        finalize(() => this.detailLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.deleteCandidate.set(data);
          this.deleteConflict.set(false);
          this.deleteError.set('The current service version is loaded. Review it before deleting.');
        },
        error: (error: unknown) =>
          this.deleteError.set(serviceErrorMessage(error, 'Unable to reload this service.')),
      });
  }

  protected fieldError(field: 'service_name' | 'service_short_name' | 'status'): string {
    const backendError = this.backendFieldErrors()[field];
    if (backendError) return backendError;
    const control = this.serviceForm.controls[field];
    if (!(control.touched || control.dirty)) return '';
    if (control.hasError('required') || control.hasError('whitespace')) {
      return field === 'service_name'
        ? 'Service name is required.'
        : field === 'service_short_name'
          ? 'Short name is required.'
          : 'Status is required.';
    }
    if (control.hasError('maxlength')) {
      return field === 'service_name'
        ? 'Service name must be 150 characters or fewer.'
        : 'Short name must be 50 characters or fewer.';
    }
    return '';
  }

  protected dismissNotice(): void {
    this.notice.set('');
  }

  private fetchDetail(oid: number, mode: 'view' | 'edit'): void {
    this.detailLoading.set(true);
    this.modalError.set('');
    this.conflict.set(false);
    this.servicesApi
      .get(oid)
      .pipe(
        finalize(() => this.detailLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.selectedService.set(data);
          if (mode === 'edit') this.populateForm(data);
          this.focusDialog();
        },
        error: (error: unknown) =>
          this.modalError.set(serviceErrorMessage(error, 'Unable to load this service.')),
      });
  }

  private populateForm(service: ServiceRecord): void {
    this.serviceForm.reset({
      service_name: service.service_name,
      service_short_name: service.service_short_name,
      status: service.status,
    });
  }

  private handleSaveError(error: HttpErrorResponse): void {
    const fieldErrors = serviceFieldErrors(error);
    this.backendFieldErrors.set(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) {
      this.modalError.set('Correct the highlighted fields and try again.');
      return;
    }
    this.conflict.set(error.status === 409 && this.modalMode() === 'edit');
    this.modalError.set(serviceErrorMessage(error, 'Unable to save this service.'));
  }

  private clearModalErrors(): void {
    this.modalError.set('');
    this.backendFieldErrors.set({});
    this.conflict.set(false);
  }

  private rememberFocus(): void {
    this.focusReturnElement = this.document.activeElement as HTMLElement | null;
  }

  private restoreFocus(): void {
    const element = this.focusReturnElement;
    this.focusReturnElement = null;
    setTimeout(() => element?.focus());
  }

  private focusDialog(): void {
    setTimeout(() => {
      const dialog = this.dialog?.nativeElement;
      const preferred = dialog?.querySelector<HTMLElement>('[data-autofocus]');
      (preferred ?? dialog)?.focus();
    });
  }

  private trapDialogFocus(event: KeyboardEvent): void {
    const dialog = this.dialog?.nativeElement;
    if (!dialog) return;
    const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => !element.hasAttribute('disabled'),
    );
    if (items.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && this.document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && this.document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
