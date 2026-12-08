import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthUser, PermissionKey, PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import { Booking, EligibleBookingLead } from '../../models/booking.models';
import { BookingListComponent } from './booking-list.component';

const user: AuthUser = {
  id: 'user-1',
  name: 'Current User',
  email: 'user@example.com',
  login_id: 'user',
};

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-1',
    row_version: 4,
    lead: {
      id: 'lead-1',
      tracking_id: 'PL-101',
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '01700000000',
      whatsapp_number: null,
      lifecycle_status: 'qualified',
    },
    service: { id: 12, label: 'Consultation' },
    responsible_user: { id: 'user-1', label: 'Current User' },
    scheduled_at: '2026-11-29T03:00:00Z',
    duration_minutes: 45,
    ends_at: '2026-11-29T03:45:00Z',
    timezone: 'Asia/Dhaka',
    status: 'scheduled',
    remarks: null,
    attended_at: null,
    attended_by: null,
    attendance_recorded_at: null,
    attendance_remarks: null,
    no_show_recorded_at: null,
    no_show_recorded_by: null,
    no_show_reason: null,
    cancelled_at: null,
    cancelled_by: null,
    cancellation_reason: null,
    source: 'manual',
    origin_type: 'booking_menu',
    rebooked_from_booking_id: null,
    created_at: '2026-11-28T03:00:00Z',
    updated_at: '2026-11-28T03:00:00Z',
    patient_conversion_completed: false,
    patient_converted_at: null,
    patient_display_state: 'scheduled',
    patient_display_label: 'Scheduled',
    capabilities: {
      can_confirm: true,
      can_reschedule: true,
      can_cancel: true,
      can_mark_attended: true,
      can_mark_no_show: false,
      can_rebook: false,
      can_view_lead: true,
      can_convert_to_patient: false,
      patient_conversion_blocking_reason: 'booking_not_attended',
      existing_patient_id: null,
      conversion_id: null,
      can_view_patient: false,
      can_mark_attended_and_convert: true,
      can_convert_attended_booking: false,
      attend_and_convert_blocking_reason: null,
      blocking_reasons: [],
    },
    ...overrides,
  };
}

