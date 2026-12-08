import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { PermissionKey, PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { ReportData, ReportType } from '../../models/reporting.models';
import { ReportsComponent } from './reports.component';

function reportPayload(report: ReportType, overrides: Partial<ReportData> = {}): ReportData {
  return {
    report,
    context: {
      scope: 'team',
      scope_description: 'Authorized workspace team records',
      timezone: 'Asia/Dhaka',
      calculated_at: '2026-12-02T04:00:00Z',
      date_range: {
        date_from: '2026-11-03',
        date_to: '2026-12-02',
        start_utc: '2026-11-02T18:00:00Z',
        end_utc: '2026-12-02T18:00:00Z',
      },
    },
    applied_filters: {},
    definitions: { cohort: 'Lead received_at' },
    summary: { cohort_leads: 0 },
    items: [],
    page: 1,
    size: 20,
    total: 0,
    data_quality: [
      {
        code: 'current_state_report',
        message: 'Current state is reported as of calculated_at.',
      },
    ],
    ...overrides,
  };
}

describe('ReportsComponent', () => {
  let http: HttpTestingController;
  let routeParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let permissions: Set<PermissionKey>;
  let selectedWorkspace: WritableSignal<{ id: string; name: string }>;

  beforeEach(() => {
    routeParams = new BehaviorSubject(convertToParamMap({ report: 'lead-acquisition' }));
    queryParams = new BehaviorSubject(convertToParamMap({}));
    permissions = new Set([
      PERMISSIONS.reportsView,
      PERMISSIONS.reportsExport,
      PERMISSIONS.leadsView,
      PERMISSIONS.leadsAssign,
      PERMISSIONS.customersView,
    ]);
    selectedWorkspace = signal({ id: 'workspace-1', name: 'Clinic' });
    TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParams.asObservable(),
            queryParamMap: queryParams.asObservable(),
            snapshot: {
              get queryParamMap() {
                return queryParams.value;
              },
            },
          },
        },
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace: selectedWorkspace.asReadonly(),
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
            hasEveryPermission: (required: PermissionKey[]) =>
              required.every((permission) => permissions.has(permission)),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function flushSelectors(): void {
    http.expectOne(`${API_CONFIG.baseUrl}/reports/selectors`).flush({
      success: true,
      data: {
        sources: [{ id: 1, code: 'website', label: 'Website' }],
        services: [{ id: 2, label: 'Consultation' }],
        owners: [{ id: 'owner-1', label: 'Nadia' }],
        scopes: ['own', 'team'],
      },
    });
  }

  it('renders all five report choices and maps the exact report envelope', () => {
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    flushSelectors();
    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/lead-acquisition`,
    );
    request.flush({
      success: true,
      data: reportPayload('lead-acquisition', {
        summary: { cohort_leads: 1 },
        total: 1,
        items: [
          {
            lead_id: 'lead-1',
            tracking_id: 'PL-1',
            first_name: 'A',
            last_name: 'Lead',
            received_at: '2026-12-01T04:00:00Z',
            lifecycle_status: 'new',
            source_code: 'website',
            source_label: 'Website',
            service_label: 'Consultation',
            assigned_user_id: 'owner-1',
            owner_label: 'Nadia',
            operational_position: 'new_contact_pending',
            converted_at: null,
          },
        ],
      }),
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.report-tabs a')).toHaveLength(5);
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Lead received_at');
    expect(fixture.nativeElement.textContent).toContain('Current state is reported');
  });

  it('sends only filters valid for the selected report and cancels stale URL requests', () => {
    routeParams.next(convertToParamMap({ report: 'follow-up-performance' }));
    queryParams.next(
      convertToParamMap({
        date_from: '2026-12-01',
        date_to: '2026-12-02',
        scope: 'team',
        status: 'completed',
        outcome: 'connected',
        source_id: '1',
        page: '2',
        sort: 'completed_at',
        direction: 'asc',
      }),
    );
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    flushSelectors();
    const first = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/follow-up-performance`,
    );
    expect(first.request.params.get('status')).toBe('completed');
    expect(first.request.params.get('outcome')).toBe('connected');
    expect(first.request.params.has('source_id')).toBe(false);
    expect(first.request.params.get('page')).toBe('2');
    expect(first.request.params.get('sort')).toBe('completed_at');

    queryParams.next(convertToParamMap({ status: 'pending', page: '1' }));
    expect(first.cancelled).toBe(true);
    http
      .expectOne(
        (candidate) =>
          candidate.url === `${API_CONFIG.baseUrl}/reports/follow-up-performance` &&
          candidate.params.get('status') === 'pending',
      )
      .flush({ success: true, data: reportPayload('follow-up-performance') });
  });

  it('shows null attendance rate as a dash with its real numerator and denominator', () => {
    routeParams.next(convertToParamMap({ report: 'booking-attendance' }));
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    flushSelectors();
    http
      .expectOne(
        `${API_CONFIG.baseUrl}/reports/booking-attendance?page=1&size=20&sort=scheduled_at&direction=desc`,
      )
      .flush({
        success: true,
        data: reportPayload('booking-attendance', {
          summary: {
            scheduled: 0,
            confirmed: 0,
            attended: 0,
            no_show: 0,
            cancelled: 3,
            completed: 0,
            unresolved: 2,
            attendance_rate: null,
            attendance_rate_numerator: 0,
            attendance_rate_denominator: 0,
          },
        }),
      });
    fixture.detectChanges();

    const summary = fixture.nativeElement.querySelector('.summary-grid')?.textContent;
    expect(summary).toContain('Attendance rate');
    expect(summary).toContain('—');
    expect(summary).toContain('0 attended / 0 attended + no-show');
    expect(summary).toContain('Cancelled');
    expect(summary).toContain('Current unresolved');
  });

  it('isolates selectors and report requests across workspace changes', () => {
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    const previousSelectors = http.expectOne(`${API_CONFIG.baseUrl}/reports/selectors`);
    const previousReport = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/lead-acquisition`,
    );

    selectedWorkspace.set({ id: 'workspace-2', name: 'Second Clinic' });
    fixture.detectChanges();

    expect(previousSelectors.cancelled).toBe(true);
    expect(previousReport.cancelled).toBe(true);
    flushSelectors();
    http
      .expectOne((candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/lead-acquisition`)
      .flush({ success: true, data: reportPayload('lead-acquisition') });
  });

  it('does not request a restricted conversion report without customers.view', () => {
    permissions.delete(PERMISSIONS.customersView);
    routeParams.next(convertToParamMap({ report: 'lead-conversion' }));
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    flushSelectors();
    http.expectNone(`${API_CONFIG.baseUrl}/reports/lead-conversion`);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Customer viewing permission is required');
    expect(fixture.nativeElement.querySelectorAll('.report-tabs a')).toHaveLength(3);
    expect(fixture.nativeElement.querySelectorAll('.report-tabs .disabled')).toHaveLength(2);
  });

  it('explains the backend 10,000-row export limit from a JSON Blob error', async () => {
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    flushSelectors();
    http
      .expectOne((candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/lead-acquisition`)
      .flush({ success: true, data: reportPayload('lead-acquisition') });
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as { exportReport(): void };
    component.exportReport();
    const request = http.expectOne(
      `${API_CONFIG.baseUrl}/reports/lead-acquisition/export?date_from=2026-11-03&date_to=2026-12-02&scope=team&sort=received_at&direction=desc`,
    );
    request.flush(
      new Blob(
        [
          JSON.stringify({
            detail: { code: 'report_export_too_large', message: 'Too many rows' },
          }),
        ],
        { type: 'application/json' },
      ),
      { status: 413, statusText: 'Payload Too Large' },
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('10,000-row limit');
  });
});
