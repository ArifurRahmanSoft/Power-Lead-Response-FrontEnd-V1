import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthUser, PERMISSIONS, PermissionKey } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import { LeadConversionResult } from '../../../customers/models/customer.models';
import { OutboundMessage } from '../../../mail/models/outbound-message.models';
import {
  LeadActivity,
  LeadAssignmentHistory,
  LeadBooking,
  LeadBookingEvent,
  Lead,
} from '../../models/lead.models';
import { LeadsService } from '../../services/leads.service';
import { LeadDetailComponent } from './lead-detail.component';

interface ExposedLeadDetail {
  lead: WritableSignal<Lead | null>;
  emailEligibilityIssues(): readonly string[];
  activityForm: FormGroup;
  replyForm: FormGroup;
  bookingForm: FormGroup;
  assignmentForm: FormGroup;
  engagementReason: FormControl<string>;
  priorityControl: FormControl<string>;
  cancellationNotes: FormControl<string>;
  activityPage(): number;
  activityPageCount(): number;
  activityTotal(): number;
  timelineEntries(): Array<{
    kind: 'activity' | 'booking' | 'assignment';
    id: string;
    event?: LeadBookingEvent;
    assignment?: LeadAssignmentHistory;
    current?: boolean;
  }>;
  taskRefreshRequest(): number;
  conversionResult(): LeadConversionResult | null;
  conversionSaving(): boolean;
  conversionError(): string;
  duplicateCustomerId(): string | null;
  engagementModalOpen(): boolean;
  engagementSaving(): boolean;
  engagementError(): string;
  errorMessage(): string;
  contactModalOpen(): boolean;
  savingStatus(): boolean;
  canConvert(): boolean;
  canMarkContacted(): boolean;
  nextStatuses(): string[];
  outboundStatusLabel(status: string): string;
  outboundFailureReason(message: OutboundMessage): string;
  openLogContact(): void;
  openCorrection(activity: LeadActivity): void;
  openRecordReply(): void;
  openRecordBooking(): void;
  openReschedule(booking: LeadBooking): void;
  openCancelBooking(booking: LeadBooking): void;
  openAssignment(): void;
  openConversion(): void;
  closeConversion(): void;
  openEngagement(): void;
  closeEngagement(): void;
  openContacted(): void;
  closeContacted(): void;
  saveActivity(): void;
  saveReply(): void;
  saveBooking(): void;
  confirmBookingTimezoneReview(): void;
  cancelBooking(): void;
  saveAssignment(): void;
  saveConversion(): void;
  markEngaged(): void;
  markContacted(): void;
  updatePriority(): void;
  loadActivities(page: number): void;
}

const currentUser: AuthUser = {
  id: 'user-1',
  login_id: 'owner',
  name: 'Workspace Owner',
  email: 'owner@example.com',
};

const lead = {
  id: 'lead-1',
  tracking_id: 'PL-001',
  first_name: 'Jane',
  last_name: 'Doe',
  email: 'jane@example.com',
  email_status: 'valid',
  consent_status: 'unknown',
  status: 'new',
  priority: 'normal',
  source: 'manual',
  assigned_user_id: null,
  import_batch_id: null,
  created_at: '2026-10-12T08:00:00Z',
  created_by: 'user-1',
  updated_at: '2026-10-12T08:00:00Z',
  updated_by: 'user-1',
  row_version: 1,
  can_convert_to_customer: true,
  conversion_blocking_reason: null,
  can_mark_engaged: false,
  engagement_blocking_reason: 'lead_must_be_contacted',
};

function activity(overrides: Partial<LeadActivity> = {}): LeadActivity {
  return {
    id: 'activity-1',
    lead_id: 'lead-1',
    activity_type: 'initial_contact',
    channel: 'phone',
    direction: 'outbound',
    occurred_at: '2026-10-12T04:30:00Z',
    performed_by: 'user-1',
    outcome: 'Connected',
    notes: 'Called from an external phone.',
    related_activity_id: null,
    recorded_by: 'user-1',
    recorded_at: '2026-10-12T04:35:00Z',
    is_system: false,
    is_amendment: false,
    externally_performed: false,
    provider_verified: false,
    amendment_reason: null,
    email_delivery_verified: false,
    ...overrides,
  };
}

