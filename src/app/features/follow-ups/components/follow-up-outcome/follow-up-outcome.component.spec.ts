import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { of } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthUser, SelectedWorkspace } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import { FollowUpOutcomeResponse, FollowUpTask } from '../../models/follow-up.models';
import { FollowUpOutcomeComponent } from './follow-up-outcome.component';

interface ExposedOutcomeComponent {
  form: FormGroup;
  task(): FollowUpTask | null;
  saving(): boolean;
  uncertainSubmission(): boolean;
  submitError(): string;
  fieldErrors(): Record<string, string>;
  success(): FollowUpOutcomeResponse | null;
  submit(): void;
  retrySameSubmission(): void;
  nextActionChanged(): void;
}

const user: AuthUser = {
  id: 'user-1',
  name: 'Current User',
  email: 'current@example.com',
  login_id: 'current.user',
};

function followUp(overrides: Partial<FollowUpTask> = {}): FollowUpTask {
  return {
    id: 'task-1',
    row_version: 7,
    status: 'pending',
    purpose: 'Call about consultation',
    remarks: null,
    due_at: '2026-11-27T03:00:00Z',
    timezone: 'Asia/Dhaka',
    is_overdue: true,
    contact_method: 'phone_call',
    priority: 'normal',
    assigned_user: { id: 'staff-1', label: 'Assigned Staff' },
    created_by: { id: 'user-1', label: 'Current User' },
    lead: {
      id: 'lead-1',
      tracking_id: 'PL-101',
      name: 'Jane Doe',
      phone: '01700000000',
      whatsapp_number: '01700000000',
      email: 'jane@example.com',
      lifecycle_status: 'qualified',
      service_interest_id: 11,
      service_interest_label: 'Consultation',
    },
    completed_at: null,
    cancelled_at: null,
    created_at: '2026-11-20T08:00:00Z',
    outcome: null,
    capabilities: {
      can_update: true,
      can_complete: true,
      can_cancel: true,
      can_reassign: false,
      can_record_outcome: true,
      can_create_next_follow_up: false,
      can_create_booking: false,
      can_update_service_interest: false,
      blocking_reasons: [],
    },
    ...overrides,
  };
}

function outcomeResponse(
  request: Record<string, any>,
  options: { replay?: boolean; next?: FollowUpTask | null; booking?: boolean } = {},
): FollowUpOutcomeResponse {
  const completed = followUp({
    status: 'completed',
    row_version: 8,
    completed_at: '2026-11-28T04:00:00Z',
    capabilities: {
      ...followUp().capabilities,
      can_record_outcome: false,
      can_create_next_follow_up: false,
      can_create_booking: false,
      can_update_service_interest: false,
      blocking_reasons: ['task_not_open'],
    },
  });
  const outcome = {
    id: 'outcome-1',
    code: request['outcome_code'],
    label: request['outcome_code'] === 'not_reached' ? 'Not reached / No answer' : 'Connected',
    contact_method: request['contact_method'],
    occurred_at: request['occurred_at'],
    activity_id: 'activity-1',
    remarks: request['remarks'],
    performed_by: { id: 'user-1', label: 'Current User' },
    recorded_at: '2026-11-28T04:01:00Z',
    next_action: request['next_action'].type,
    next_task_id: options.next?.id || null,
    booking_id: options.booking ? 'booking-1' : null,
    updated_service_interest_id: request['service_interest_id'] || null,
    updated_lead_row_version: request['service_interest_id'] ? 5 : null,
  } as const;
  completed.outcome = outcome;
  return {
    success: true,
    message: options.replay ? 'Follow-up outcome already recorded' : 'Follow-up outcome recorded',
    data: {
      follow_up: completed,
      outcome,
      activity_id: 'activity-1',
      next_follow_up: options.next || null,
      booking: options.booking
        ? {
            id: 'booking-1',
            lead_id: 'lead-1',
            scheduled_at: request['next_action'].scheduled_at,
            duration_minutes: request['next_action'].duration_minutes,
            ends_at: null,
            timezone: 'Asia/Dhaka',
            responsible_user_id: request['next_action'].responsible_user_id,
            service_id: request['next_action'].service_id,
            status: 'scheduled',
            row_version: 1,
          }
        : null,
      idempotent_replay: Boolean(options.replay),
      updated_lead_row_version: request['service_interest_id'] ? 5 : null,
    },
  };
}

