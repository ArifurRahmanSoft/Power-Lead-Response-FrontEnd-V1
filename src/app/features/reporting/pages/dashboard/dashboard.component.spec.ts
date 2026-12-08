import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { PermissionKey, PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { DashboardData } from '../../models/reporting.models';
import { DashboardComponent } from './dashboard.component';

function dashboardPayload(): DashboardData {
  const metric = (code: string, label: string, value: number, unit: string) => ({
    code,
    label,
    value,
    unit,
    availability: 'available',
    unavailable_reason: null,
    definition: `${label} definition`,
    drill_down: { route: '/api/example', filters: {} },
  });
  return {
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
    headline_metrics: {
      period: 'all_time',
      total_leads: {
        code: 'total_leads',
        value: 3,
        unit: 'leads',
        availability: 'available',
        unavailable_reason: null,
        drill_down: null,
      },
      total_patients: {
        code: 'total_patients',
        value: 3,
        unit: 'patients',
        availability: 'available',
        unavailable_reason: null,
        drill_down: null,
      },
      converted_leads: {
        code: 'converted_leads',
        value: 2,
        unit: 'leads',
        availability: 'available',
        unavailable_reason: null,
      },
      lead_to_patient_percentage: {
        code: 'lead_to_patient_percentage',
        value: 66.67,
        unit: 'percent',
        availability: 'available',
        unavailable_reason: null,
      },
    },
    current_snapshot_metrics: [
      metric('contact_pending', 'Contact pending', 2, 'leads'),
      metric('today_pending_follow_ups', "Today's pending Follow-ups", 3, 'tasks'),
      metric('overdue_follow_ups', 'Overdue Follow-ups', 4, 'tasks'),
      metric('today_active_bookings', "Today's active bookings", 5, 'bookings'),
      metric('attendance_unresolved', 'Attendance unresolved', 6, 'bookings'),
      {
        ...metric('attended_conversion_pending', 'Attended conversion pending', 7, 'bookings'),
        drill_down: null,
      },
      metric('needs_next_action', 'Needs next action', 8, 'leads'),
    ],
    selected_period_metrics: [
      metric('leads_received', 'Leads received', 10, 'leads'),
      metric('contact_attempts', 'Contact attempts', 9, 'attempts'),
      metric('bookings_created', 'Bookings created', 8, 'bookings'),
      metric('visits_attended', 'Visits attended', 7, 'bookings'),
      metric('leads_converted', 'Leads converted', 6, 'conversions'),
    ],
    lists: [
      {
        code: 'overdue_follow_ups',
        label: 'Overdue Follow-ups',
        availability: 'available',
        unavailable_reason: null,
        items: [
          {
            task_id: 'task-1',
            lead_id: 'lead-1',
            tracking_id: 'PL-1',
            lead_name: 'A Lead',
            due_at: '2026-12-01T04:00:00Z',
            timezone: 'Asia/Dhaka',
            status: 'pending',
            assigned_staff: { id: 'staff-1', label: 'Nadia' },
            can_record_outcome: true,
          },
        ],
        drill_down: { route: '/api/follow-ups', filters: { view: 'overdue' } },
      },
      {
        code: 'today_bookings',
        label: "Today's bookings",
        availability: 'available',
        unavailable_reason: null,
        items: [
          {
            booking_id: 'booking-1',
            lead_id: 'lead-1',
            tracking_id: 'PL-1',
            lead_name: 'A Lead',
            scheduled_at: '2026-12-02T04:00:00Z',
            ends_at: '2026-12-02T04:30:00Z',
            timezone: 'Asia/Dhaka',
            status: 'confirmed',
            responsible_staff: { id: 'staff-1', label: 'Nadia' },
            can_update: true,
          },
        ],
        drill_down: { route: '/api/bookings', filters: { view: 'today' } },
      },
    ],
    charts: [
      {
        code: 'leads_received_trend',
        label: 'Leads received over time',
        bucket_granularity: 'day',
        items: [{ bucket: '2026-12-01', count: 3 }],
        definition: 'Lead count bucketed by received_at in the clinic timezone',
      },
      {
        code: 'active_lead_positions',
        label: 'Current active Lead positions',
        bucket_granularity: null,
        items: [{ position_code: 'booked', count: 2 }],
        definition: 'Current authorized active Leads grouped by position',
      },
    ],
    data_quality: [
      {
        code: 'missing_received_at_excluded',
        message: 'Legacy Leads without received_at are excluded.',
      },
    ],
  };
}

describe('DashboardComponent', () => {
  let http: HttpTestingController;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let permissions: Set<PermissionKey>;
  let selectedWorkspace: WritableSignal<{ id: string; name: string } | null>;

  beforeEach(() => {
    query = new BehaviorSubject(convertToParamMap({}));
    permissions = new Set([
      PERMISSIONS.dashboardRead,
      PERMISSIONS.leadsView,
      PERMISSIONS.leadsAssign,
    ]);
    selectedWorkspace = signal<{ id: string; name: string } | null>({
      id: 'workspace-1',
      name: 'Clinic',
    });
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { queryParamMap: query.asObservable() } },
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace: selectedWorkspace.asReadonly(),
            user: () => ({ id: 'user-1', name: 'Owner' }),
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads Dashboard without requiring report selectors and preserves current/period hierarchy', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/dashboard`);
    expect(request.request.method).toBe('GET');
    http.expectNone(`${API_CONFIG.baseUrl}/reports/selectors`);
    request.flush({ success: true, data: dashboardPayload() });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.headline-grid .metric-card')).toHaveLength(3);
    expect(
      fixture.nativeElement
        .querySelector('.dashboard-content section')
        ?.classList.contains('headline-section'),
    ).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('All time \u00b7 Team records');
    expect(fixture.nativeElement.textContent).toContain('66.7%');
    expect(fixture.nativeElement.textContent).not.toContain('6,667%');
    expect(fixture.nativeElement.textContent).toContain('2 of 3 Leads converted');
    expect(fixture.nativeElement.querySelector('.headline-grid a')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.attention-grid .metric-card')).toHaveLength(7);
    expect(fixture.nativeElement.querySelectorAll('.activity-grid .metric-card')).toHaveLength(5);
    expect(fixture.nativeElement.querySelectorAll('.chart-panel')).toHaveLength(2);
    expect(fixture.nativeElement.querySelectorAll('.list-panel')).toHaveLength(2);
    expect(fixture.nativeElement.textContent).toContain('Independent current counts');
    expect(fixture.nativeElement.textContent).toContain('not a sequential conversion funnel');
    expect(fixture.nativeElement.textContent).toContain('No mismatched drill-down'.slice(3));
  });

  it('uses all-time backend values independently from selected-period metrics', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const payload = dashboardPayload();
    payload.headline_metrics.total_leads.value = 3;
    payload.selected_period_metrics.find((metric) => metric.code === 'leads_received')!.value = 999;
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush({ success: true, data: payload });
    fixture.detectChanges();

    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      '.headline-card',
    );
    expect(cards[0].textContent).toContain('3');
    expect(cards[0].textContent).not.toContain('999');
  });

  it('renders own scope, zeros, available null, and unavailable access distinctly', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const payload = dashboardPayload();
    payload.context.scope = 'own';
    payload.headline_metrics.total_leads.value = 0;
    payload.headline_metrics.total_patients.availability = 'unavailable';
    payload.headline_metrics.total_patients.unavailable_reason = 'customers_view_required';
    payload.headline_metrics.lead_to_patient_percentage.value = null;
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush({ success: true, data: payload });
    fixture.detectChanges();

    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      '.headline-card',
    );
    expect(fixture.nativeElement.textContent).toContain('All time \u00b7 My records');
    expect(cards[0].querySelector('strong')?.textContent).toContain('0');
    expect(cards[1].querySelector('strong')?.textContent).toContain('Unavailable');
    expect(cards[1].textContent).toContain('Patient access required');
    expect(cards[2].querySelector('strong')?.textContent).toContain('\u2014');
    expect(cards[2].textContent).toContain('No Leads available');
    expect(cards[2].textContent).not.toContain('of 0 Leads converted');
  });

  it('renders an available backend zero percentage as 0%', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const payload = dashboardPayload();
    payload.headline_metrics.total_leads.value = 0;
    payload.headline_metrics.converted_leads.value = 0;
    payload.headline_metrics.lead_to_patient_percentage.value = 0;
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush({ success: true, data: payload });
    fixture.detectChanges();

    const conversion = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.headline-card:last-child',
    );
    expect(conversion?.querySelector('strong')?.textContent).toContain('0%');
    expect(conversion?.textContent).toContain('0 of 0 Leads converted');
  });

  it('shows a safe unavailable state when headline_metrics is missing', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const payload: Partial<DashboardData> = dashboardPayload();
    delete payload.headline_metrics;
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush({ success: true, data: payload });
    fixture.detectChanges();

    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      '.headline-card',
    );
    expect(cards).toHaveLength(3);
    expect([...cards].every((card) => card.textContent?.includes('Unavailable'))).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Headline metric not supplied');
  });

  it('hides conversion supporting counts when conversion is unavailable', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const payload = dashboardPayload();
    payload.headline_metrics.lead_to_patient_percentage.availability = 'unavailable';
    payload.headline_metrics.lead_to_patient_percentage.unavailable_reason =
      'customers_view_required';
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush({ success: true, data: payload });
    fixture.detectChanges();

    const conversion = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.headline-card:last-child',
    );
    expect(conversion?.textContent).toContain('Unavailable');
    expect(conversion?.textContent).toContain('Patient access required');
    expect(conversion?.textContent).not.toContain('2 of 3');
  });

  it('serializes explicit clinic-local dates and authorized scope without UTC conversion', () => {
    query.next(convertToParamMap({ date_from: '2026-03-08', date_to: '2026-03-08', scope: 'own' }));
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    const request = http.expectOne((candidate) => candidate.url.endsWith('/dashboard'));
    expect(request.request.params.get('date_from')).toBe('2026-03-08');
    expect(request.request.params.get('date_to')).toBe('2026-03-08');
    expect(request.request.params.get('scope')).toBe('own');
    request.flush({
      success: true,
      data: { ...dashboardPayload(), context: { ...dashboardPayload().context, scope: 'own' } },
    });
  });

  it('cancels the old request and clears data when the active workspace changes', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const previous = http.expectOne(`${API_CONFIG.baseUrl}/dashboard`);

    selectedWorkspace.set({ id: 'workspace-2', name: 'Second Clinic' });
    fixture.detectChanges();

    expect(previous.cancelled).toBe(true);
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush({
      success: true,
      data: dashboardPayload(),
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.attention-grid .metric-card')).toHaveLength(7);
  });

  it('clears loaded Dashboard state on logout without issuing another request', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    http
      .expectOne(`${API_CONFIG.baseUrl}/dashboard`)
      .flush({ success: true, data: dashboardPayload() });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.headline-card')).toHaveLength(3);

    selectedWorkspace.set(null);
    fixture.detectChanges();

    http.expectNone(`${API_CONFIG.baseUrl}/dashboard`);
    expect(fixture.nativeElement.querySelectorAll('.headline-card')).toHaveLength(0);
  });

  it('shows the timezone settings link only with tenant settings permission', () => {
    permissions.add(PERMISSIONS.tenantSettingsManage);
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    http.expectOne(`${API_CONFIG.baseUrl}/dashboard`).flush(
      {
        detail: {
          code: 'clinic_timezone_not_configured',
          message: 'Configure timezone',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('clinic timezone must be configured');
    expect(fixture.nativeElement.querySelector('a[href="/settings/date-time"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.headline-card')).toHaveLength(0);
  });
});