function booking(overrides: Partial<LeadBooking> = {}): LeadBooking {
  return {
    id: 'booking-1',
    lead_id: 'lead-1',
    scheduled_at: '2026-10-15T04:30:00Z',
    duration_minutes: 45,
    ends_at: '2026-10-15T05:15:00Z',
    timezone: 'Asia/Dhaka',
    responsible_user_id: 'user-1',
    source: 'manual',
    status: 'scheduled',
    notes: 'Discovery call',
    provider_verified: false,
    created_by: 'user-1',
    created_at: '2026-10-13T04:00:00Z',
    updated_by: 'user-1',
    updated_at: '2026-10-13T04:00:00Z',
    row_version: 1,
    ...overrides,
  };
}

function bookingEvent(overrides: Partial<LeadBookingEvent> = {}): LeadBookingEvent {
  return {
    id: 'booking-event-1',
    event_type: 'created',
    previous_status: null,
    new_status: 'scheduled',
    previous_scheduled_at: null,
    new_scheduled_at: '2026-10-15T04:30:00Z',
    previous_duration_minutes: null,
    new_duration_minutes: 45,
    previous_ends_at: null,
    new_ends_at: '2026-10-15T05:15:00Z',
    previous_timezone: null,
    new_timezone: 'Asia/Dhaka',
    notes: 'Discovery call',
    recorded_by: 'user-1',
    recorded_at: '2026-10-13T04:00:00Z',
    ...overrides,
  };
}

function assignmentHistory(overrides: Partial<LeadAssignmentHistory> = {}): LeadAssignmentHistory {
  return {
    id: 'assignment-1',
    lead_id: 'lead-1',
    previous_assignee_id: 'user-1',
    new_assignee_id: 'user-2',
    actor_user_id: 'user-1',
    assigned_at: '2026-10-14T04:00:00Z',
    reason: 'Balance the active workload',
    task_disposition: 'transfer',
    affected_task_count: 2,
    lead_row_version: 2,
    ...overrides,
  };
}

