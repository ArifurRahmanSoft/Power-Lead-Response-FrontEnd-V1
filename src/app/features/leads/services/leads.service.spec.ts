import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { LeadActivityCreateRequest, LeadCreateRequest } from '../models/lead.models';
import { LeadsService } from './leads.service';

describe('LeadsService', () => {
  let service: LeadsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [LeadsService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LeadsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends server pagination and supported filters while dropping empty values', () => {
    service
      .list(3, 20, {
        search: ' Jane ',
        company: '',
        country: 'BD',
        service_requested: 'website design',
        status: 'qualified',
        assigned_user_id: 'user-id',
        operational_position: 'booked',
        has_overdue_follow_up: true,
      })
      .subscribe();

    const request = http.expectOne(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/leads` &&
        candidate.params.get('page') === '3' &&
        candidate.params.get('size') === '20',
    );
    expect(request.request.params.get('search')).toBe('Jane');
    expect(request.request.params.get('country')).toBe('BD');
    expect(request.request.params.get('service_requested')).toBe('website design');
    expect(request.request.params.get('status')).toBe('qualified');
    expect(request.request.params.get('assigned_user_id')).toBe('user-id');
    expect(request.request.params.get('operational_position')).toBe('booked');
    expect(request.request.params.get('has_overdue_follow_up')).toBe('true');
    expect(request.request.params.has('company')).toBe(false);
    expect(request.request.params.has('sort')).toBe(false);
    expect(request.request.params.has('sort_by')).toBe(false);
    expect(request.request.params.has('ordering')).toBe(false);
    request.flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
  });

  it('uses the exact read-only All Leads endpoint and supported query contract', () => {
    service
      .listAll({
        page: 2,
        size: 100,
        search: ' Jane ',
        service_id: 12,
        status: 'converted',
        operational_position: 'patient',
        assigned_user_id: 'user-1',
        conversion: 'converted',
        scope: 'team',
      })
      .subscribe();

    const request = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/all?page=2&size=100&search=Jane&service_id=12&status=converted&operational_position=patient&assigned_user_id=user-1&conversion=converted&scope=team`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.has('sort')).toBe(false);
    expect(request.request.params.has('ordering')).toBe(false);
    request.flush({
      success: true,
      data: {
        items: [],
        page: 2,
        size: 100,
        total: 0,
        scope: 'team',
        scope_description: 'Authorized team Leads',
        applied_filters: {},
        calculated_at: '2026-12-03T03:00:00Z',
      },
    });

    service.listAll({ page: 0, size: 1000, conversion: 'all' }).subscribe();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=100&conversion=all`)
      .flush({ success: true, data: {} });
  });

  it('keeps the exact nested operational summary on each Lead item and detail object', () => {
    const operationalSummary = {
      position_code: 'follow_up_scheduled',
      position_label: 'Follow-up scheduled',
      attention: {
        indicators: [],
        pending_follow_up_count: 1,
        overdue_follow_up_count: 0,
        unresolved_past_booking_count: 0,
      },
      next_follow_up: null,
      next_booking: null,
      recommended_action: {
        code: 'record_follow_up_outcome',
        label: 'Record Follow-up outcome',
        can_perform: false,
        blocking_reasons: ['follow_up_not_authorized'],
        target: null,
        due_at: null,
        scheduled_at: null,
        timezone: null,
        assigned_staff: null,
      },
      last_communication: null,
      capabilities: {
        can_create_follow_up: false,
        can_log_contact: false,
        can_view_patient: false,
      },
      calculated_at: '2026-12-01T04:00:00Z',
    };
    const listResult = vi.fn();
    service.list(1, 20, {}).subscribe(listResult);
    http
      .expectOne((request) => request.url.endsWith('/leads'))
      .flush({
        success: true,
        data: {
          items: [{ id: 'lead-1', operational_summary: operationalSummary }],
          page: 1,
          size: 20,
          total: 1,
        },
      });
    expect(listResult.mock.calls[0][0].data.items[0].operational_summary).toEqual(
      operationalSummary,
    );

    const detailResult = vi.fn();
    service.get('lead-1').subscribe(detailResult);
    http
      .expectOne((request) => request.url.endsWith('/leads/lead-1'))
      .flush({
        success: true,
        data: { id: 'lead-1', operational_summary: operationalSummary },
      });
    expect(detailResult.mock.calls[0][0].data.operational_summary).toEqual(operationalSummary);
  });

  it('loads paginated service options with optional backend search', () => {
    service.listServiceOptions(2, 50, ' web ').subscribe();
    const searched = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/service-requested-options?page=2&size=50&search=web`,
    );
    expect(searched.request.method).toBe('GET');
    searched.flush({
      success: true,
      data: {
        items: [{ label: 'Website Design', value: 'website design' }],
        page: 2,
        size: 50,
        total: 1,
      },
    });

    service.listServiceOptions(1, 100, '   ').subscribe();
    const unsearched = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`,
    );
    expect(unsearched.request.params.has('search')).toBe(false);
    unsearched.flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
  });

  it('uses typed create, concurrency-safe update, and archive contracts', () => {
    const mutation = vi.fn();
    service.mutations$.subscribe(mutation);
    const lead: LeadCreateRequest = {
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
      email_status: 'unknown',
      consent_status: 'unknown',
    };
    service.create(lead).subscribe();
    const create = http.expectOne(`${API_CONFIG.baseUrl}/leads`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(lead);
    create.flush({ success: true, data: {} });
    expect(mutation).toHaveBeenCalledTimes(1);

    service.update('lead-id', { row_version: 7, company: 'Updated' }).subscribe();
    const update = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id`);
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({ row_version: 7, company: 'Updated' });
    update.flush({ success: true, data: {} });
    expect(mutation).toHaveBeenCalledTimes(2);

    service.archive('lead-id', 8).subscribe();
    const archive = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id?row_version=8`);
    expect(archive.request.method).toBe('DELETE');
    archive.flush({ success: true, message: 'Lead archived' });
    expect(mutation).toHaveBeenCalledTimes(3);
  });

  it('marks a lead engaged with the explicit reason and row version contract', () => {
    const mutation = vi.fn();
    service.mutations$.subscribe(mutation);

    service
      .engage('lead-id', { row_version: 4, reason: 'Confirmed active buying interest' })
      .subscribe();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/engage`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      row_version: 4,
      reason: 'Confirmed active buying interest',
    });
    request.flush({ success: true, message: 'Lead marked engaged', data: {} });
    expect(mutation).toHaveBeenCalledOnce();
  });

  it('uses record-only activity endpoints for timeline, logging, and corrections', () => {
    service.listActivities('lead-id', 2, 10).subscribe();
    const timeline = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-id/activities?page=2&size=10`,
    );
    expect(timeline.request.method).toBe('GET');
    timeline.flush({ success: true, data: { items: [], page: 2, size: 10, total: 0 } });

    service.listAssignmentHistory('lead-id', 1, 100).subscribe();
    const assignments = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-id/assignment-history?page=1&size=100`,
    );
    expect(assignments.request.method).toBe('GET');
    assignments.flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });

    const activity: LeadActivityCreateRequest = {
      activity_type: 'initial_contact',
      channel: 'phone',
      direction: 'outbound',
      occurred_at: '2026-10-13T04:30:00.000Z',
      performed_by: 'user-id',
      outcome: 'Connected',
      notes: 'Called from an external phone.',
    };
    service.createActivity('lead-id', activity).subscribe();
    const create = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/activities`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(activity);
    create.flush({ success: true, data: {} });

    service
      .amendActivity('lead-id', 'activity-id', {
        amendment_reason: 'Corrected the documented outcome',
        outcome: 'Follow-up requested',
      })
      .subscribe();
    const amend = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-id/activities/activity-id/amendments`,
    );
    expect(amend.request.method).toBe('POST');
    expect(amend.request.body).toEqual({
      amendment_reason: 'Corrected the documented outcome',
      outcome: 'Follow-up requested',
    });
    amend.flush({ success: true, data: {} });
  });

  it('uses record-only reply and concurrency-safe booking endpoints', () => {
    service
      .recordReply('lead-id', {
        channel: 'email',
        occurred_at: '2026-10-13T08:30:00Z',
        summary: 'Interested in the proposal.',
        related_outbound_activity_id: 'activity-id',
      })
      .subscribe();
    const reply = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/replies`);
    expect(reply.request.method).toBe('POST');
    expect(reply.request.body.related_outbound_activity_id).toBe('activity-id');
    reply.flush({ success: true, data: {} });

    service.listBookings('lead-id', 2, 25).subscribe();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/bookings?page=2&size=25`)
      .flush({ success: true, data: { items: [], page: 2, size: 25, total: 0 } });

    service.listBookingHistory('lead-id', 'booking-id', 3, 50).subscribe();
    const history = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-id/bookings/booking-id/history?page=3&size=50`,
    );
    expect(history.request.method).toBe('GET');
    history.flush({ success: true, data: { items: [], page: 3, size: 50, total: 0 } });

    service
      .createBooking('lead-id', {
        scheduled_at: '2026-10-15T04:30:00Z',
        duration_minutes: 45,
        responsible_user_id: 'user-id',
        source: 'manual',
        status: 'scheduled',
        notes: null,
      })
      .subscribe();
    const create = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/bookings`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body.source).toBe('manual');
    create.flush({ success: true, data: {} });

    service
      .rescheduleBooking('lead-id', 'booking-id', {
        row_version: 3,
        scheduled_at: '2026-10-16T04:30:00Z',
        duration_minutes: 60,
        notes: 'Changed by customer',
      })
      .subscribe();
    const reschedule = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-id/bookings/booking-id/reschedule`,
    );
    expect(reschedule.request.body.row_version).toBe(3);
    reschedule.flush({ success: true, data: {} });

    service.cancelBooking('lead-id', 'booking-id', { row_version: 4, notes: null }).subscribe();
    const cancel = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/bookings/booking-id/cancel`);
    expect(cancel.request.body).toEqual({ row_version: 4, notes: null });
    cancel.flush({ success: true, data: {} });
  });

  it('uses the backend clinic template, preview, status, row, error, and idempotent commit endpoints', () => {
    const mutation = vi.fn();
    service.mutations$.subscribe(mutation);
    service.downloadImportTemplate().subscribe();
    const template = http.expectOne(`${API_CONFIG.baseUrl}/leads/import-template`);
    expect(template.request.method).toBe('GET');
    expect(template.request.responseType).toBe('blob');
    expect(template.request.headers.has('Content-Type')).toBe(false);
    template.flush(new Blob());

    const file = new File(['workbook'], 'leads.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    service.previewImport(file, { 'Given Name': 'first_name' }).subscribe();
    const preview = http.expectOne(`${API_CONFIG.baseUrl}/leads/imports/preview`);
    expect(preview.request.method).toBe('POST');
    expect(preview.request.body instanceof FormData).toBe(true);
    const uploaded = (preview.request.body as FormData).get('file') as File;
    expect(uploaded.name).toBe('leads.xlsx');
    expect(uploaded.size).toBe(file.size);
    expect((preview.request.body as FormData).get('mapping')).toBe('{"Given Name":"first_name"}');
    expect(preview.request.headers.has('Content-Type')).toBe(false);
    preview.flush({ success: true, data: {} });

    service.getImport('batch-id').subscribe();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/imports/batch-id`)
      .flush({ success: true, data: {} });

    service.getImportErrors('batch-id', 2, 25).subscribe();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/imports/batch-id/errors?page=2&size=25`)
      .flush({ success: true, data: { items: [], page: 2, size: 25, total: 0 } });

    service.getImportRows('batch-id', 3, 25).subscribe((response) => {
      expect(response.data.page).toBe(3);
      expect(response.data.total).toBe(51);
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/imports/batch-id/rows?page=3&size=25`)
      .flush({ success: true, data: { items: [], page: 3, size: 25, total: 51 } });

    service.downloadImportErrors('batch-id').subscribe();
    const errorWorkbook = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/imports/batch-id/errors.xlsx`,
    );
    expect(errorWorkbook.request.method).toBe('GET');
    expect(errorWorkbook.request.responseType).toBe('blob');
    errorWorkbook.flush(new Blob());

    service.commitImport('batch-id').subscribe();
    const commit = http.expectOne(`${API_CONFIG.baseUrl}/leads/imports/batch-id/commit`);
    expect(commit.request.method).toBe('POST');
    expect(commit.request.body).toBeNull();
    commit.flush({ success: true, data: {} });
    expect(mutation).toHaveBeenCalledTimes(1);
  });
});
