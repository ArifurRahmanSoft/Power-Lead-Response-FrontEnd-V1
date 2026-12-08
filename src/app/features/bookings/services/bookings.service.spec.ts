import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { BookingFilters } from '../models/booking.models';
import { BookingsService } from './bookings.service';

describe('BookingsService', () => {
  let service: BookingsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(BookingsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('serializes backend pagination, view and supported filters without local filtering', () => {
    const filters: BookingFilters = {
      view: 'past_unresolved', search: 'PL-101', service_id: 12,
      responsible_user_id: 'staff-1', status: 'confirmed',
      date_from: '2026-11-01', date_to: '2026-11-30', page: 3, size: 20,
    };
    service.list(filters).subscribe();
    const request = http.expectOne((candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings`);
    expect(request.request.params.get('view')).toBe('past_unresolved');
    expect(request.request.params.get('search')).toBe('PL-101');
    expect(request.request.params.get('service_id')).toBe('12');
    expect(request.request.params.get('responsible_user_id')).toBe('staff-1');
    expect(request.request.params.get('status')).toBe('confirmed');
    expect(request.request.params.get('date_from')).toBe('2026-11-01');
    expect(request.request.params.get('date_to')).toBe('2026-11-30');
    expect(request.request.params.get('page')).toBe('3');
    request.flush({ success: true, data: { items: [], page: 3, size: 20, total: 0, view: 'past_unresolved', timezone: 'Asia/Dhaka' } });
  });

  it('uses paginated backend selectors and actual detail/history routes', () => {
    service.eligibleLeads('Jane', 2, 20).subscribe();
    const leads = http.expectOne((candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/eligible-leads`);
    expect(leads.request.params.get('search')).toBe('Jane');
    expect(leads.request.params.get('page')).toBe('2');
    leads.flush({ success: true, data: { items: [], page: 2, size: 20, total: 0 } });

    service.eligibleAssignees().subscribe();
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/eligible-assignees`).flush({ success: true, data: [] });
    service.detail('booking-1').subscribe();
    http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1`).flush({ success: true, message: 'Booking retrieved', data: { booking: {}, idempotent_replay: false } });
    service.history('booking-1', 2, 50).subscribe();
    const history = http.expectOne((candidate) => candidate.url === `${API_CONFIG.baseUrl}/bookings/booking-1/history`);
    expect(history.request.params.get('page')).toBe('2');
    expect(history.request.params.get('size')).toBe('50');
    history.flush({ success: true, data: { items: [], page: 2, size: 50, total: 0 } });
  });

  it('preserves exact payload and Idempotency-Key for creation and audited actions', () => {
    const createPayload = {
      lead_id: 'lead-1', scheduled_at: '2026-12-02T09:00:00+06:00', duration_minutes: 45,
      responsible_user_id: 'staff-1', service_id: 12, timezone: 'Asia/Dhaka', remarks: null,
    };
    service.create(createPayload, 'booking-create-key').subscribe();
    const create = http.expectOne(`${API_CONFIG.baseUrl}/bookings`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(createPayload);
    expect(create.request.headers.get('Idempotency-Key')).toBe('booking-create-key');
    create.flush({ success: true, message: 'Booking created', data: { booking: {}, idempotent_replay: false } });

    const reschedule = {
      row_version: 7, scheduled_at: '2026-12-03T10:00:00+06:00',
      duration_minutes: 60, reason: 'Clinic schedule changed', timezone: 'Asia/Dhaka',
    };
    service.mutate('booking-1', 'reschedule', reschedule, 'booking-action-key').subscribe();
    const action = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/reschedule`);
    expect(action.request.body).toEqual(reschedule);
    expect(action.request.headers.get('Idempotency-Key')).toBe('booking-action-key');
    action.flush({ success: true, message: 'Booking rescheduled', data: { booking: {}, idempotent_replay: false } });
  });

  it('uses the atomic attendance and Patient conversion endpoint once', () => {
    const payload = {
      lead_row_version: 9,
      booking_row_version: 6,
      attended_at: '2026-11-29T10:00:00+06:00',
      attendance_remarks: 'Arrived on time',
      duplicate_resolution: 'create_new' as const,
      existing_patient_id: null,
      pending_acquisition_task_disposition: 'cancel' as const,
      pending_task_reason: null,
      conversion_reason: null,
    };
    service.attendAndConvert('booking-1', payload, 'combined-operation-key').subscribe();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/bookings/booking-1/attend-and-convert`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    expect(request.request.headers.get('Idempotency-Key')).toBe('combined-operation-key');
    http.expectNone(`${API_CONFIG.baseUrl}/bookings/booking-1/attend`);
    http.expectNone(`${API_CONFIG.baseUrl}/bookings/booking-1/convert-to-patient`);
    request.flush({ success: true, message: 'Booking attendance and Patient conversion confirmed', data: {} });
  });
});
