import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, of, startWith, Subject, switchMap, tap } from 'rxjs';

import { PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { apiProblemCode } from '../../../../core/utils/api-problem';
import {
  ActiveLeadPositionItem,
  DashboardChart,
  DashboardData,
  DashboardHeadlineMetric,
  DashboardHeadlineMetrics,
  DashboardList,
  DashboardMetric,
  DashboardOverdueFollowUp,
  DashboardTodayBooking,
  LeadsReceivedTrendItem,
  ReportingRequestParams,
  ReportingScope,
} from '../../models/reporting.models';
import { ReportingService } from '../../services/reporting.service';
import {
  clinicToday,
  inferDatePreset,
  presetRange,
  ReportingDatePreset,
  validReportingRange,
} from '../../utils/reporting-date';

interface DashboardMetricDefinition {
  code: string;
  label: string;
}

interface DashboardMetricView extends DashboardMetricDefinition {
  metric: DashboardMetric | null;
}

interface DashboardLink {
  commands: readonly string[];
  queryParams: Record<string, string>;
}

const CURRENT_METRICS: readonly DashboardMetricDefinition[] = [
  { code: 'contact_pending', label: 'Contact pending' },
  { code: 'today_pending_follow_ups', label: "Today's Follow-ups" },
  { code: 'overdue_follow_ups', label: 'Overdue Follow-ups' },
  { code: 'today_active_bookings', label: "Today's Bookings" },
  { code: 'attendance_unresolved', label: 'Attendance pending' },
  { code: 'attended_conversion_pending', label: 'Conversion pending' },
  { code: 'needs_next_action', label: 'Needs next action' },
];

const PERIOD_METRICS: readonly DashboardMetricDefinition[] = [
  { code: 'leads_received', label: 'Leads received' },
  { code: 'contact_attempts', label: 'Contact attempts' },
  { code: 'bookings_created', label: 'Bookings created' },
  { code: 'visits_attended', label: 'Visits attended' },
  { code: 'leads_converted', label: 'Leads converted' },
];

@Component({
  selector: 'app-dashboard',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent {
  protected readonly permissions = PERMISSIONS;
  protected readonly auth = inject(AuthService);
  private readonly reporting = inject(ReportingService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refreshRequests = new Subject<void>();
  private readonly workspaceChanges = toObservable(this.auth.selectedWorkspace);
  private dataWorkspaceId: string | null = null;

  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly data = signal<DashboardData | null>(null);
  protected readonly formError = signal('');
  protected readonly refreshing = signal(false);
  protected readonly presets: readonly { value: ReportingDatePreset; label: string }[] = [
    { value: 'last-30', label: 'Last 30 days' },
    { value: 'today', label: 'Today' },
    { value: 'last-7', label: 'Last 7 days' },
    { value: 'this-month', label: 'This month' },
    { value: 'custom', label: 'Custom' },
  ];
  protected readonly scopes = computed<readonly ReportingScope[]>(() =>
    this.auth.hasPermission(PERMISSIONS.leadsAssign) ? ['own', 'team'] : ['own'],
  );
  protected readonly filters = new FormGroup({
    preset: new FormControl<ReportingDatePreset>('last-30', { nonNullable: true }),
    dateFrom: new FormControl('', { nonNullable: true }),
    dateTo: new FormControl('', { nonNullable: true }),
    scope: new FormControl<ReportingScope>('own', { nonNullable: true }),
  });

  protected readonly currentMetrics = computed(() =>
    this.metricViews(CURRENT_METRICS, this.data()?.current_snapshot_metrics ?? []),
  );
  protected readonly headlineMetrics = computed<DashboardHeadlineMetrics | null>(
    () => this.data()?.headline_metrics ?? null,
  );
  protected readonly headlineScopeLabel = computed(() =>
    this.data()?.context.scope === 'team'
      ? 'All time \u00b7 Team records'
      : 'All time \u00b7 My records',
  );
  protected readonly periodMetrics = computed(() =>
    this.metricViews(PERIOD_METRICS, this.data()?.selected_period_metrics ?? []),
  );
  protected readonly trend = computed(() =>
    this.chart<LeadsReceivedTrendItem>('leads_received_trend'),
  );
  protected readonly positions = computed(() =>
    this.chart<ActiveLeadPositionItem>('active_lead_positions'),
  );
  protected readonly overdueFollowUps = computed(() =>
    this.list<DashboardOverdueFollowUp>('overdue_follow_ups'),
  );
  protected readonly todayBookings = computed(() =>
    this.list<DashboardTodayBooking>('today_bookings'),
  );
  protected readonly trendMaximum = computed(() =>
    Math.max(1, ...(this.trend()?.items.map((item) => Number(item.count) || 0) ?? [0])),
  );
  protected readonly positionMaximum = computed(() =>
    Math.max(1, ...(this.positions()?.items.map((item) => Number(item.count) || 0) ?? [0])),
  );

  constructor() {
    combineLatest([
      this.route.queryParamMap,
      this.workspaceChanges,
      this.refreshRequests.pipe(startWith(undefined)),
    ])
      .pipe(
        tap(([, workspace]) => {
          if (this.dataWorkspaceId && this.dataWorkspaceId !== workspace?.id) {
            this.data.set(null);
            this.dataWorkspaceId = null;
          }
          this.loading.set(!this.data());
          this.refreshing.set(Boolean(this.data()));
          this.error.set('');
        }),
        switchMap(([params, workspace]) => {
          const workspaceId = workspace?.id ?? null;
          if (!workspaceId) return of(null);
          return this.reporting.dashboard(this.requestParams(params)).pipe(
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

  protected applyFilters(): void {
    const value = this.filters.getRawValue();
    const error = validReportingRange(value.dateFrom, value.dateTo);
    if (error) {
      this.formError.set(error);
      return;
    }
    this.formError.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        date_from: value.dateFrom,
        date_to: value.dateTo,
        scope: value.scope,
      },
    });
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

  protected refresh(): void {
    if (!this.refreshing()) this.refreshRequests.next();
  }

  protected metricValue(metric: DashboardMetric | null): string {
    if (!metric || metric.availability !== 'available' || metric.value === null) return '—';
    return new Intl.NumberFormat().format(metric.value);
  }

  protected metricUnavailable(metric: DashboardMetric | null): string {
    if (!metric) return 'This metric was not supplied by the Dashboard response.';
    return metric.unavailable_reason === 'customers_view_required'
      ? 'Customer viewing permission is required.'
      : metric.unavailable_reason || '';
  }

  protected headlineCount(metric: DashboardHeadlineMetric | undefined): string {
    if (!metric || metric.availability !== 'available') return 'Unavailable';
    if (metric.value === null) return '\u2014';
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(metric.value);
  }

  protected headlinePercentage(metric: DashboardHeadlineMetric | undefined): string {
    if (!metric || metric.availability !== 'available') return 'Unavailable';
    if (metric.value === null) return '\u2014';
    return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(metric.value)}%`;
  }

  protected headlineUnavailable(metric: DashboardHeadlineMetric | undefined): string {
    if (!metric) return 'Headline metric not supplied.';
    if (metric.availability === 'available')
      return metric.value === null ? 'Value not supplied.' : '';
    return metric.unavailable_reason === 'customers_view_required'
      ? 'Patient access required.'
      : metric.unavailable_reason || 'Metric unavailable.';
  }

  protected conversionSupport(metrics: DashboardHeadlineMetrics | null): string {
    const percentage = metrics?.lead_to_patient_percentage;
    if (!percentage || percentage.availability !== 'available') return '';
    if (percentage.value === null) return 'No Leads available';
    const converted = metrics?.converted_leads;
    const total = metrics?.total_leads;
    if (
      converted?.availability !== 'available' ||
      converted.value === null ||
      total?.availability !== 'available' ||
      total.value === null
    ) {
      return '';
    }
    const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
    return `${format.format(converted.value)} of ${format.format(total.value)} Leads converted`;
  }

  protected metricLink(view: DashboardMetricView): DashboardLink | null {
    if (!view.metric?.drill_down) return null;
    const ownTeamMismatch =
      this.data()?.context.scope === 'own' && this.auth.hasPermission(PERMISSIONS.leadsAssign);
    const userId = this.auth.user()?.id;
    const ownLeadParams: Record<string, string> =
      ownTeamMismatch && userId ? { assigned_user_id: userId } : {};
    switch (view.code) {
      case 'contact_pending':
        return {
          commands: ['/leads'],
          queryParams: { operational_position: 'new_contact_pending', ...ownLeadParams },
        };
      case 'needs_next_action':
        return {
          commands: ['/leads'],
          queryParams: { operational_position: 'needs_next_action', ...ownLeadParams },
        };
      case 'today_pending_follow_ups':
        return ownTeamMismatch
          ? null
          : { commands: ['/follow-ups'], queryParams: { view: 'today' } };
      case 'overdue_follow_ups':
        return ownTeamMismatch
          ? null
          : { commands: ['/follow-ups'], queryParams: { view: 'overdue' } };
      case 'attendance_unresolved':
        return ownTeamMismatch
          ? null
          : { commands: ['/bookings'], queryParams: { view: 'past_unresolved' } };
      default:
        return null;
    }
  }

  protected listLink(code: string): DashboardLink | null {
    if (code !== 'overdue_follow_ups') return null;
    const ownTeamMismatch =
      this.data()?.context.scope === 'own' && this.auth.hasPermission(PERMISSIONS.leadsAssign);
    return ownTeamMismatch ? null : { commands: ['/follow-ups'], queryParams: { view: 'overdue' } };
  }

  protected formatInstant(value: string | null | undefined): string {
    if (!value) return '—';
    const timezone = this.data()?.context.timezone;
    if (!timezone) return value;
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) return value;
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

  protected barHeight(value: number, maximum: number): number {
    return value <= 0 ? 3 : Math.max(8, Math.round((value / maximum) * 100));
  }

  protected positionWidth(value: number, maximum: number): number {
    return value <= 0 ? 0 : Math.max(4, Math.round((value / maximum) * 100));
  }

  protected firstFive<T>(items: readonly T[]): readonly T[] {
    return items.slice(0, 5);
  }

  protected label(value: string): string {
    return value.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
  }

  protected canConfigureTimezone(): boolean {
    return this.auth.hasPermission(PERMISSIONS.tenantSettingsManage);
  }

  private requestParams(params: import('@angular/router').ParamMap): ReportingRequestParams {
    const scope = params.get('scope');
    return {
      date_from: params.get('date_from') || undefined,
      date_to: params.get('date_to') || undefined,
      scope: scope === 'own' || scope === 'team' ? scope : undefined,
    };
  }

  private acceptData(data: DashboardData, workspaceId: string): void {
    this.dataWorkspaceId = workspaceId;
    this.data.set(data);
    const today = clinicToday(data.context.timezone);
    const range = {
      dateFrom: data.context.date_range.date_from,
      dateTo: data.context.date_range.date_to,
    };
    this.filters.setValue(
      {
        preset: today ? inferDatePreset(range, today) : 'custom',
        dateFrom: range.dateFrom,
        dateTo: range.dateTo,
        scope: data.context.scope,
      },
      { emitEvent: false },
    );
  }

  private metricViews(
    definitions: readonly DashboardMetricDefinition[],
    metrics: readonly DashboardMetric[],
  ): DashboardMetricView[] {
    const byCode = new Map(metrics.map((metric) => [metric.code, metric]));
    return definitions.map((definition) => ({
      ...definition,
      metric: byCode.get(definition.code) ?? null,
    }));
  }

  private chart<T>(code: string): DashboardChart<T> | null {
    return (this.data()?.charts.find((chart) => chart.code === code) as DashboardChart<T>) ?? null;
  }

  private list<T>(code: string): DashboardList<T> | null {
    return (this.data()?.lists.find((list) => list.code === code) as DashboardList<T>) ?? null;
  }

  private errorMessage(error: unknown): string {
    switch (apiProblemCode(error)) {
      case 'clinic_timezone_not_configured':
        return 'The clinic timezone must be configured before Dashboard data can be calculated.';
      case 'reporting_scope_not_authorized':
        return 'You are not authorized to view the requested Dashboard scope.';
      case 'invalid_date_range':
        return 'Start date must not be after end date.';
      case 'date_range_too_large':
        return 'Date range cannot exceed 366 days.';
    }
    if (error instanceof HttpErrorResponse && error.status === 403) {
      return 'Dashboard access requires Dashboard or Overview access together with Leads viewing permission.';
    }
    return 'Dashboard data could not be loaded. No values have been assumed.';
  }
}
