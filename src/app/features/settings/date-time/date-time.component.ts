import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  of,
  switchMap,
} from 'rxjs';

import { PERMISSIONS } from '../../../core/models/auth.models';
import { TimezoneOption } from '../../../core/models/settings.models';
import { AuthService } from '../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../core/services/workspace-timezone.service';
import { apiProblemCode } from '../../../core/utils/api-problem';

@Component({
  selector: 'app-date-time-settings',
  imports: [ReactiveFormsModule],
  templateUrl: './date-time.component.html',
  styleUrls: ['../settings.shared.css', './date-time.component.css'],
})
export class DateTimeSettingsComponent {
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  protected readonly workspaceTimezone = inject(WorkspaceTimezoneService);
  protected readonly canManage = computed(() =>
    this.auth.hasPermission(PERMISSIONS.tenantSettingsManage),
  );
  protected readonly selectedTimezone = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly options = signal<TimezoneOption[]>([]);
  protected readonly optionsLoading = signal(false);
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly saving = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  private readonly searchRequests = new Subject<{ search: string; page: number }>();

  constructor() {
    this.searchRequests
      .pipe(
        debounceTime(250),
        distinctUntilChanged(
          (left, right) => left.search === right.search && left.page === right.page,
        ),
        switchMap((query) => {
          this.optionsLoading.set(true);
          this.error.set('');
          return this.workspaceTimezone.searchOptions(query.search, query.page, 50).pipe(
            catchError(() => {
              this.error.set('Timezone options could not be loaded. Try the search again.');
              return of({
                success: false,
                data: { items: [] as TimezoneOption[], page: query.page, size: 50, total: 0 },
              });
            }),
            finalize(() => this.optionsLoading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ data }) => {
        const saved = this.workspaceTimezone.timezone();
        const items = [...data.items];
        if (saved && !items.some((item) => item.value === saved)) {
          items.unshift({ value: saved, label: saved });
        }
        this.options.set(items);
        this.page.set(data.page);
        this.total.set(data.total);
      });

    this.workspaceTimezone
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (setting) => {
          this.selectedTimezone.setValue(setting.timezone || '', { emitEvent: false });
          this.requestOptions('', 1);
        },
        error: () => this.error.set('The saved clinic timezone could not be loaded.'),
      });
  }

  protected searchChanged(): void {
    this.requestOptions(this.search.value, 1);
  }

  protected previousPage(): void {
    if (this.page() > 1) this.requestOptions(this.search.value, this.page() - 1);
  }

  protected nextPage(): void {
    if (this.page() * 50 < this.total()) this.requestOptions(this.search.value, this.page() + 1);
  }

  protected choose(option: TimezoneOption): void {
    if (!this.canManage()) return;
    this.selectedTimezone.setValue(option.value);
  }

  protected save(): void {
    const setting = this.workspaceTimezone.setting();
    if (!this.canManage() || !setting || this.saving()) return;
    if (this.selectedTimezone.invalid) {
      this.selectedTimezone.markAsTouched();
      return;
    }
    this.saving.set(true);
    this.notice.set('');
    this.error.set('');
    this.workspaceTimezone
      .update({ timezone: this.selectedTimezone.value, row_version: setting.row_version })
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data, message }) => {
          this.selectedTimezone.setValue(data.timezone || '', { emitEvent: false });
          this.notice.set(message || 'Clinic timezone saved.');
          this.requestOptions(this.search.value, this.page());
        },
        error: (failure: unknown) => {
          if (
            failure instanceof HttpErrorResponse &&
            failure.status === 409 &&
            apiProblemCode(failure) === 'workspace_settings_conflict'
          ) {
            this.error.set(
              'Another user changed the clinic timezone. The latest saved setting has been loaded; review it before saving again.',
            );
            this.workspaceTimezone.refresh().subscribe({
              next: (latest) =>
                this.selectedTimezone.setValue(latest.timezone || '', { emitEvent: false }),
              error: () => undefined,
            });
            return;
          }
          this.error.set('The clinic timezone could not be saved. Your selection is preserved.');
        },
      });
  }

  private requestOptions(search: string, page: number): void {
    this.searchRequests.next({ search: search.trim(), page });
  }
}
