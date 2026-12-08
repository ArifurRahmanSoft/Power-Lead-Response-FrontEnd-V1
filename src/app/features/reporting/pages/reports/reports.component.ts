import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, finalize, of, startWith, Subject, switchMap, tap } from 'rxjs';

import { PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { apiProblemCode } from '../../../../core/utils/api-problem';
import {
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_STATUSES,
} from '../../../follow-ups/models/follow-up.models';
import {
  BOOKING_STATUSES,
  LEAD_OPERATIONAL_POSITIONS,
  LEAD_STATUSES,
} from '../../../leads/models/lead.models';
import {
  ReportData,
  ReportItem,
  ReportingRequestParams,
  ReportingScope,
  ReportSelectorsData,
  REPORT_TYPES,
  ReportType,
  SortDirection,
} from '../../models/reporting.models';
import { ReportingService } from '../../services/reporting.service';
import {
  clinicToday,
  inferDatePreset,
  presetRange,
  ReportingDatePreset,
  validReportingRange,
} from '../../utils/reporting-date';

type ReportFilterName =
  | 'sourceId'
  | 'serviceId'
  | 'ownerId'
  | 'lifecycle'
  | 'operationalPosition'
  | 'assigneeId'
  | 'responsibleId'
  | 'status'
  | 'outcome'
  | 'converted';

type ReportCellType = 'text' | 'date' | 'boolean' | 'number' | 'percent';

interface ReportColumn {
  key: string;
  label: string;
  type?: ReportCellType;
  sort?: string;
}

interface ReportConfig {
  code: ReportType;
  label: string;
  purpose: string;
  dateBasis: string;
  customerPermission: boolean;
  filters: readonly ReportFilterName[];
  defaultSort: string;
  sorts: readonly string[];
  columns: readonly ReportColumn[];
}

interface SummaryCard {
  label: string;
  value: string;
  detail?: string;
  warning?: boolean;
}

const REPORT_CONFIG: Record<ReportType, ReportConfig> = {
  'lead-acquisition': {
    code: 'lead-acquisition',
    label: 'Lead Acquisition',
    purpose: 'Review received Leads, ownership, source, lifecycle and current position.',
    dateBasis: 'Lead received_at',
    customerPermission: false,
    filters: ['sourceId', 'serviceId', 'ownerId', 'lifecycle', 'operationalPosition'],
    defaultSort: 'received_at',
    sorts: ['received_at', 'tracking_id', 'lifecycle', 'operational_position'],
    columns: [
      { key: 'tracking_id', label: 'Tracking ID', sort: 'tracking_id' },
      { key: 'lead_name', label: 'Lead' },
      { key: 'received_at', label: 'Received', type: 'date', sort: 'received_at' },
      { key: 'source_label', label: 'Source' },
      { key: 'service_label', label: 'Service' },
      { key: 'owner_label', label: 'Owner' },
      { key: 'lifecycle_status', label: 'Lifecycle', sort: 'lifecycle' },
      { key: 'operational_position', label: 'Current position', sort: 'operational_position' },
      { key: 'converted_at', label: 'Converted', type: 'date' },
    ],
  },
  'follow-up-performance': {
    code: 'follow-up-performance',
    label: 'Follow-up Performance',
    purpose: 'Compare due tasks, recorded attempts, connected outcomes and current backlog.',
    dateBasis: 'Follow-up task due_at',
    customerPermission: false,
    filters: ['assigneeId', 'status', 'outcome'],
    defaultSort: 'due_at',
    sorts: ['due_at', 'completed_at', 'status'],
    columns: [
      { key: 'tracking_id', label: 'Tracking ID' },
      { key: 'title', label: 'Follow-up' },
      { key: 'due_at', label: 'Due', type: 'date', sort: 'due_at' },
      { key: 'status', label: 'Task status', sort: 'status' },
      { key: 'assignee_label', label: 'Assignee' },
      { key: 'outcome_code', label: 'Outcome' },
      { key: 'contact_method', label: 'Contact method' },
      { key: 'attempt_occurred_at', label: 'Attempt recorded', type: 'date' },
      { key: 'is_currently_overdue', label: 'Currently overdue', type: 'boolean' },
    ],
  },
  'booking-attendance': {
    code: 'booking-attendance',
    label: 'Booking & Attendance',
    purpose: 'Review scheduled bookings and their current attendance outcomes.',
    dateBasis: 'Current booking scheduled_at',
    customerPermission: false,
    filters: ['serviceId', 'responsibleId', 'status'],
    defaultSort: 'scheduled_at',
    sorts: ['scheduled_at', 'created_at', 'status'],
    columns: [
      { key: 'tracking_id', label: 'Tracking ID' },
      { key: 'scheduled_at', label: 'Scheduled', type: 'date', sort: 'scheduled_at' },
      { key: 'service_label', label: 'Service' },
      { key: 'responsible_label', label: 'Responsible staff' },
      { key: 'status', label: 'Status', sort: 'status' },
      { key: 'duration_minutes', label: 'Minutes', type: 'number' },
      { key: 'created_at', label: 'Created', type: 'date', sort: 'created_at' },
      { key: 'is_currently_unresolved', label: 'Currently unresolved', type: 'boolean' },
    ],
  },
  'lead-conversion': {
    code: 'lead-conversion',
    label: 'Lead-to-Patient Conversion',
    purpose: 'Measure conversion for the cohort of Leads received in the selected period.',
    dateBasis: 'Lead received_at cohort',
    customerPermission: true,
    filters: ['sourceId', 'serviceId', 'ownerId', 'lifecycle', 'converted'],
    defaultSort: 'received_at',
    sorts: ['received_at', 'converted_at'],
    columns: [
      { key: 'tracking_id', label: 'Tracking ID' },
      { key: 'lead_name', label: 'Lead' },
      { key: 'received_at', label: 'Received', type: 'date', sort: 'received_at' },
      { key: 'converted_state', label: 'Converted' },
      { key: 'converted_at', label: 'Converted at', type: 'date', sort: 'converted_at' },
      { key: 'attended_at', label: 'Attended at', type: 'date' },
      { key: 'duplicate_resolution', label: 'Conversion path' },
    ],
  },
  'source-performance': {
    code: 'source-performance',
    label: 'Source Performance',
    purpose: 'Compare received-date cohorts by recorded source, including unknown source.',
    dateBasis: 'Lead received_at cohort',
    customerPermission: true,
    filters: ['sourceId', 'serviceId'],
    defaultSort: 'leads',
    sorts: ['leads'],
    columns: [
      { key: 'source_label', label: 'Source' },
      { key: 'leads', label: 'Leads', type: 'number', sort: 'leads' },
      { key: 'leads_with_booking', label: 'With booking', type: 'number' },
      { key: 'leads_with_attendance', label: 'Attended', type: 'number' },
      { key: 'converted_leads', label: 'Converted', type: 'number' },
      { key: 'conversion_rate', label: 'Conversion rate', type: 'percent' },
    ],
  },
};

const FILTER_PARAM: Record<ReportFilterName, keyof ReportingRequestParams> = {
  sourceId: 'source_id',
  serviceId: 'service_id',
  ownerId: 'owner_id',
  lifecycle: 'lifecycle',
  operationalPosition: 'operational_position',
  assigneeId: 'assignee_id',
  responsibleId: 'responsible_id',
  status: 'status',
  outcome: 'outcome',
  converted: 'converted',
};

@Component({
  selector: 'app-reports',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.css',
})
export class ReportsComponent {
  protected readonly permissions = PERMISSIONS;
  protected readonly auth = inject(AuthService);
  private readonly reporting = inject(ReportingService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refreshRequests = new Subject<void>();
  private readonly savedQueryState = new Map<ReportType, Record<string, string>>();
  private readonly workspaceChanges = toObservable(this.auth.selectedWorkspace);
  private dataWorkspaceId: string | null = null;

  protected readonly configs = REPORT_TYPES.map((report) => REPORT_CONFIG[report]);
  protected readonly currentReport = signal<ReportType>('lead-acquisition');
  protected readonly config = computed(() => REPORT_CONFIG[this.currentReport()]);
  protected readonly selectors = signal<ReportSelectorsData | null>(null);
  protected readonly selectorError = signal('');
  protected readonly loading = signal(true);
  protected readonly refreshing = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal('');
  protected readonly exportError = signal('');
  protected readonly formError = signal('');
  protected readonly data = signal<ReportData | null>(null);
  protected readonly presets: readonly { value: ReportingDatePreset; label: string }[] = [
    { value: 'last-30', label: 'Last 30 days' },
    { value: 'today', label: 'Today' },
    { value: 'last-7', label: 'Last 7 days' },
    { value: 'this-month', label: 'This month' },
    { value: 'custom', label: 'Custom' },
  ];
  protected readonly leadStatuses = LEAD_STATUSES;
  protected readonly operationalPositions = LEAD_OPERATIONAL_POSITIONS.filter(
    (position) => position !== 'all',
  );
  protected readonly followUpStatuses = FOLLOW_UP_STATUSES;
  protected readonly followUpOutcomes = FOLLOW_UP_OUTCOMES;
  protected readonly bookingStatuses = BOOKING_STATUSES;
  protected readonly filters = new FormGroup({
    preset: new FormControl<ReportingDatePreset>('last-30', { nonNullable: true }),
    dateFrom: new FormControl('', { nonNullable: true }),
    dateTo: new FormControl('', { nonNullable: true }),
    scope: new FormControl<ReportingScope>('own', { nonNullable: true }),
    sourceId: new FormControl('', { nonNullable: true }),
    serviceId: new FormControl('', { nonNullable: true }),
    ownerId: new FormControl('', { nonNullable: true }),
    lifecycle: new FormControl('', { nonNullable: true }),
    operationalPosition: new FormControl('', { nonNullable: true }),
    assigneeId: new FormControl('', { nonNullable: true }),
    responsibleId: new FormControl('', { nonNullable: true }),
    status: new FormControl('', { nonNullable: true }),
    outcome: new FormControl('', { nonNullable: true }),
    converted: new FormControl('', { nonNullable: true }),
  });
  protected readonly pageCount = computed(() => {
    const report = this.data();
    return report ? Math.max(1, Math.ceil(report.total / report.size)) : 1;
  });

  constructor() {
    this.watchSelectors();
    combineLatest([
      this.route.paramMap,
      this.route.queryParamMap,
      this.workspaceChanges,
      this.refreshRequests.pipe(startWith(undefined)),
    ])
      .pipe(
        tap(([params, query, workspace]) => {
          if (this.dataWorkspaceId && this.dataWorkspaceId !== workspace?.id) {
            this.data.set(null);
            this.dataWorkspaceId = null;
          }
          const report = this.reportFromParams(params);
          this.currentReport.set(report);
          this.savedQueryState.set(report, this.queryObject(query));
          this.syncFormFromQuery(report, query);
          this.loading.set(!this.data() || this.data()?.report !== report);
          this.refreshing.set(Boolean(this.data()) && this.data()?.report === report);
          this.error.set('');
          this.exportError.set('');
        }),
        switchMap(([params, query, workspace]) => {
          const report = this.reportFromParams(params);
          if (!this.canAccess(report)) {
            this.data.set(null);
            this.loading.set(false);
            this.refreshing.set(false);
            this.error.set('Customer viewing permission is required for this report.');
            return of(null);
          }
          const workspaceId = workspace?.id ?? null;
          if (!workspaceId) return of(null);
          return this.reporting.report(report, this.requestParams(report, query)).pipe(
            tap((response) => {
              if (workspaceId !== (this.auth.selectedWorkspace()?.id ?? null)) return;
              this.acceptData(response.data, workspaceId);
            }),
            catchError((error: unknown) => {
              if (workspaceId === (this.auth.selectedWorkspace()?.id ?? null)) {
                this.data.set(null);
                this.error.set(this.errorMessage(error));
              }
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.loading.set(false);
          this.refreshing.set(false);
        },
      });
  }

  protected canAccess(report: ReportType): boolean {
    return (
      !REPORT_CONFIG[report].customerPermission ||
      this.auth.hasPermission(PERMISSIONS.customersView)
    );
  }

  protected tabQueryParams(report: ReportType): Record<string, string> {
    return this.savedQueryState.get(report) ?? {};
  }

  protected hasFilter(filter: ReportFilterName): boolean {
    return this.config().filters.includes(filter);
  }

  protected selectPreset(): void {
    const preset = this.filters.controls.preset.value;
    if (preset === 'custom') return;
    const timezone = this.data()?.context.timezone;
    const today = timezone ? clinicToday(timezone) : null;
    const range = today ? presetRange(preset, today) : null;
    if (!range) {
      this.formError.set('The clinic-local date could not be calculated.');
      return;
    }
    this.filters.patchValue({ dateFrom: range.dateFrom, dateTo: range.dateTo });
  }

  protected applyFilters(): void {
    const values = this.filters.getRawValue();
    const validation = validReportingRange(values.dateFrom, values.dateTo);
    if (validation) {
      this.formError.set(validation);
      return;
    }
    this.formError.set('');
    const query: Record<string, string | number | boolean> = {
      date_from: values.dateFrom,
      date_to: values.dateTo,
      scope: values.scope,
      page: 1,
      size: this.data()?.size ?? 20,
      sort: this.currentSort(),
      direction: this.currentDirection(),
    };
    for (const filter of this.config().filters) {
      const value = values[filter];
      if (value !== '') query[FILTER_PARAM[filter]] = value;
    }
    void this.router.navigate(['/reports', this.currentReport()], { queryParams: query });
  }

  protected resetFilters(): void {
    this.formError.set('');
    void this.router.navigate(['/reports', this.currentReport()]);
  }

  protected refresh(): void {
    if (!this.refreshing()) this.refreshRequests.next();
  }

  protected goToPage(page: number): void {
    if (page < 1 || page > this.pageCount() || page === this.data()?.page) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  protected sortBy(column: ReportColumn): void {
    if (!column.sort) return;
    const direction: SortDirection =
      this.currentSort() === column.sort && this.currentDirection() === 'desc' ? 'asc' : 'desc';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: column.sort, direction, page: 1 },
      queryParamsHandling: 'merge',
    });
  }

  protected sortState(column: ReportColumn): 'ascending' | 'descending' | 'none' | null {
    if (!column.sort) return null;
    if (this.currentSort() !== column.sort) return 'none';
    return this.currentDirection() === 'asc' ? 'ascending' : 'descending';
  }

  protected summaryCards(): SummaryCard[] {
    const report = this.data();
    if (!report) return [];
    const summary = report.summary as unknown as Record<string, number | null>;
    switch (report.report) {
      case 'lead-acquisition':
        return [{ label: 'Cohort Leads', value: this.number(summary['cohort_leads']) }];
      case 'follow-up-performance':
        return [
          { label: 'Due tasks', value: this.number(summary['tasks']) },
          { label: 'Tasks with attempt', value: this.number(summary['tasks_with_attempt']) },
          { label: 'Connected outcomes', value: this.number(summary['connected_outcomes']) },
          {
            label: 'Current pending',
            value: this.number(summary['current_pending_as_of_calculated_at']),
            detail: 'As of calculated time',
          },
          {
            label: 'Current overdue',
            value: this.number(summary['current_overdue_as_of_calculated_at']),
            detail: 'Current backlog, not historical overdue',
            warning: true,
          },
        ];
      case 'booking-attendance':
        return [
          {
            label: 'Attendance rate',
            value: this.percent(summary['attendance_rate']),
            detail: `${this.number(summary['attendance_rate_numerator'])} attended / ${this.number(
              summary['attendance_rate_denominator'],
            )} attended + no-show`,
          },
          { label: 'Attended', value: this.number(summary['attended']) },
          { label: 'No-show', value: this.number(summary['no_show']) },
          { label: 'Cancelled', value: this.number(summary['cancelled']) },
          {
            label: 'Current unresolved',
            value: this.number(summary['unresolved']),
            warning: true,
          },
        ];
      case 'lead-conversion':
        return [
          { label: 'Cohort Leads', value: this.number(summary['cohort_leads']) },
          {
            label: 'Converted Leads',
            value: this.number(summary['converted_leads']),
            detail: `Converted as of ${this.formatInstant(report.context.calculated_at)}`,
          },
          { label: 'Cohort conversion rate', value: this.percent(summary['conversion_rate']) },
        ];
      case 'source-performance':
        return [{ label: 'Cohort Leads', value: this.number(summary['cohort_leads']) }];
    }
  }

  protected cellValue(item: ReportItem, column: ReportColumn): string {
    const row = item as unknown as Record<string, unknown>;
    let value: unknown = row[column.key];
    if (column.key === 'lead_name') {
      value = [row['first_name'], row['last_name']].filter(Boolean).join(' ');
    } else if (column.key === 'converted_state') {
      value = row['conversion_id'] ? 'Yes' : 'No';
    }
    if (value === null || value === undefined || value === '') return '—';
    if (column.type === 'date') return this.formatInstant(String(value));
    if (column.type === 'boolean') return value ? 'Yes' : 'No';
    if (column.type === 'number') return this.number(Number(value));
    if (column.type === 'percent') return this.percent(Number(value));
    return this.label(String(value));
  }

  protected formatInstant(value: string): string {
    const timezone = this.data()?.context.timezone;
    const instant = new Date(value);
    if (!timezone || Number.isNaN(instant.getTime())) return value;
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(instant);
    } catch {
      return value;
    }
  }

  protected label(value: string): string {
    return value.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
  }

  protected exportReport(): void {
    const data = this.data();
    if (!data || this.exporting() || !this.canExport()) return;
    this.exporting.set(true);
    this.exportError.set('');
    this.reporting
      .export(data.report, this.exportParams(data))
      .pipe(
        finalize(() => this.exporting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => this.saveResponse(response, `${data.report}.xlsx`),
        error: (error: unknown) => void this.setExportError(error),
      });
  }

  protected canExport(): boolean {
    return (
      this.auth.hasEveryPermission([
        PERMISSIONS.reportsView,
        PERMISSIONS.reportsExport,
        PERMISSIONS.leadsView,
      ]) && this.canAccess(this.currentReport())
    );
  }

  protected canConfigureTimezone(): boolean {
    return this.auth.hasPermission(PERMISSIONS.tenantSettingsManage);
  }

  protected currentSort(): string {
    const requested = this.route.snapshot.queryParamMap.get('sort');
    return requested && this.config().sorts.includes(requested)
      ? requested
      : this.config().defaultSort;
  }

  protected currentDirection(): SortDirection {
    return this.route.snapshot.queryParamMap.get('direction') === 'asc' ? 'asc' : 'desc';
  }

  private watchSelectors(): void {
    this.workspaceChanges
      .pipe(
        tap(() => {
          this.selectors.set(null);
          this.selectorError.set('');
        }),
        switchMap((workspace) => {
          const workspaceId = workspace?.id ?? null;
          if (!workspaceId) return of(null);
          return this.reporting.selectors().pipe(
            catchError((error: unknown) => {
              if (workspaceId === (this.auth.selectedWorkspace()?.id ?? null)) {
                this.selectorError.set(this.errorMessage(error, true));
              }
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        if (response) this.selectors.set(response.data);
      });
  }

  private reportFromParams(params: ParamMap): ReportType {
    const value = params.get('report');
    return REPORT_TYPES.includes(value as ReportType) ? (value as ReportType) : 'lead-acquisition';
  }

  private requestParams(report: ReportType, query: ParamMap): ReportingRequestParams {
    const config = REPORT_CONFIG[report];
    const requestedSort = query.get('sort');
    const values: ReportingRequestParams = {
      date_from: query.get('date_from') || undefined,
      date_to: query.get('date_to') || undefined,
      scope: this.scopeParam(query.get('scope')),
      page: Math.max(1, Number(query.get('page')) || 1),
      size: Math.min(100, Math.max(1, Number(query.get('size')) || 20)),
      sort:
        requestedSort && config.sorts.includes(requestedSort) ? requestedSort : config.defaultSort,
      direction: query.get('direction') === 'asc' ? 'asc' : 'desc',
    };
    for (const filter of config.filters) {
      const parameter = FILTER_PARAM[filter];
      const value = query.get(parameter);
      if (!value || !this.validFilterValue(report, filter, value)) continue;
      if (filter === 'sourceId' || filter === 'serviceId') {
        const numeric = Number(value);
        if (numeric > 0) (values as Record<string, unknown>)[parameter] = numeric;
      } else if (filter === 'converted') {
        if (value === 'true' || value === 'false') {
          (values as Record<string, unknown>)[parameter] = value === 'true';
        }
      } else {
        (values as Record<string, unknown>)[parameter] = value;
      }
    }
    return values;
  }

  private syncFormFromQuery(report: ReportType, query: ParamMap): void {
    const current = this.filters.getRawValue();
    const dateFrom = query.get('date_from') || current.dateFrom;
    const dateTo = query.get('date_to') || current.dateTo;
    this.filters.patchValue(
      {
        dateFrom,
        dateTo,
        scope: this.scopeParam(query.get('scope')) ?? current.scope,
        sourceId: query.get('source_id') || '',
        serviceId: query.get('service_id') || '',
        ownerId: query.get('owner_id') || '',
        lifecycle: this.validQueryFilter(report, 'lifecycle', query.get('lifecycle')),
        operationalPosition: this.validQueryFilter(
          report,
          'operationalPosition',
          query.get('operational_position'),
        ),
        assigneeId: query.get('assignee_id') || '',
        responsibleId: query.get('responsible_id') || '',
        status: this.validQueryFilter(report, 'status', query.get('status')),
        outcome: this.validQueryFilter(report, 'outcome', query.get('outcome')),
        converted: this.validQueryFilter(report, 'converted', query.get('converted')),
      },
      { emitEvent: false },
    );
    for (const filter of Object.keys(FILTER_PARAM) as ReportFilterName[]) {
      if (!REPORT_CONFIG[report].filters.includes(filter))
        this.filters.controls[filter].setValue('');
    }
  }

  private acceptData(data: ReportData, workspaceId: string): void {
    this.dataWorkspaceId = workspaceId;
    this.data.set(data);
    const today = clinicToday(data.context.timezone);
    const range = {
      dateFrom: data.context.date_range.date_from,
      dateTo: data.context.date_range.date_to,
    };
    this.filters.patchValue(
      {
        preset: today ? inferDatePreset(range, today) : 'custom',
        dateFrom: range.dateFrom,
        dateTo: range.dateTo,
        scope: data.context.scope,
      },
      { emitEvent: false },
    );
  }

  private scopeParam(value: string | null): ReportingScope | undefined {
    return value === 'own' || value === 'team' ? value : undefined;
  }

  private validQueryFilter(
    report: ReportType,
    filter: ReportFilterName,
    value: string | null,
  ): string {
    return value && this.validFilterValue(report, filter, value) ? value : '';
  }

  private validFilterValue(report: ReportType, filter: ReportFilterName, value: string): boolean {
    if (!REPORT_CONFIG[report].filters.includes(filter)) return false;
    if (filter === 'lifecycle')
      return LEAD_STATUSES.includes(value as (typeof LEAD_STATUSES)[number]);
    if (filter === 'operationalPosition') {
      return LEAD_OPERATIONAL_POSITIONS.includes(
        value as (typeof LEAD_OPERATIONAL_POSITIONS)[number],
      );
    }
    if (filter === 'status') {
      return report === 'follow-up-performance'
        ? FOLLOW_UP_STATUSES.includes(value as (typeof FOLLOW_UP_STATUSES)[number])
        : BOOKING_STATUSES.includes(value as (typeof BOOKING_STATUSES)[number]);
    }
    if (filter === 'outcome') {
      return FOLLOW_UP_OUTCOMES.includes(value as (typeof FOLLOW_UP_OUTCOMES)[number]);
    }
    if (filter === 'converted') return value === 'true' || value === 'false';
    return true;
  }

  private queryObject(query: ParamMap): Record<string, string> {
    return Object.fromEntries(query.keys.map((key) => [key, query.get(key) || '']));
  }

  private number(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : new Intl.NumberFormat().format(value);
  }

  private percent(value: number | null | undefined): string {
    return value === null || value === undefined
      ? '—'
      : new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(
          value,
        );
  }

  private exportParams(data: ReportData): ReportingRequestParams {
    const params: ReportingRequestParams = {
      date_from: data.context.date_range.date_from,
      date_to: data.context.date_range.date_to,
      scope: data.context.scope,
      sort: this.currentSort(),
      direction: this.currentDirection(),
    };
    for (const [key, value] of Object.entries(data.applied_filters)) {
      if (value !== null && value !== undefined) {
        (params as Record<string, unknown>)[key] = value;
      }
    }
    return params;
  }

  private saveResponse(response: HttpResponse<Blob>, fallback: string): void {
    const blob = response.body;
    const view = this.document.defaultView;
    if (!blob || !view) return;
    const disposition = response.headers.get('content-disposition') || '';
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
    let filename = plain || fallback;
    try {
      if (encoded) filename = decodeURIComponent(encoded);
    } catch {
      filename = fallback;
    }
    const url = view.URL.createObjectURL(blob);
    const anchor = this.document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    view.URL.revokeObjectURL(url);
  }

  private async setExportError(error: unknown): Promise<void> {
    const normalized = await this.normalizeBlobError(error);
    if (apiProblemCode(normalized) === 'report_export_too_large') {
      this.exportError.set(
        'This export exceeds the 10,000-row limit. Narrow the date range or filters and try again.',
      );
      return;
    }
    this.exportError.set(this.errorMessage(normalized));
  }

  private async normalizeBlobError(error: unknown): Promise<unknown> {
    if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) return error;
    try {
      return new HttpErrorResponse({
        error: JSON.parse(await error.error.text()) as unknown,
        headers: error.headers,
        status: error.status,
        statusText: error.statusText,
        url: error.url || undefined,
      });
    } catch {
      return error;
    }
  }

  private errorMessage(error: unknown, selectors = false): string {
    switch (apiProblemCode(error)) {
      case 'clinic_timezone_not_configured':
        return 'The clinic timezone must be configured before reports can be calculated.';
      case 'reporting_scope_not_authorized':
        return 'You are not authorized to view the requested reporting scope.';
      case 'invalid_date_range':
        return 'Start date must not be after end date.';
      case 'date_range_too_large':
        return 'Date range cannot exceed 366 days.';
      case 'invalid_report_sort':
        return 'The selected sort is not supported for this report.';
    }
    if (error instanceof HttpErrorResponse && error.status === 403) {
      return selectors
        ? 'Report filter choices are unavailable for your current permissions.'
        : 'You do not have access to this report or its required Lead/Patient population.';
    }
    return selectors
      ? 'Report filter choices could not be loaded.'
      : 'The report could not be loaded. No values have been assumed.';
  }
}