describe('BookingListComponent', () => {
  let fixture: ComponentFixture<BookingListComponent>;
  let component: any;
  let http: HttpTestingController;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let permissions: Set<PermissionKey>;
  let workspace: WritableSignal<{ id: string; name: string; slug: string } | null>;

  beforeEach(() => {
    queryParams = new BehaviorSubject(
      convertToParamMap({ view: 'all', search: 'PL-101', page: 2 }),
    );
    permissions = new Set([PERMISSIONS.leadsView, PERMISSIONS.leadsUpdate]);
    workspace = signal({ id: 'workspace-1', name: 'Clinic', slug: 'clinic' });
    TestBed.configureTestingModule({
      imports: [BookingListComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams.asObservable() } },
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace: workspace,
            user: signal<AuthUser | null>(user),
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
        {
          provide: WorkspaceTimezoneService,
          useValue: {
            timezone: () => 'Asia/Dhaka',
            configured: () => true,
            revision: signal(1),
            refresh: vi.fn(() => of({ timezone: 'Asia/Dhaka', configured: true, row_version: 1 })),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(BookingListComponent);
    component = fixture.componentInstance as any;
    fixture.detectChanges();
    flushSelectors();
    flushLists();
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function flushSelectors(): void {
    for (const request of http.match(`${API_CONFIG.baseUrl}/leads/dropdown-options`)) {
      request.flush({
        success: true,
        data: { service_interest: [{ id: 12, label: 'Consultation' }] },
      });
    }
    for (const request of http.match(`${API_CONFIG.baseUrl}/bookings/eligible-assignees`)) {
      request.flush({ success: true, data: [{ id: 'user-1', label: 'Current User' }] });
    }
  }

  function flushLists(items: Booking[] = []): void {
    for (const request of http.match(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/bookings` && candidate.method === 'GET',
    )) {
      if (!request.cancelled)
        request.flush({
          success: true,
          data: { items, page: 2, size: 20, total: 21, view: 'all', timezone: 'Asia/Dhaka' },
        });
    }
  }

  it('uses URL-persisted backend view, search and pagination and labels unknown duration', () => {
    queryParams.next(
      convertToParamMap({ view: 'past_unresolved', search: 'Jane', service_id: 12, page: 1 }),
    );
    const request = http.expectOne(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/bookings` &&
        candidate.params.get('view') === 'past_unresolved',
    );
    expect(request.request.params.get('search')).toBe('Jane');
    expect(request.request.params.get('service_id')).toBe('12');
    expect(request.request.params.get('page')).toBe('1');
    request.flush({
      success: true,
      data: {
        items: [booking({ duration_minutes: null, ends_at: null })],
        page: 1,
        size: 20,
        total: 1,
        view: 'past_unresolved',
        timezone: 'Asia/Dhaka',
      },
    });
    expect(component.durationLabel(null)).toBe('Not recorded');
    expect(component.viewLabel('past_unresolved')).toContain('attendance not recorded');
  });

  it('creates through the paginated eligible-Lead selector with duration and aware clinic time', () => {
    component.openCreate();
    const eligible = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/eligible-leads`,
    );
    const lead: EligibleBookingLead = {
      id: 'lead-1',
      tracking_id: 'PL-101',
      name: 'Jane Doe',
      email: null,
      phone: '01700000000',
      whatsapp_number: null,
      lifecycle_status: 'qualified',
      service_interest_id: 12,
      service_interest_label: 'Consultation',
    };
    eligible.flush({ success: true, data: { items: [lead], page: 1, size: 20, total: 1 } });
    component.selectLead(lead);
    component.createForm.patchValue({
      date: '2026-12-02',
      time: '09:00',
      duration: 45,
      serviceId: 12,
      responsibleUserId: 'user-1',
      remarks: 'Review intake',
    });
    component.submitCreate();
    component.submitCreate();
    const requests = http.match(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/bookings` && candidate.method === 'POST',
    );
    expect(requests).toHaveLength(1);
    expect(requests[0].request.body).toEqual({
      lead_id: 'lead-1',
      scheduled_at: '2026-12-02T09:00:00+06:00',
      duration_minutes: 45,
      responsible_user_id: 'user-1',
      service_id: 12,
      timezone: 'Asia/Dhaka',
      remarks: 'Review intake',
    });
    expect(requests[0].request.headers.get('Idempotency-Key')).toMatch(/^booking-/);
    requests[0].flush(
      { detail: { code: 'invalid_reference', message: 'Service is unavailable' } },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    flushSelectors();
  });

  it('uses capability-driven no-show and linked rebook contracts without arbitrary status updates', () => {
    const concluded = booking({
      status: 'no_show',
      row_version: 8,
      capabilities: {
        ...booking().capabilities,
        can_confirm: false,
        can_reschedule: false,
        can_cancel: false,
        can_mark_attended: false,
        can_mark_no_show: false,
        can_rebook: true,
      },
    });
    component.detail.set(concluded);
    component.detailOpen.set(true);
    component.startAction('rebook');
    component.actionForm.patchValue({
      date: '2026-12-05',
      time: '10:30',
      duration: 60,
      serviceId: 12,
      responsibleUserId: 'user-1',
      reason: 'Patient requested another visit',
      remarks: 'Linked replacement',
    });
    component.submitAction();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/rebook`);
    expect(request.request.body).toEqual({
      row_version: 8,
      scheduled_at: '2026-12-05T10:30:00+06:00',
      duration_minutes: 60,
      reason: 'Patient requested another visit',
      timezone: 'Asia/Dhaka',
      responsible_user_id: 'user-1',
      service_id: 12,
      remarks: 'Linked replacement',
    });
    request.flush(
      {
        detail: {
          code: 'stale_booking_version',
          message: 'Booking was modified by another request',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    const detail = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`);
    const history = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`,
    );
    detail.flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: concluded, idempotent_replay: false },
    });
    history.flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });
    expect(http.match((candidate) => /patient|message|send/.test(candidate.url))).toHaveLength(0);
  });

  it('retries an uncertain action with the exact frozen payload and Idempotency-Key', () => {
    const past = booking({
      capabilities: {
        ...booking().capabilities,
        can_confirm: false,
        can_mark_no_show: true,
      },
    });
    component.detail.set(past);
    component.detailOpen.set(true);
    component.startAction('no-show');
    component.actionForm.patchValue({ reason: 'Patient did not attend' });
    component.submitAction();
    const first = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/no-show`);
    const firstKey = first.request.headers.get('Idempotency-Key');
    const firstBody = first.request.body;
    first.error(new ProgressEvent('network error'));

    expect(component.uncertainSubmission()).toBe(true);
    component.retrySameSubmission();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/no-show`);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(firstKey);
    expect(retry.request.body).toEqual(firstBody);
    retry.flush(
      { detail: { code: 'booking_concluded', message: 'Booking was already resolved' } },
      { status: 409, statusText: 'Conflict' },
    );
    const detail = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`);
    const history = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`,
    );
    detail.flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: past, idempotent_replay: false },
    });
    history.flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });
  });

  it('requires explicit attendance confirmation and sends an aware actual time only after confirmation', () => {
    const record = booking();
    component.detail.set(record);
    component.detailOpen.set(true);
    component.startAction('attend');
    component.actionForm.patchValue({
      date: '2026-11-29',
      time: '10:00',
      remarks: 'Visit completed',
    });
    component.submitAction();
    http.expectNone(`${API_CONFIG.baseUrl}/bookings/booking-1/attend`);

    component.actionForm.controls.attendanceConfirmed.setValue(true);
    component.submitAction();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/attend`);
    expect(request.request.body).toEqual({
      row_version: 4,
      attended_at: '2026-11-29T10:00:00+06:00',
      remarks: 'Visit completed',
    });
    request.flush(
      { detail: { code: 'future_attendance', message: 'Attendance time cannot be in the future' } },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
  });

  it('renders combined actions and Patient display state only from backend fields', () => {
    const active = booking();
    const attendedPatient = booking({
      id: 'booking-2',
      status: 'attended',
      patient_conversion_completed: true,
      patient_display_state: 'attended_patient',
      patient_display_label: 'Attended · Patient',
      capabilities: {
        ...booking().capabilities,
        can_mark_attended_and_convert: false,
        can_convert_attended_booking: false,
        attend_and_convert_blocking_reason: 'already_attended_and_converted',
        existing_patient_id: 'patient-1',
        can_view_patient: true,
      },
    });
    const cancelledPatient = booking({
      id: 'booking-3',
      status: 'cancelled',
      patient_conversion_completed: true,
      patient_display_state: 'cancelled',
      patient_display_label: 'Cancelled',
      capabilities: {
        ...booking().capabilities,
        can_mark_attended_and_convert: false,
        can_convert_attended_booking: false,
        attend_and_convert_blocking_reason: 'booking_concluded',
        existing_patient_id: 'patient-1',
        can_view_patient: true,
      },
    });
    component.items.set([active, attendedPatient, cancelledPatient]);
    component.loading.set(false);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Mark Attended & Convert to Patient');
    expect(text).toContain('Attended · Patient');
    expect(text).toContain('Cancelled');
    expect(
      fixture.nativeElement.querySelectorAll('a[href="/patients/patient-1"]').length,
    ).toBeGreaterThan(0);
  });

  it('uses one clear row action and groups capability actions in accessible dropdowns', () => {
    const record = booking();
    component.items.set([record]);
    component.loading.set(false);
    fixture.detectChanges();

    const rowBar = fixture.nativeElement.querySelector('.booking-action-bar');
    const directRowButtons = rowBar.querySelectorAll(':scope > button');
    expect(directRowButtons).toHaveLength(1);
    expect(directRowButtons[0].textContent?.trim()).toBe('View details');
    expect(rowBar.querySelector('summary')?.textContent).toContain('Actions');
    const rowMenuText = rowBar.querySelector('.booking-action-menu-panel')?.textContent;
    expect(rowMenuText).toContain('Review and confirm');
    expect(rowMenuText).toContain('Record attendance');
    expect(rowMenuText).toContain('Mark Attended & Convert to Patient');

    component.detail.set(record);
    component.detailOpen.set(true);
    component.detailLoading.set(false);
    fixture.detectChanges();

    const detailActions = fixture.nativeElement.querySelector('.detail-actions');
    expect(detailActions.querySelector('summary')?.textContent).toContain('Manage booking');
    const detailMenu = detailActions.querySelector('.booking-action-menu-panel');
    expect(detailMenu.textContent).toContain('Confirm booking');
    expect(detailMenu.textContent).toContain('Mark attended');
    expect(detailMenu.textContent).toContain('Reschedule appointment');
    expect(detailMenu.textContent).toContain('Cancel booking');
    expect(detailMenu.querySelector('.destructive-menu-action')).not.toBeNull();
  });

  it('closes other action menus, outside clicks and Escape', () => {
    const first = booking();
    const second = booking({
      id: 'booking-2',
      lead: { ...first.lead, id: 'lead-2', name: 'John Doe' },
    });
    component.items.set([first, second]);
    component.loading.set(false);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const menus = Array.from(
      host.querySelectorAll<HTMLDetailsElement>('.booking-action-bar .booking-action-menu'),
    );
    menus[0].open = true;
    menus[1].querySelector('summary')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menus[0].open).toBe(false);

    menus[1].open = true;
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menus[1].open).toBe(false);

    menus[0].open = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menus[0].open).toBe(false);
  });

  it('shows the backend blocking reason instead of silently hiding the combined action', () => {
    const blocked = booking({
      capabilities: {
        ...booking().capabilities,
        can_mark_attended_and_convert: false,
        can_convert_attended_booking: false,
        attend_and_convert_blocking_reason: 'clinic_intake_not_enabled',
      },
    });
    component.items.set([blocked]);
    component.loading.set(false);
    fixture.detectChanges();
    const combined = [...fixture.nativeElement.querySelectorAll('button')].find(
      (button: HTMLButtonElement) =>
        button.textContent?.trim() === 'Mark Attended & Convert to Patient',
    ) as HTMLButtonElement | undefined;
    expect(combined).toBeTruthy();
    expect(combined?.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Attendance-based Patient conversion is not enabled for this workspace.',
    );
    expect(http.match((request) => request.url.includes('attend-and-convert'))).toHaveLength(0);
  });

  it('shows Convert to Patient for an already-attended unconverted booking', () => {
    const attended = booking({
      status: 'attended',
      attended_at: '2026-11-29T04:00:00Z',
      attended_by: 'user-1',
      attendance_recorded_at: '2026-11-29T04:05:00Z',
      patient_display_state: 'attended',
      patient_display_label: 'Attended',
      capabilities: {
        ...booking().capabilities,
        can_mark_attended_and_convert: false,
        can_convert_attended_booking: true,
        attend_and_convert_blocking_reason: null,
      },
    });
    component.items.set([attended]);
    component.loading.set(false);
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    const convert = buttons.find((button) => button.textContent?.trim() === 'Convert to Patient');
    expect(convert).toBeTruthy();
    expect(convert?.disabled).toBe(false);
    expect(buttons.some((button) => button.textContent?.includes('Mark Attended & Convert'))).toBe(
      false,
    );
  });

  it('uses the combined capability and submits attendance plus conversion exactly once', () => {
    permissions.add(PERMISSIONS.customersView);
    const active = booking({ row_version: 6 });
    component.openPatientConversion(active.id);
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: active, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 9 } });

    component.choosePatientResolution('link_existing');
    const candidates = http.expectOne(
      (request) => request.url === `${API_CONFIG.baseUrl}/bookings/booking-1/patient-candidates`,
    );
    candidates.flush({
      success: true,
      data: {
        items: [
          {
            id: 'patient-1',
            display_identifier: 'patient-1',
            first_name: 'Existing',
            last_name: 'Patient',
            name: 'Existing Patient',
            email: 'existing@example.com',
            phone: '01800000000',
            whatsapp_number: null,
            created_at: '2026-10-01T00:00:00Z',
            origin: {
              type: 'direct',
              source_lead_count: 0,
              attendance_based_conversion_count: 0,
              latest_converted_at: null,
            },
          },
        ],
        page: 1,
        size: 20,
        total: 1,
      },
    });
    expect(component.selectedPatient()).toBeNull();
    component.selectPatient(component.candidates()[0]);
    component.conversionForm.patchValue({
      attendanceDate: '2026-11-29',
      attendanceTime: '10:00',
      attendanceRemarks: 'Arrived on time',
      combinedConfirmed: true,
      pendingTaskDisposition: 'retain',
      pendingTaskReason: 'Review acquisition work',
      conversionReason: 'Attended consultation',
    });
    component.submitPatientConversion();
    component.submitPatientConversion();

    const requests = http.match(`${API_CONFIG.baseUrl}/bookings/booking-1/attend-and-convert`);
    expect(requests).toHaveLength(1);
    expect(requests[0].request.body).toEqual({
      lead_row_version: 9,
      booking_row_version: 6,
      attended_at: '2026-11-29T10:00:00+06:00',
      attendance_remarks: 'Arrived on time',
      duplicate_resolution: 'link_existing',
      existing_patient_id: 'patient-1',
      pending_acquisition_task_disposition: 'retain',
      pending_task_reason: 'Review acquisition work',
      conversion_reason: 'Attended consultation',
    });
    expect(requests[0].request.headers.get('Idempotency-Key')).toMatch(/^patient-conversion-/);
    expect(
      http.match((request) => /\/attend$|\/convert-to-patient$/.test(request.url)),
    ).toHaveLength(0);

    const converted = booking({
      row_version: 7,
      status: 'attended',
      attended_at: '2026-11-29T04:00:00Z',
      attended_by: 'user-1',
      attendance_recorded_at: '2026-11-29T04:05:00Z',
      patient_conversion_completed: true,
      patient_converted_at: '2026-11-29T04:06:00Z',
      patient_display_state: 'attended_patient',
      patient_display_label: 'Attended · Patient',
      capabilities: {
        ...active.capabilities,
        can_mark_attended_and_convert: false,
        can_convert_attended_booking: false,
        attend_and_convert_blocking_reason: 'already_attended_and_converted',
        existing_patient_id: 'patient-1',
        conversion_id: 'conversion-1',
        can_view_patient: true,
      },
    });
    requests[0].flush({
      success: true,
      message: 'Booking attendance and Patient conversion confirmed',
      data: {
        booking: converted,
        patient_conversion: {
          completed: true,
          conversion_id: 'conversion-1',
          patient_id: 'patient-1',
          source_booking_id: 'booking-1',
          booking_service_id: 12,
          booking_service_label: 'Consultation',
          source_attended_at: converted.attended_at,
          converted_at: '2026-11-29T04:06:00Z',
          converted_by: 'user-1',
          duplicate_resolution: 'link_existing',
          lead_status: 'converted',
          lead_row_version: 10,
        },
        idempotent_replay: false,
      },
    });
    flushLists();
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: converted, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 10 } });
    http
      .expectOne((request) => request.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`)
      .flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
    expect(component.conversionResult().booking.patient_display_label).toBe('Attended · Patient');
  });

  it('converts an already-attended booking without sending replacement attendance fields', () => {
    const attended = booking({
      row_version: 6,
      status: 'attended',
      attended_at: '2026-11-29T04:00:00Z',
      attended_by: 'user-1',
      attendance_recorded_at: '2026-11-29T04:05:00Z',
      attendance_remarks: 'Original evidence',
      patient_display_state: 'attended',
      patient_display_label: 'Attended',
      capabilities: {
        ...booking().capabilities,
        can_mark_attended_and_convert: false,
        can_convert_attended_booking: true,
        can_convert_to_patient: true,
        patient_conversion_blocking_reason: null,
      },
    });
    component.openPatientConversion(attended.id);
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: attended, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 9 } });
    component.submitPatientConversion();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/attend-and-convert`);
    expect(request.request.body).toEqual({
      lead_row_version: 9,
      booking_row_version: 6,
      duplicate_resolution: 'create_new',
      existing_patient_id: null,
      pending_acquisition_task_disposition: 'cancel',
      pending_task_reason: null,
      conversion_reason: null,
    });
    expect(request.request.body).not.toHaveProperty('attended_at');
    expect(request.request.body).not.toHaveProperty('attendance_remarks');
    request.flush(
      { detail: { code: 'idempotency_conflict', message: 'Key conflict' } },
      { status: 409, statusText: 'Conflict' },
    );
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: attended, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 9 } });
    http
      .expectOne(
        (candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`,
      )
      .flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
    expect(component.conversionResult()).toBeNull();
    expect(component.conversionContext().attended_at).toBe('2026-11-29T04:00:00Z');
  });

  it('recovers an uncertain combined operation with the exact frozen attendance and Idempotency-Key', () => {
    const active = booking({ row_version: 6 });
    component.openPatientConversion(active.id);
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: active, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 9 } });
    component.conversionForm.patchValue({
      attendanceDate: '2026-11-29',
      attendanceTime: '10:00',
      combinedConfirmed: true,
    });
    component.submitPatientConversion();
    const first = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/attend-and-convert`);
    const key = first.request.headers.get('Idempotency-Key');
    const body = first.request.body;
    first.error(new ProgressEvent('network error'));
    expect(component.conversionUncertain()).toBe(true);
    component.conversionForm.patchValue({ attendanceTime: '11:00' });
    component.retrySamePatientConversion();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/attend-and-convert`);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    expect(retry.request.body).toEqual(body);
    const converted = booking({
      ...active,
      status: 'attended',
      patient_conversion_completed: true,
      patient_display_state: 'attended_patient',
      patient_display_label: 'Attended · Patient',
    });
    retry.flush({
      success: true,
      message: 'Combined attendance and Patient result already recorded',
      data: {
        booking: converted,
        patient_conversion: {
          completed: true,
          conversion_id: 'conversion-2',
          patient_id: 'patient-2',
          source_booking_id: 'booking-1',
          booking_service_id: 12,
          booking_service_label: 'Consultation',
          source_attended_at: body.attended_at,
          converted_at: '2026-11-29T04:06:00Z',
          converted_by: 'user-1',
          duplicate_resolution: 'create_new',
          lead_status: 'converted',
          lead_row_version: 10,
        },
        idempotent_replay: true,
      },
    });
    flushLists();
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: converted, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 10 } });
    http
      .expectOne((request) => request.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`)
      .flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
    expect(component.notice()).toContain('recovered safely');
  });

  it('keeps non-attended booking status and does not offer a second Patient for a converted Lead', () => {
    const convertedLeadBooking = booking({
      status: 'scheduled',
      patient_conversion_completed: true,
      patient_converted_at: '2026-11-20T04:00:00Z',
      patient_display_state: 'scheduled',
      patient_display_label: 'Scheduled',
      capabilities: {
        ...booking().capabilities,
        existing_patient_id: 'patient-1',
        conversion_id: 'conversion-1',
        can_view_patient: true,
        can_mark_attended_and_convert: true,
      },
    });
    expect(component.bookingDisplayLabel(convertedLeadBooking)).toBe('Scheduled');
    component.openPatientConversion(convertedLeadBooking.id);
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: convertedLeadBooking, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 11 } });
    component.conversionForm.patchValue({
      attendanceDate: '2026-11-29',
      attendanceTime: '10:00',
      combinedConfirmed: true,
    });
    component.submitPatientConversion();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/attend-and-convert`);
    expect(request.request.body).toEqual({
      lead_row_version: 11,
      booking_row_version: 4,
      attended_at: '2026-11-29T10:00:00+06:00',
      attendance_remarks: null,
    });
    expect(request.request.body).not.toHaveProperty('duplicate_resolution');
    request.flush(
      { detail: { code: 'invalid_booking_transition', message: 'Booking changed' } },
      { status: 409, statusText: 'Conflict' },
    );
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: convertedLeadBooking, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 11 } });
    http
      .expectOne(
        (candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`,
      )
      .flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
  });

  it('clears combined-operation drafts and context on workspace switch', () => {
    const active = booking();
    component.openPatientConversion(active.id);
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({
      success: true,
      message: 'Booking retrieved',
      data: { booking: active, idempotent_replay: false },
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { row_version: 9 } });
    component.conversionForm.patchValue({
      attendanceRemarks: 'Private draft',
      combinedConfirmed: true,
    });
    workspace.set({ id: 'workspace-2', name: 'Other Clinic', slug: 'other-clinic' });
    fixture.detectChanges();
    expect(component.conversionOpen()).toBe(false);
    expect(component.conversionContext()).toBeNull();
    expect(component.conversionResult()).toBeNull();
    expect(component.candidates()).toEqual([]);
    flushSelectors();
    flushLists();
  });
});