describe('LeadDetailComponent activity timeline', () => {
  let fixture: ComponentFixture<LeadDetailComponent>;
  let component: ExposedLeadDetail;
  let http: HttpTestingController;
  let router: Router;
  let permissions: Set<PermissionKey>;

  beforeEach(() => {
    permissions = new Set([PERMISSIONS.leadsView, PERMISSIONS.leadsUpdate]);
    TestBed.configureTestingModule({
      imports: [LeadDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'lead-1' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
        {
          provide: AuthService,
          useValue: {
            user: signal<AuthUser | null>(currentUser),
            selectedWorkspace: signal({ id: 'workspace-1', name: 'Clinic', slug: 'clinic' }),
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
        {
          provide: WorkspaceTimezoneService,
          useValue: {
            timezone: () => 'Asia/Dhaka',
            configured: () => true,
            status: () => 'configured',
            revision: () => 1,
            refresh: () => of({ timezone: 'Asia/Dhaka', configured: true, row_version: 1 }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(LeadDetailComponent);
    component = fixture.componentInstance as unknown as ExposedLeadDetail;
    fixture.detectChanges();
    http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`).flush({ success: true, data: lead });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings?page=1&size=100`)
      .flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/assignment-history?page=1&size=100`)
      .flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });
    fixture.detectChanges();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/clinic-intake`)
      .flush({ detail: 'Clinic intake not found' }, { status: 404, statusText: 'Not Found' });
  });

  afterEach(() => http.verify());

  function flushTimeline(items: LeadActivity[] = [], total = items.length, page = 1): void {
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/activities?page=${page}&size=100`)
      .flush({ success: true, data: { items, page, size: 100, total } });
    fixture.detectChanges();
  }

  it('displays the dedicated WhatsApp number in contact details', () => {
    flushTimeline();
    component.lead.set({ ...lead, whatsapp_number: '+8801712345678' } as Lead);
    fixture.detectChanges();

    const contact = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.detail-card'),
    ).find((card) => card.querySelector('h2')?.textContent?.trim() === 'Contact')!;
    expect(contact.textContent).toContain('WhatsApp Number');
    expect(contact.textContent).toContain('+8801712345678');
  });

  it('shows the read-only operational summary without replacing lifecycle fields', () => {
    flushTimeline();
    component.lead.set({
      ...lead,
      operational_summary: {
        position_code: 'booked',
        position_label: 'Booked',
        attention: {
          indicators: ['overdue_follow_up'],
          pending_follow_up_count: 1,
          overdue_follow_up_count: 1,
          unresolved_past_booking_count: 1,
        },
        next_follow_up: {
          id: 'follow-up-1',
          due_at: '2026-12-01T03:00:00Z',
          timezone: 'Asia/Dhaka',
          status: 'pending',
          contact_method: 'phone_call',
          assigned_staff: { id: 'user-1', label: 'Nadia' },
          is_overdue: true,
        },
        next_booking: {
          id: 'booking-1',
          scheduled_at: '2026-12-02T03:00:00Z',
          expected_end_at: '2026-12-02T03:30:00Z',
          timezone: 'Asia/Dhaka',
          status: 'scheduled',
          responsible_staff: { id: 'user-2', label: 'Omar' },
          attention_state: 'upcoming',
        },
        recommended_action: {
          code: 'view_scheduled_booking',
          label: 'View scheduled booking',
          can_perform: true,
          blocking_reasons: [],
          target: { type: 'booking', id: 'booking-1' },
          due_at: null,
          scheduled_at: '2026-12-02T03:00:00Z',
          timezone: 'Asia/Dhaka',
          assigned_staff: { id: 'user-2', label: 'Omar' },
        },
        last_communication: null,
        capabilities: {
          can_create_follow_up: true,
          can_log_contact: true,
          can_view_patient: false,
        },
        calculated_at: '2026-12-01T04:00:00Z',
      },
    } as Lead);
    fixture.detectChanges();

    const summary = fixture.nativeElement.querySelector('.operational-summary-card') as HTMLElement;
    expect(summary.textContent).toContain('Booked');
    expect(summary.textContent).toContain('1 overdue Follow-up');
    expect(summary.textContent).toContain('1 attendance outcome');
    expect(summary.textContent).toContain('Next Follow-up');
    expect(summary.textContent).toContain('Next Booking');
    expect(summary.textContent).toContain('No recorded communication');
    expect(fixture.nativeElement.textContent).toContain('Lifecycle status');
    expect(summary.querySelector('a[href*="booking_id=booking-1"]')).not.toBeNull();
  });

  it('refetches the operational summary after a shared workflow mutation', () => {
    flushTimeline();
    component.lead.set({ ...lead, operational_summary: null } as Lead);

    TestBed.inject(LeadsService).notifyExternalMutation();
    http
      .expectOne((request) => request.url.endsWith('/leads/lead-1'))
      .flush({
        success: true,
        data: {
          ...lead,
          operational_summary: {
            position_code: 'needs_next_action',
            position_label: 'Needs next action',
            attention: {
              indicators: [],
              pending_follow_up_count: 0,
              overdue_follow_up_count: 0,
              unresolved_past_booking_count: 0,
            },
            next_follow_up: null,
            next_booking: null,
            recommended_action: {
              code: 'decide_next_action',
              label: 'Decide next action',
              can_perform: true,
              blocking_reasons: [],
              target: { type: 'lead', id: 'lead-1' },
              due_at: null,
              scheduled_at: null,
              timezone: null,
              assigned_staff: null,
            },
            last_communication: null,
            capabilities: {
              can_create_follow_up: true,
              can_log_contact: true,
              can_view_patient: false,
            },
            calculated_at: '2026-12-01T05:00:00Z',
          },
        },
      });
    fixture.detectChanges();

    expect(component.lead()?.operational_summary?.position_label).toBe('Needs next action');
  });

  it('blocks only explicitly denied lead consent without calling unknown or empty consent granted', () => {
    flushTimeline();
    expect(component.emailEligibilityIssues()).toEqual([]);

    component.lead.set({ ...lead, consent_status: '' } as unknown as Lead);
    expect(component.emailEligibilityIssues()).toEqual([]);

    component.lead.set({ ...lead, consent_status: 'denied' } as unknown as Lead);
    expect(component.emailEligibilityIssues()).toEqual([
      'Lead email consent is explicitly denied.',
    ]);

    component.lead.set({ ...lead, consent_status: 'withdrawn' } as unknown as Lead);
    expect(component.emailEligibilityIssues()).toEqual(['Lead email consent was withdrawn.']);
  });

  it('labels backend message outcomes without conflating them with contact type', () => {
    flushTimeline();
    const message = {
      id: 'message-1',
      status: 'unknown',
      contact_stage: 'follow_up',
      failure_reason: null,
      events: [],
    } as unknown as OutboundMessage;

    expect(component.outboundStatusLabel('sent')).toBe('Sent');
    expect(component.outboundStatusLabel('queued')).toBe('Queued — not sent');
    expect(component.outboundStatusLabel(message.status)).toBe('Unknown — uncertain outcome');
    expect(message.contact_stage).toBe('follow_up');
    expect(component.outboundFailureReason(message)).toBe(
      'Delivery outcome is uncertain. This message will not be automatically resent.',
    );

    message.status = 'failed';
    message.events = [
      {
        status: 'failed',
        safe_reason: 'Mailbox rejected the message',
        occurred_at: '2026-10-15T04:30:00Z',
      },
    ];
    expect(component.outboundFailureReason(message)).toBe('Mailbox rejected the message');
  });

  it('defaults the performer to the current user and posts a timezone-aware record only', () => {
    flushTimeline();
    component.openLogContact();
    component.activityForm.patchValue({
      activityType: 'follow_up',
      channel: 'phone',
      occurredAt: '2026-10-13T10:30',
      outcome: 'Requested another call',
      notes: 'No message was sent.',
    });

    component.saveActivity();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/activities`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.performed_by).toBe('user-1');
    expect(request.request.body.direction).toBe('outbound');
    expect(request.request.body.occurred_at).toMatch(/(?:Z|[+-]\d{2}:\d{2})$/);
    expect(request.request.url).not.toContain('mail');
    request.flush({ success: true, message: 'Lead activity recorded', data: activity() });
    flushTimeline([activity()]);
  });

  it('loads requested history pages and records an authorized correction as an amendment', () => {
    const original = activity();
    const history = Array.from({ length: 12 }, (_, index) =>
      activity({ id: `activity-${index + 1}` }),
    );
    flushTimeline(history, 12);
    expect(component.activityPageCount()).toBe(2);

    component.loadActivities(2);
    expect(component.activityPage()).toBe(2);

    component.openCorrection(original);
    component.activityForm.patchValue({
      outcome: 'Follow-up requested',
      amendmentReason: 'Corrected the outcome from the call notes',
    });
    component.saveActivity();

    const request = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-1/activities/activity-1/amendments`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(
      expect.objectContaining({
        amendment_reason: 'Corrected the outcome from the call notes',
        outcome: 'Follow-up requested',
      }),
    );
    request.flush({
      success: true,
      message: 'Lead activity amendment recorded',
      data: activity({ id: 'activity-2', is_amendment: true }),
    });
    flushTimeline([activity({ id: 'activity-13', is_amendment: true }), ...history], 13);
  });

  it('does not request the workspace user list without backend list permission', () => {
    flushTimeline();
    http.expectNone(`${API_CONFIG.baseUrl}/settings/users?page=1&size=100`);
    expect(component.activityForm.get('performedBy')?.value).toBe('user-1');
  });

  it('records a linked reply without changing the lead or sending a message', () => {
    const outbound = activity();
    flushTimeline([outbound]);
    component.openRecordReply();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/activities?page=1&size=100`)
      .flush({ success: true, data: { items: [outbound], page: 1, size: 100, total: 1 } });
    component.replyForm.patchValue({
      channel: 'email',
      occurredAt: '2026-10-13T14:30',
      summary: 'Confirmed the requested meeting time.',
    });

    component.saveReply();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/replies`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.related_outbound_activity_id).toBe('activity-1');
    expect(request.request.body.occurred_at).toMatch(/(?:Z|[+-]\d{2}:\d{2})$/);
    expect(request.request.url).not.toContain('mail');
    request.flush({
      success: true,
      message: 'Manual reply recorded',
      data: {
        id: 'reply-1',
        lead_id: 'lead-1',
        channel: 'email',
        occurred_at: '2026-10-13T08:30:00Z',
        summary: 'Confirmed the requested meeting time.',
        related_outbound_activity_id: 'activity-1',
        recorded_by: 'user-1',
        recorded_at: '2026-10-13T08:31:00Z',
        provider_verified: false,
      },
    });
    flushTimeline([activity({ id: 'reply-activity', activity_type: 'inbound_reply' })]);
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1`);
  });

  it('records a manual booking in the user timezone and prevents duplicate submission', () => {
    flushTimeline();
    component.openRecordBooking();
    component.bookingForm.patchValue({
      scheduledAt: '2026-10-15T10:30',
      durationMinutes: 45,
      notes: 'Discovery call',
    });

    component.saveBooking();
    component.saveBooking();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(
      expect.objectContaining({
        responsible_user_id: 'user-1',
        duration_minutes: 45,
        source: 'manual',
        status: 'scheduled',
      }),
    );
    expect(request.request.body.scheduled_at).toBe('2026-10-15T10:30:00+06:00');
    expect(request.request.body.timezone).toBeUndefined();
    request.flush({ success: true, message: 'Booking recorded', data: booking() });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings?page=1&size=100`)
      .flush({ success: true, data: { items: [booking()], page: 1, size: 100, total: 1 } });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings/booking-1/history?page=1&size=100`)
      .flush({
        success: true,
        data: { items: [bookingEvent()], page: 1, size: 100, total: 1 },
      });
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1`);
  });

  it('uses row versions for authorized booking rescheduling and cancellation', () => {
    flushTimeline();
    const scheduled = booking({ row_version: 4 });
    component.openReschedule(scheduled);
    component.bookingForm.patchValue({
      scheduledAt: '2026-10-16T11:00',
      durationMinutes: 60,
      notes: 'New time',
    });
    component.confirmBookingTimezoneReview();
    component.saveBooking();

    const reschedule = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-1/bookings/booking-1/reschedule`,
    );
    expect(reschedule.request.body.row_version).toBe(4);
    expect(reschedule.request.body.scheduled_at).toBe('2026-10-16T11:00:00+06:00');
    expect(reschedule.request.body.duration_minutes).toBe(60);
    const rescheduled = booking({ row_version: 5, updated_at: '2026-10-13T05:00:00Z' });
    reschedule.flush({ success: true, message: 'Booking rescheduled', data: rescheduled });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings?page=1&size=100`)
      .flush({ success: true, data: { items: [rescheduled], page: 1, size: 100, total: 1 } });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings/booking-1/history?page=1&size=100`)
      .flush({
        success: true,
        data: {
          items: [bookingEvent({ event_type: 'rescheduled', id: 'booking-event-2' })],
          page: 1,
          size: 100,
          total: 1,
        },
      });

    component.openCancelBooking(rescheduled);
    component.cancellationNotes.setValue('Customer requested cancellation');
    component.cancelBooking();
    const cancellation = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/lead-1/bookings/booking-1/cancel`,
    );
    expect(cancellation.request.body).toEqual({
      row_version: 5,
      notes: 'Customer requested cancellation',
    });
    cancellation.flush({
      success: true,
      message: 'Booking cancelled',
      data: booking({ status: 'cancelled', row_version: 6 }),
    });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings?page=1&size=100`)
      .flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });
  });

  it('loads every booking-history page, preserves descending order, and removes duplicates', () => {
    flushTimeline();
    component.openRecordBooking();
    component.bookingForm.patchValue({ scheduledAt: '2026-10-15T10:30', durationMinutes: 45 });
    component.saveBooking();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings`)
      .flush({ success: true, data: booking() });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings?page=1&size=100`)
      .flush({ success: true, data: { items: [booking()], page: 1, size: 100, total: 1 } });

    const latest = bookingEvent({
      id: 'event-z',
      event_type: 'rescheduled',
      recorded_at: '2026-10-14T04:00:00Z',
    });
    const created = bookingEvent({ id: 'event-a' });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings/booking-1/history?page=1&size=100`)
      .flush({ success: true, data: { items: [latest], page: 1, size: 100, total: 101 } });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/bookings/booking-1/history?page=2&size=100`)
      .flush({
        success: true,
        data: { items: [latest, created], page: 2, size: 100, total: 101 },
      });

    const entries = component.timelineEntries();
    expect(component.activityTotal()).toBe(2);
    expect(entries.map((entry) => entry.event?.id)).toEqual(['event-z', 'event-a']);
    expect(entries.filter((entry) => entry.current)).toHaveLength(1);
    expect(entries[0].current).toBe(true);
  });

  it('transfers responsibility with the selected pending-task disposition and adds history', () => {
    flushTimeline();
    permissions.add(PERMISSIONS.leadsAssign);
    permissions.add(PERMISSIONS.settingsUsersView);
    const raw = fixture.componentInstance as any;
    raw.performerUsers.set([
      {
        id: 'user-1',
        display_name: 'Workspace Owner',
        role_name: 'Owner',
        is_active: true,
      },
      {
        id: 'user-2',
        display_name: 'Second Owner',
        role_name: 'Operator',
        is_active: true,
      },
    ]);

    component.openAssignment();
    component.assignmentForm.patchValue({
      newAssigneeId: 'user-2',
      reason: 'Balance the active workload',
      taskDisposition: 'transfer',
    });
    component.saveAssignment();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({
      row_version: 1,
      assigned_user_id: 'user-2',
      assignment_reason: 'Balance the active workload',
      pending_task_disposition: 'transfer',
    });
    request.flush({
      success: true,
      message: 'Lead updated',
      data: { ...lead, assigned_user_id: 'user-2', row_version: 2 },
    });
    http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/assignment-history?page=1&size=100`).flush({
      success: true,
      data: { items: [assignmentHistory()], page: 1, size: 100, total: 1 },
    });

    expect(component.taskRefreshRequest()).toBe(1);
    expect(component.timelineEntries().some((entry) => entry.kind === 'assignment')).toBe(true);
  });

  it('refreshes the current lead, history, and scoped tasks after a stale priority update', () => {
    flushTimeline();
    component.priorityControl.setValue('high');
    component.updatePriority();

    const update = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`);
    expect(update.request.body).toEqual({ row_version: 1, priority: 'high' });
    update.flush(
      { detail: 'Lead was modified by another request' },
      { status: 409, statusText: 'Conflict' },
    );
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush({ success: true, data: { ...lead, priority: 'urgent', row_version: 2 } });
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/assignment-history?page=1&size=100`)
      .flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });

    expect(component.priorityControl.value).toBe('urgent');
    expect(component.taskRefreshRequest()).toBe(1);
  });

  it('converts a NEW lead with only row_version and prevents duplicate clicks', () => {
    flushTimeline();
    const raw = fixture.componentInstance as any;
    raw.lead.set({ ...lead, status: 'new', can_convert_to_customer: true });

    component.saveConversion();
    component.saveConversion();

    const requests = http.match(`${API_CONFIG.baseUrl}/leads/lead-1/convert`);
    expect(requests).toHaveLength(1);
    const request = requests[0];
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ row_version: 1 });
    expect(request.request.url).not.toMatch(/mail|message|send/);
    request.flush({
      success: true,
      message: 'Lead converted to customer',
      data: {
        idempotent_replay: false,
        customer: {
          id: 'customer-1',
          first_name: 'Jane',
          last_name: 'Doe',
          email: 'jane@example.com',
          phone: null,
          company: null,
          communication_purpose: 'customer_relationship',
          communication_consent_status: 'unknown',
          channel_restrictions: [],
          suppressed_at: null,
          suppression_reason: null,
          created_at: '2026-10-14T06:00:00Z',
          row_version: 1,
        },
        conversion: {
          id: 'conversion-1',
          lead_id: 'lead-1',
          customer_id: 'customer-1',
          converted_at: '2026-10-14T06:00:00Z',
          converted_by: 'user-1',
          purchased_service: null,
          reference: null,
          reason: null,
          duplicate_resolution: 'create_new',
          pending_task_disposition: 'cancel',
          pending_task_reason: 'Lead converted to customer',
          cancelled_nurture_job_count: 2,
          affected_task_count: 1,
          source_consent_status: 'unknown',
          source_consent_evidence: null,
          source_consent_reference: null,
        },
      },
    });
    expect(component.conversionResult()?.customer.id).toBe('customer-1');
    expect(component.conversionResult()?.conversion.cancelled_nurture_job_count).toBe(2);
    expect(component.taskRefreshRequest()).toBe(1);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/leads', {
      state: {
        leadConversion: {
          message: 'Lead converted to customer. The lead list and selection were refreshed.',
          customerId: null,
        },
      },
    });
    http.expectNone((candidate) => /mail|messages|send/.test(candidate.url));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('View customer');
  });

  it('shows the simple confirmation and supports cancellation without submitting', () => {
    flushTimeline();
    permissions.add(PERMISSIONS.customersConvert);
    component.lead.set({
      ...lead,
      status: 'contacted',
      company: 'Acme',
      can_convert_to_customer: true,
      conversion_blocking_reason: null,
    } as Lead);
    component.openConversion();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Set Jane Doe as a customer?');
    expect(fixture.nativeElement.textContent).toContain(
      'This record will move from Leads to Customers. Its history will be preserved.',
    );
    component.closeConversion();

    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/convert`);
  });

  it('does not retry automatically after an uncertain network failure', () => {
    flushTimeline();
    component.lead.set({ ...lead, status: 'contacted' } as Lead);

    component.saveConversion();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/convert`)
      .error(new ProgressEvent('network error'));

    expect(component.conversionSaving()).toBe(false);
    expect(component.conversionError()).toContain('outcome is uncertain');
    expect(component.conversionError()).toContain('not repeated automatically');
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/convert`);
  });

  it('shows backend lifecycle status, capabilities, and blocking reasons', () => {
    flushTimeline();
    component.lead.set({
      ...lead,
      status: 'disqualified',
      can_convert_to_customer: false,
      conversion_blocking_reason: 'lead_disqualified',
    } as Lead);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Lifecycle status');
    expect(text).toContain('Conversion unavailable');
    expect(text).toContain('Disqualified leads cannot be set as customers');
    expect(text).toContain('Mark as Engaged unavailable');
    expect(text).toContain('must be contacted');
    expect(text).not.toContain('Set as Customer');
    expect(component.canMarkContacted()).toBe(false);
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/engage`);
  });

  it('does not expose the legacy Lead conversion when an attended Booking is required', () => {
    flushTimeline();
    component.lead.set({
      ...lead,
      can_convert_to_customer: false,
      conversion_blocking_reason: 'attended_booking_required',
    } as Lead);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'requires conversion from a backend-authorized attended Booking',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Set as Customer');
    component.openConversion();
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/convert`);
  });

  it('marks a new lead contacted only after explicit authorized confirmation', () => {
    flushTimeline();
    permissions.add(PERMISSIONS.leadsStatus);
    component.lead.set({ ...lead } as Lead);
    fixture.detectChanges();

    expect(component.canMarkContacted()).toBe(true);
    expect(component.nextStatuses()).not.toContain('contacted');
    const markButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Mark as Contacted');
    expect(markButton).toBeUndefined();

    component.openContacted();
    fixture.detectChanges();
    expect(component.contactModalOpen()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('does not send a message');
    expect(fixture.nativeElement.textContent).toContain(
      'does not create or fabricate a contact log',
    );
    component.closeContacted();
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1`);

    component.openContacted();
    component.markContacted();
    component.markContacted();
    const requests = http.match(`${API_CONFIG.baseUrl}/leads/lead-1`);
    expect(requests).toHaveLength(1);
    expect(requests[0].request.method).toBe('PATCH');
    expect(requests[0].request.body).toEqual({ row_version: 1, status: 'contacted' });
    requests[0].flush({
      success: true,
      message: 'Lead updated',
      data: {
        ...lead,
        status: 'contacted',
        row_version: 2,
        can_mark_engaged: true,
        engagement_blocking_reason: null,
      },
    });

    expect(component.savingStatus()).toBe(false);
    expect(component.contactModalOpen()).toBe(false);
    expect(component.lead()?.status).toBe('contacted');
    expect(component.lead()?.can_mark_engaged).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Mark as Engaged');
    http.expectNone((candidate) => /activities|mail|messages|send/.test(candidate.url));
  });

  it('refreshes lifecycle state after a stale Mark as Contacted request', () => {
    flushTimeline();
    permissions.add(PERMISSIONS.leadsStatus);
    component.lead.set({ ...lead } as Lead);
    component.openContacted();
    component.markContacted();

    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`)
      .flush(
        { detail: 'Lead was modified by another request' },
        { status: 409, statusText: 'Conflict' },
      );
    http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`).flush({
      success: true,
      data: {
        ...lead,
        status: 'contacted',
        row_version: 2,
        can_mark_engaged: true,
        engagement_blocking_reason: null,
      },
    });

    expect(component.contactModalOpen()).toBe(false);
    expect(component.lead()?.status).toBe('contacted');
    expect(component.lead()?.can_mark_engaged).toBe(true);
    expect(component.errorMessage()).toContain('latest lifecycle status and capabilities');
  });

  it('marks engaged only through explicit confirmation and refreshes conversion capability', () => {
    flushTimeline();
    component.lead.set({
      ...lead,
      status: 'contacted',
      row_version: 4,
      can_mark_engaged: true,
      engagement_blocking_reason: null,
    } as Lead);
    expect(component.nextStatuses()).not.toContain('engaged');

    component.openEngagement();
    fixture.detectChanges();
    expect(component.engagementModalOpen()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('does not record a contact attempt');
    component.engagementReason.setValue('Confirmed active buying interest');
    component.markEngaged();
    component.markEngaged();

    const requests = http.match(`${API_CONFIG.baseUrl}/leads/lead-1/engage`);
    expect(requests).toHaveLength(1);
    expect(requests[0].request.body).toEqual({
      row_version: 4,
      reason: 'Confirmed active buying interest',
    });
    requests[0].flush({
      success: true,
      message: 'Lead marked engaged',
      data: {
        ...lead,
        status: 'engaged',
        row_version: 5,
        can_mark_engaged: false,
        engagement_blocking_reason: 'already_engaged',
        can_convert_to_customer: true,
        conversion_blocking_reason: null,
      },
    });

    expect(component.engagementSaving()).toBe(false);
    expect(component.engagementModalOpen()).toBe(false);
    expect(component.lead()?.status).toBe('engaged');
    expect(component.canConvert()).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Set as Customer');
    http.expectNone((candidate) => /activities|mail|messages|send/.test(candidate.url));
  });

  it('requires an engagement reason, supports cancellation, and refreshes stale capability', () => {
    flushTimeline();
    component.lead.set({
      ...lead,
      status: 'contacted',
      row_version: 4,
      can_mark_engaged: true,
      engagement_blocking_reason: null,
    } as Lead);
    expect(component.nextStatuses()).not.toContain('engaged');
    component.openEngagement();
    component.markEngaged();
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/engage`);
    component.closeEngagement();
    expect(component.engagementModalOpen()).toBe(false);

    component.openEngagement();
    component.engagementReason.setValue('Confirmed active buying interest');
    component.markEngaged();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/engage`)
      .flush(
        { detail: 'Lead was modified by another request' },
        { status: 409, statusText: 'Conflict' },
      );
    http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1`).flush({
      success: true,
      data: {
        ...lead,
        status: 'contacted',
        row_version: 5,
        can_mark_engaged: false,
        engagement_blocking_reason: 'engagement_not_authorized',
      },
    });

    expect(component.lead()?.row_version).toBe(5);
    expect(component.lead()?.can_mark_engaged).toBe(false);
    expect(component.engagementError()).toContain('latest lifecycle status and capabilities');
  });

  it('offers the backend duplicate customer for an explicit confirmed retry', () => {
    flushTimeline();
    const raw = fixture.componentInstance as any;
    raw.lead.set({ ...lead, status: 'contacted' });

    component.saveConversion();
    http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/convert`).flush(
      {
        detail: {
          message: 'A customer with this email already exists; retry with link_existing',
          existing_customer_id: 'customer-existing',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(component.duplicateCustomerId()).toBe('customer-existing');
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/convert`);

    component.saveConversion();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-1/convert`);
    expect(retry.request.body).toEqual({
      row_version: 1,
      duplicate_resolution: 'link_existing',
      existing_customer_id: 'customer-existing',
    });
    retry.flush({
      success: true,
      message: 'Lead converted to customer',
      data: {
        idempotent_replay: false,
        customer: { id: 'customer-existing' },
        conversion: { id: 'conversion-1' },
      },
    });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/leads', expect.any(Object));
  });
});