describe('FollowUpOutcomeComponent', () => {
  let http: HttpTestingController;
  let selectedWorkspace: WritableSignal<SelectedWorkspace | null>;
  let timezone: WritableSignal<string | null>;
  let timezoneRevision: WritableSignal<number>;

  beforeEach(() => {
    selectedWorkspace = signal({ id: 'workspace-1', name: 'Clinic One', slug: 'one' });
    timezone = signal<string | null>('Asia/Dhaka');
    timezoneRevision = signal(1);
    TestBed.configureTestingModule({
      imports: [FollowUpOutcomeComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace,
            user: signal<AuthUser | null>(user),
          },
        },
        {
          provide: WorkspaceTimezoneService,
          useValue: {
            timezone: () => timezone(),
            configured: () => Boolean(timezone()),
            revision: timezoneRevision,
            refresh: () => of({ timezone: timezone(), configured: Boolean(timezone()) }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function create(task = followUp()): {
    fixture: ComponentFixture<FollowUpOutcomeComponent>;
    component: ExposedOutcomeComponent;
  } {
    const fixture = TestBed.createComponent(FollowUpOutcomeComponent);
    fixture.componentRef.setInput('taskId', task.id);
    fixture.detectChanges();
    const detail = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/${task.id}`);
    expect(detail.request.method).toBe('GET');
    detail.flush({ success: true, data: task });
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as unknown as ExposedOutcomeComponent,
    };
  }

  function flushSupport(task: FollowUpTask): void {
    if (task.capabilities.can_create_next_follow_up || task.capabilities.can_create_booking) {
      http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/eligible-assignees`).flush({
        success: true,
        data: [
          { id: 'user-1', label: 'Current User' },
          { id: 'staff-2', label: 'Staff Two' },
        ],
      });
    }
    if (task.capabilities.can_create_booking || task.capabilities.can_update_service_interest) {
      http.expectOne(`${API_CONFIG.baseUrl}/leads/dropdown-options`).flush({
        success: true,
        data: {
          service_interest: [
            { id: 11, label: 'Consultation' },
            { id: 12, label: 'TMS' },
          ],
        },
      });
    }
    if (task.capabilities.can_update_service_interest) {
      http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`).flush({
        success: true,
        data: { id: 'lead-1', row_version: 4 },
      });
    }
  }

  function patchBase(component: ExposedOutcomeComponent, code = 'connected'): void {
    component.form.patchValue({
      occurredDate: '2026-11-28',
      occurredTime: '10:00',
      contactMethod: 'phone_call',
      outcomeCode: code,
      remarks: code === 'not_interested' ? 'Declined further contact' : 'Attempt recorded',
    });
  }

  it('loads fresh detail/version and hides executable controls when capability is revoked', () => {
    const blocked = followUp({
      status: 'completed',
      capabilities: {
        ...followUp().capabilities,
        can_record_outcome: false,
        blocking_reasons: ['task_not_open'],
      },
    });
    const { fixture, component } = create(blocked);

    expect(component.task()?.row_version).toBe(7);
    expect(fixture.nativeElement.textContent).toContain('can no longer record an outcome');
    expect(fixture.nativeElement.querySelector('button[type="submit"]')).toBeNull();
  });

  it.each(['connected', 'not_reached'] as const)(
    'records %s separately from the scheduled time and completes through one combined request',
    (code) => {
      const { component } = create();
      patchBase(component, code);
      component.form.patchValue({ nextAction: 'none' });

      component.submit();
      component.submit();
      const requests = http.match(
        (request) =>
          request.url === `${API_CONFIG.baseUrl}/follow-ups/task-1/outcome` &&
          request.method === 'POST',
      );
      expect(requests).toHaveLength(1);
      const request = requests[0];
      expect(request.request.body).toEqual({
        row_version: 7,
        occurred_at: '2026-11-28T10:00:00+06:00',
        contact_method: 'phone_call',
        outcome_code: code,
        remarks: 'Attempt recorded',
        next_action: { type: 'none' },
      });
      expect(request.request.body.occurred_at).not.toBe(followUp().due_at);
      expect(request.request.headers.get('Idempotency-Key')).toMatch(/^follow-up-outcome-/);
      request.flush(outcomeResponse(request.request.body));

      expect(component.success()?.data.follow_up.status).toBe('completed');
      http.expectNone(`${API_CONFIG.baseUrl}/tasks/task-1/complete`);
      http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/activities`);
    },
  );

  it('allows outcome-only submission with labelled UTC fallback when clinic timezone is missing', () => {
    timezone.set(null);
    const { fixture, component } = create(followUp({ timezone: null }));
    patchBase(component);
    component.form.patchValue({ remarks: '', nextAction: 'none' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('UTC fallback');

    component.submit();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);
    expect(request.request.body.occurred_at).toBe('2026-11-28T10:00:00+00:00');
    request.flush(outcomeResponse(request.request.body));
  });

  it('serializes only the selected next Follow-up branch', () => {
    const task = followUp({
      capabilities: { ...followUp().capabilities, can_create_next_follow_up: true },
    });
    const { component } = create(task);
    flushSupport(task);
    patchBase(component);
    component.form.patchValue({
      nextAction: 'follow_up',
      followUpDate: '2026-12-05',
      followUpTime: '09:30',
      followUpAssigneeId: 'staff-2',
      followUpContactMethod: 'whatsapp',
      followUpPurpose: 'Second call',
      followUpRemarks: 'Use WhatsApp number',
      followUpPriority: 'high',
      bookingServiceId: 99,
      bookingRemarks: 'Must not be sent',
    });

    component.submit();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);
    expect(request.request.body.next_action).toEqual({
      type: 'follow_up',
      due_at: '2026-12-05T09:30:00+06:00',
      assigned_user_id: 'staff-2',
      contact_method: 'whatsapp',
      purpose: 'Second call',
      remarks: 'Use WhatsApp number',
      priority: 'high',
    });
    expect(request.request.body.next_action).not.toHaveProperty('service_id');
    request.flush(outcomeResponse(request.request.body, { next: followUp({ id: 'task-2' }) }));
  });

  it('serializes Booking and explicit service update with their authoritative versions', () => {
    const task = followUp({
      capabilities: {
        ...followUp().capabilities,
        can_create_booking: true,
        can_update_service_interest: true,
      },
    });
    const { component } = create(task);
    flushSupport(task);
    patchBase(component);
    component.form.patchValue({
      nextAction: 'booking',
      bookingDate: '2026-12-06',
      bookingTime: '11:00',
      bookingDurationMinutes: 45,
      bookingServiceId: 12,
      bookingResponsibleUserId: 'staff-2',
      bookingRemarks: 'Initial booking',
      updateServiceInterest: true,
      serviceInterestId: 12,
      followUpPurpose: 'Must not be sent',
    });

    component.submit();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);
    expect(request.request.body).toEqual(
      expect.objectContaining({
        row_version: 7,
        service_interest_id: 12,
        lead_row_version: 4,
        next_action: {
          type: 'booking',
          scheduled_at: '2026-12-06T11:00:00+06:00',
          duration_minutes: 45,
          service_id: 12,
          responsible_user_id: 'staff-2',
          remarks: 'Initial booking',
        },
      }),
    );
    expect(request.request.body.next_action).not.toHaveProperty('purpose');
    request.flush(outcomeResponse(request.request.body, { booking: true }));
  });

  it('validates only the active branch and required outcome remarks', () => {
    const task = followUp({
      capabilities: { ...followUp().capabilities, can_create_next_follow_up: true },
    });
    const { component } = create(task);
    flushSupport(task);
    patchBase(component, 'not_interested');
    component.form.patchValue({ remarks: '', nextAction: 'follow_up', followUpPurpose: '' });

    component.submit();
    expect(component.fieldErrors()['remarks']).toContain('required');
    http.expectNone(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);

    component.form.patchValue({ remarks: 'Not interested', nextAction: 'none' });
    component.submit();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);
    expect(request.request.body.next_action).toEqual({ type: 'none' });
    request.flush(outcomeResponse(request.request.body));
  });

  it('recovers an uncertain response with the identical frozen payload and key', () => {
    const { component } = create();
    patchBase(component);
    component.submit();
    const first = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);
    const body = first.request.body;
    const key = first.request.headers.get('Idempotency-Key');
    first.error(new ProgressEvent('network error'));
    expect(component.uncertainSubmission()).toBe(true);

    component.retrySameSubmission();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`);
    expect(retry.request.body).toEqual(body);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.flush(outcomeResponse(body, { replay: true }));

    expect(component.success()?.data.idempotent_replay).toBe(true);
  });

  it('preserves the draft and refreshes authoritative detail after a version conflict', () => {
    const { component } = create();
    patchBase(component);
    component.form.patchValue({ remarks: 'Keep this text' });
    component.submit();
    http
      .expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1/outcome`)
      .flush(
        { detail: { code: 'stale_task_version', message: 'Follow-up was modified' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1`)
      .flush({ success: true, data: followUp({ row_version: 8 }) });

    expect(component.submitError()).toContain('modified');
    expect(component.form.get('remarks')?.value).toBe('Keep this text');
    expect(component.task()?.row_version).toBe(8);
  });

  it('ignores a previous-workspace detail response', () => {
    const fixture = TestBed.createComponent(FollowUpOutcomeComponent);
    fixture.componentRef.setInput('taskId', 'task-1');
    fixture.detectChanges();
    const detail = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1`);
    selectedWorkspace.set({ id: 'workspace-2', name: 'Clinic Two', slug: 'two' });
    fixture.detectChanges();
    const current = http.expectOne(`${API_CONFIG.baseUrl}/follow-ups/task-1`);
    detail.flush({ success: true, data: followUp({ id: 'old-task' }) });
    current.flush({ success: true, data: followUp({ id: 'current-task' }) });

    const component = fixture.componentInstance as unknown as ExposedOutcomeComponent;
    expect(component.task()?.id).toBe('current-task');
  });
});
