import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { FollowUpCreateRequest } from '../models/follow-up.models';
import { FollowUpsService } from './follow-ups.service';

describe('FollowUpsService', () => {
  let service: FollowUpsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [FollowUpsService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FollowUpsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends only finalized server-side list filters', () => {
    service
      .list({
        view: 'overdue',
        page: 3,
        size: 20,
        assignee_id: 'staff-2',
        contact_method: 'whatsapp',
        priority: 'urgent',
        search: 'PL-104',
      })
      .subscribe();

    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/follow-ups`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(
      ['assignee_id', 'contact_method', 'page', 'priority', 'search', 'size', 'view'].sort(),
    );
    expect(request.request.params.get('view')).toBe('overdue');
    expect(request.request.params.get('page')).toBe('3');
    expect(request.request.params.get('size')).toBe('20');
    expect(request.request.params.get('assignee_id')).toBe('staff-2');
    expect(request.request.params.get('contact_method')).toBe('whatsapp');
    expect(request.request.params.get('priority')).toBe('urgent');
    expect(request.request.params.get('search')).toBe('PL-104');
    request.flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
  });

  it('uses only the eligible Lead endpoint and preserves distinct Lead IDs', () => {
    const received: string[] = [];
    service.eligibleLeads('01700', 2, 20).subscribe((response) => {
      received.push(...response.data.items.map((lead) => lead.id));
    });

    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/follow-ups/eligible-leads`,
    );
    expect(request.request.params.get('search')).toBe('01700');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('size')).toBe('20');
    request.flush({
      success: true,
      data: {
        page: 2,
        size: 20,
        total: 2,
        items: [
          { id: 'lead-1', name: 'A', phone: '01700' },
          { id: 'lead-2', name: 'B', phone: '01700' },
        ],
      },
    });

    expect(received).toEqual(['lead-1', 'lead-2']);
    http.expectNone((candidate) => /\/leads(?:\?|$)/.test(candidate.urlWithParams));
  });

  it('uses eligible assignees and sends the exact create payload with Idempotency-Key', () => {
    service.eligibleAssignees().subscribe();
    const assignees = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/eligible-assignees`);
    expect(assignees.request.method).toBe('GET');
    assignees.flush({ success: true, data: [] });

    const payload: FollowUpCreateRequest = {
      lead_id: 'lead-7',
      due_at: '2026-11-29T09:00:00+06:00',
      assigned_user_id: 'staff-4',
      contact_method: 'phone_call',
      purpose: 'Confirm treatment plan',
      remarks: null,
      priority: 'high',
    };
    service.create(payload, 'follow-up-fixed-key').subscribe();

    const create = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(payload);
    expect(create.request.headers.get('Idempotency-Key')).toBe('follow-up-fixed-key');
    create.flush({ success: true, message: 'Created', data: {} });
  });

  it('loads fresh detail and the backend-provided supporting catalogs', () => {
    service.detail('task-1').subscribe();
    const detail = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1`);
    expect(detail.request.method).toBe('GET');
    detail.flush({ success: true, data: {} });

    service.dropdownOptions().subscribe();
    const options = http.expectOne(`${API_CONFIG.baseUrl}/leads/dropdown-options`);
    expect(options.request.method).toBe('GET');
    options.flush({ success: true, data: { service_interest: [] } });

    service.leadVersion('lead-1').subscribe();
    const lead = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`);
    expect(lead.request.method).toBe('GET');
    lead.flush({ success: true, data: { id: 'lead-1', row_version: 3 } });
  });

  it('records one combined outcome operation with an Idempotency-Key', () => {
    const payload = {
      row_version: 7,
      occurred_at: '2026-11-28T10:00:00+06:00',
      contact_method: 'phone_call' as const,
      outcome_code: 'not_reached' as const,
      remarks: null,
      next_action: { type: 'none' as const },
    };
    service.recordOutcome('task-7', payload, 'follow-up-outcome-fixed-key').subscribe();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-7/outcome`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    expect(request.request.headers.get('Idempotency-Key')).toBe('follow-up-outcome-fixed-key');
    request.flush({ success: true, message: 'Recorded', data: {} });

    http.expectNone(`${API_CONFIG.baseUrl}/tasks/task-7/complete`);
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/activities`);
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/bookings`);
  });
});
