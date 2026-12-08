import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import {
  Subject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  forkJoin,
  map,
  of,
  startWith,
  switchMap,
  tap,
} from 'rxjs';

import { PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { apiProblemCode } from '../../../../core/utils/api-problem';
import { catalogLabel } from '../../models/lead-catalogs';
import {
  AllLeadItem,
  AllLeadsConversion,
  AllLeadsPage,
  AllLeadsRequestParams,
  AllLeadsScope,
  LEAD_STATUSES,
  LeadStatus,
} from '../../models/lead.models';
import { ClinicServiceOption, EligibleAssignee } from '../../models/clinic-intake.models';
import { ClinicIntakeService } from '../../services/clinic-intake.service';
import { LeadsService } from '../../services/leads.service';

const DEFAULT_PAGE_SIZE = 20;
const CONVERSIONS: readonly AllLeadsConversion[] = ['all', 'converted', 'not_converted'];
const OPERATIONAL_POSITIONS = [
  { value: 'new_contact_pending', label: 'New — contact pending' },
  { value: 'needs_next_action', label: 'Needs next action' },
  { value: 'follow_up_scheduled', label: 'Follow-up scheduled' },
  { value: 'follow_up_overdue', label: 'Follow-up overdue' },
  { value: 'booked', label: 'Booked' },
  { value: 'attendance_pending', label: 'Attendance not recorded' },
  { value: 'attended_conversion_pending', label: 'Attended — conversion pending' },
  { value: 'patient', label: 'Patient' },
  { value: 'closed', label: 'Closed' },
] as const;

@Component({
  selector: 'app-all-leads',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './all-leads.component.html',
  styleUrl: './all-leads.component.css',
})
export class AllLeadsComponent {
  protected readonly auth = inject(AuthService);
  private readonly leads = inject(LeadsService);
  private readonly clinic = inject(ClinicIntakeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refreshRequests = new Subject<void>();
  private readonly workspaceChanges = toObservable(this.auth.selectedWorkspace);
  private dataWorkspaceId: string | null = null;

  protected readonly permissions = PERMISSIONS;
  protected readonly statuses = LEAD_STATUSES;
  protected readonly operationalPositions = OPERATIONAL_POSITIONS;
  protected readonly label = catalogLabel;
  protected readonly items = signal<AllLeadItem[]>([]);
  protected readonly response = signal<AllLeadsPage | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly permissionDenied = signal(false);
  protected readonly scopeUnauthorized = signal(false);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  protected readonly total = signal(0);
  protected readonly services = signal<ClinicServiceOption[]>([]);
  protected readonly assignees = signal<EligibleAssignee[]>([]);
  protected readonly selectorError = signal('');
  protected readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    conversion: new FormControl<AllLeadsConversion>('all', { nonNullable: true }),
    serviceId: new FormControl('', { nonNullable: true }),
    status: new FormControl<LeadStatus | ''>('', { nonNullable: true }),
    operationalPosition: new FormControl('', { nonNullable: true }),
    assignedUserId: new FormControl('', { nonNullable: true }),
    scope: new FormControl<AllLeadsScope | ''>('', { nonNullable: true }),
  });

  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );
  protected readonly scopeLabel = computed(() =>
    this.response()?.scope === 'team' ? 'Team Leads' : 'My Leads',
  );

  constructor() {
    combineLatest([
      this.route.queryParamMap,
      this.workspaceChanges,
      this.refreshRequests.pipe(startWith(undefined)),
    ])
      .pipe(
        tap(([, workspace]) => {
          const workspaceId = workspace?.id ?? null;
          if (this.dataWorkspaceId && this.dataWorkspaceId !== workspaceId) this.clearData();
          this.errorMessage.set('');
          this.permissionDenied.set(false);
          this.scopeUnauthorized.set(false);
          this.loading.set(Boolean(workspaceId));
        }),
        switchMap(([params, workspace]) => {
          const workspaceId = workspace?.id ?? null;
          if (!workspaceId) return of({ workspaceId, data: null, error: null });
          const request = this.requestParams(params);
          this.restoreFilters(params);
          return this.leads.listAll(request).pipe(
            map(({ data }) => ({ workspaceId, data, error: null })),
            catchError((error: unknown) => of({ workspaceId, data: null, error })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ workspaceId, data, error }) => {
        if (workspaceId !== (this.auth.selectedWorkspace()?.id ?? null)) return;
        this.loading.set(false);
        if (data) {
          this.acceptData(data, workspaceId!);
          return;
        }
        if (error) this.acceptError(error);
      });

    this.filters.controls.search.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());
    for (const control of [
      this.filters.controls.conversion,
      this.filters.controls.serviceId,
      this.filters.controls.status,
      this.filters.controls.operationalPosition,
      this.filters.controls.assignedUserId,
      this.filters.controls.scope,
    ]) {
      control.valueChanges
        .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.applyFilters());
    }

    this.workspaceChanges
      .pipe(
        tap(() => {
          this.services.set([]);
          this.assignees.set([]);
          this.selectorError.set('');
        }),
        switchMap((workspace) => {
          const workspaceId = workspace?.id ?? null;
          if (!workspaceId) return of(null);
          return forkJoin({
            options: this.clinic.getDropdownOptions(),
            assignees: this.auth.hasPermission(PERMISSIONS.leadsAssign)
              ? this.clinic.getEligibleAssignees()
              : of({ success: true, data: [] as EligibleAssignee[] }),
          }).pipe(
            map((selectors) => ({ workspaceId, selectors })),
            catchError(() => {
              if (workspaceId === (this.auth.selectedWorkspace()?.id ?? null)) {
                this.selectorError.set('Some filter options could not be loaded.');
              }
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        if (!result || result.workspaceId !== (this.auth.selectedWorkspace()?.id ?? null)) return;
        this.services.set(result.selectors.options.data.service_interest);
        this.assignees.set(result.selectors.assignees.data);
      });

    this.leads.mutations$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshRequests.next());
  }

  protected applyFilters(): void {
    const value = this.filters.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: 1,
        size: this.pageSize() === DEFAULT_PAGE_SIZE ? null : this.pageSize(),
        search: value.search.trim() || null,
        conversion: value.conversion === 'all' ? null : value.conversion,
        service_id: value.serviceId || null,
        status: value.status || null,
        operational_position: value.operationalPosition || null,
        assigned_user_id: value.assignedUserId || null,
        scope: value.scope || null,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected resetFilters(): void {
    this.filters.reset(
      {
        search: '',
        conversion: 'all',
        serviceId: '',
        status: '',
        operationalPosition: '',
        assignedUserId: '',
        scope: '',
      },
      { emitEvent: false },
    );
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  protected retry(): void {
    this.refreshRequests.next();
  }

  protected goToPage(page: number): void {
    if (page < 1 || page > this.pageCount() || page === this.page()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  protected returnQueryParams(): { returnUrl: string } {
    return { returnUrl: this.router.url.startsWith('/leads/all') ? this.router.url : '/leads/all' };
  }

  protected canViewPatient(item: AllLeadItem): boolean {
    return (
      item.can_view_patient === true &&
      Boolean(item.patient_reference?.id) &&
      this.auth.hasPermission(PERMISSIONS.customersView)
    );
  }

  private requestParams(params: ParamMap): AllLeadsRequestParams {
    const status = params.get('status');
    const conversion = params.get('conversion');
    const scope = params.get('scope');
    const serviceId = Number(params.get('service_id'));
    const operationalPosition = params.get('operational_position');
    return {
      page: Math.max(1, Number(params.get('page')) || 1),
      size: Math.min(100, Math.max(1, Number(params.get('size')) || DEFAULT_PAGE_SIZE)),
      search: params.get('search')?.trim() || undefined,
      service_id: serviceId > 0 ? serviceId : undefined,
      status: LEAD_STATUSES.includes(status as LeadStatus) ? (status as LeadStatus) : undefined,
      operational_position: OPERATIONAL_POSITIONS.some(
        (option) => option.value === operationalPosition,
      )
        ? operationalPosition!
        : undefined,
      assigned_user_id: params.get('assigned_user_id') || undefined,
      conversion: CONVERSIONS.includes(conversion as AllLeadsConversion)
        ? (conversion as AllLeadsConversion)
        : 'all',
      scope: scope === 'own' || scope === 'team' ? scope : undefined,
    };
  }

  private restoreFilters(params: ParamMap): void {
    const request = this.requestParams(params);
    this.filters.patchValue(
      {
        search: request.search || '',
        conversion: request.conversion || 'all',
        serviceId: request.service_id ? String(request.service_id) : '',
        status: request.status || '',
        operationalPosition: request.operational_position || '',
        assignedUserId: request.assigned_user_id || '',
        scope: request.scope || '',
      },
      { emitEvent: false },
    );
  }

  private acceptData(data: AllLeadsPage, workspaceId: string): void {
    this.dataWorkspaceId = workspaceId;
    const lastPage = Math.max(1, Math.ceil(data.total / data.size));
    if (data.page > lastPage) {
      this.clearData();
      this.total.set(data.total);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { page: lastPage },
        queryParamsHandling: 'merge',
      });
      return;
    }
    this.items.set(data.items);
    this.response.set(data);
    this.page.set(data.page);
    this.pageSize.set(data.size);
    this.total.set(data.total);
    if (!this.route.snapshot.queryParamMap.get('scope')) {
      this.filters.controls.scope.setValue(data.scope, { emitEvent: false });
    }
  }

  private acceptError(error: unknown): void {
    this.clearData();
    const code = apiProblemCode(error);
    this.scopeUnauthorized.set(code === 'all_leads_scope_not_authorized');
    this.permissionDenied.set(
      error instanceof HttpErrorResponse && error.status === 403 && !this.scopeUnauthorized(),
    );
    this.errorMessage.set(
      this.scopeUnauthorized()
        ? 'You are not authorized to view the requested All Leads scope.'
        : this.permissionDenied()
          ? 'Your role cannot view All Leads in this workspace.'
          : 'All Leads could not be loaded. Please try again.',
    );
  }

  private clearData(): void {
    this.items.set([]);
    this.response.set(null);
    this.page.set(1);
    this.pageSize.set(DEFAULT_PAGE_SIZE);
    this.total.set(0);
    this.dataWorkspaceId = null;
  }
}
