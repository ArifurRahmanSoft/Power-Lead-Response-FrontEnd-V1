import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import {
  AuthUser,
  PermissionKey,
  PERMISSIONS,
  SelectedWorkspace,
} from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import {
  EligibleFollowUpLead,
  FollowUpCreateResponse,
  FollowUpOutcomeResponse,
  FollowUpTask,
} from '../../models/follow-up.models';
import { FollowUpListComponent } from './follow-up-list.component';

interface ExposedFollowUpList {
  filters: FormGroup;
  createForm: FormGroup;
  items: WritableSignal<FollowUpTask[]>;
  leadOptions(): EligibleFollowUpLead[];
  assignees(): Array<{ id: string; label: string }>;
  modalOpen(): boolean;
  saving(): boolean;
  uncertainSubmission(): boolean;
  createError(): string;
  createSuccess(): FollowUpCreateResponse | null;
  displayTimezoneLabel(task: FollowUpTask): string;
  applyFilters(): void;
  goToPage(page: number): void;
  openCreate(): void;
  chooseLead(lead: EligibleFollowUpLead): void;
  submitCreate(): void;
  retrySameSubmission(): void;
  outcomeSaved(response: FollowUpOutcomeResponse): void;
  requestLeadOptions(search: string, page: number, append: boolean): void;
}

const user: AuthUser = {
  id: 'user-1',
  name: 'Current User',
  email: 'current@example.com',
  login_id: 'current.user',
};

function eligibleLead(id = 'lead-1', name = 'Jane Doe'): EligibleFollowUpLead {
  return {
    id,
    tracking_id: `PL-${id}`,
    name,
    phone: '01700000000',
    whatsapp_number: '01700000000',
    email: 'shared@example.com',
    lifecycle_status: 'qualified',
    service_interest_label: 'Dental implant',
    pending_follow_up_count: 1,
    next_pending_due_at: '2026-11-29T03:00:00Z',
  };
}

function task(overrides: Partial<FollowUpTask> = {}): FollowUpTask {
  return {
    id: 'follow-up-1',
    row_version: 1,
    status: 'pending',
    purpose: 'Confirm treatment plan',
    remarks: null,
    due_at: '2026-11-29T03:00:00Z',
    timezone: 'Asia/Dhaka',
    is_overdue: false,
    contact_method: 'phone_call',
    priority: 'high',
    assigned_user: { id: 'user-1', label: 'Current User' },
    created_by: { id: 'user-1', label: 'Current User' },
    lead: { ...eligibleLead(), service_interest_id: 11 },
    completed_at: null,
    cancelled_at: null,
    created_at: '2026-11-28T08:00:00Z',
    outcome: null,
    capabilities: {
      can_update: true,
      can_complete: true,
      can_cancel: true,
      can_reassign: false,
      can_record_outcome: true,
      can_create_next_follow_up: true,
      can_create_booking: true,
      can_update_service_interest: true,
      blocking_reasons: [],
    },
    ...overrides,
  };
}

describe('FollowUpListComponent', () => {
  let http: HttpTestingController;
  let router: Router;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let selectedWorkspace: WritableSignal<SelectedWorkspace | null>;
  let permissions: Set<PermissionKey>;
  let timezone: WritableSignal<string | null>;
  let timezoneRevision: WritableSignal<number>;
  let timezoneRefresh: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queryParams = new BehaviorSubject(convertToParamMap({}));
    selectedWorkspace = signal({ id: 'workspace-1', name: 'Clinic One', slug: 'one' });
    permissions = new Set([PERMISSIONS.leadsView]);
    timezone = signal<string | null>('Asia/Dhaka');
    timezoneRevision = signal(1);
    timezoneRefresh = vi.fn(() =>
      of({ timezone: timezone(), configured: Boolean(timezone()), row_version: 1 }),
    );

    TestBed.configureTestingModule({
      imports: [FollowUpListComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: queryParams.asObservable() },
        },
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace,
            user: signal<AuthUser | null>(user),
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
        {
          provide: WorkspaceTimezoneService,
          useValue: {
            timezone: () => timezone(),
            configured: () => Boolean(timezone()),
            revision: timezoneRevision,
            refresh: timezoneRefresh,
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify({ ignoreCancelled: true });
  });

  function createComponent(): {
    fixture: ComponentFixture<FollowUpListComponent>;
    component: ExposedFollowUpList;
  } {
    const fixture = TestBed.createComponent(FollowUpListComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as unknown as ExposedFollowUpList,
    };
  }

  function expectList(page = '1') {
    return http.expectOne(
      (request) =>
        request.url === `${API_CONFIG.baseUrl}/follow-ups` && request.params.get('page') === page,
    );
  }

  function flushList(items: FollowUpTask[] = [], page = 1, total = items.length): void {
    expectList(String(page)).flush({
      success: true,
      data: { items, page, size: 20, total },
    });
  }

  function flushAssignees(items = [{ id: user.id, label: user.name }]): void {
    http
      .expectOne(`${API_CONFIG.baseUrl}/follow-ups/eligible-assignees`)
      .flush({ success: true, data: items });
  }

  function prepareCreate(component: ExposedFollowUpList): void {
    component.openCreate();
    component.chooseLead(eligibleLead());
    component.createForm.patchValue({
      date: '2026-11-29',
      time: '09:00',
      assignedUserId: user.id,
      contactMethod: 'whatsapp',
      purpose: '  Confirm   treatment plan  ',
      remarks: 'Bring the scan',
      priority: 'high',
    });
  }

  it('uses URL-backed server filters, resets filter pages, and paginates through the router', () => {
    queryParams.next(
      convertToParamMap({
        view: 'overdue',
        page: '2',
        search: 'PL-101',
        assignee_id: 'staff-2',
        contact_method: 'whatsapp',
        priority: 'urgent',
      }),
    );
    const { component } = createComponent();
    const request = expectList('2');
    expect(request.request.params.get('view')).toBe('overdue');
    expect(request.request.params.get('search')).toBe('PL-101');
    expect(request.request.params.get('assignee_id')).toBe('staff-2');
    expect(request.request.params.get('contact_method')).toBe('whatsapp');
    expect(request.request.params.get('priority')).toBe('urgent');
    request.flush({ success: true, data: { items: [], page: 2, size: 20, total: 60 } });

    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.filters.patchValue({ search: '  Jane  ', priority: 'high' }, { emitEvent: false });
    component.applyFilters();
    expect(navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: expect.objectContaining({ page: 1, search: 'Jane', priority: 'high' }),
      queryParamsHandling: 'merge',
    });

    component.goToPage(3);
    expect(navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { page: 3 },
      queryParamsHandling: 'merge',
    });
  });

  it('cancels obsolete list requests and ignores previous-workspace state', () => {
    const { fixture, component } = createComponent();
    const first = expectList();

    queryParams.next(convertToParamMap({ view: 'today' }));
    expect(first.cancelled).toBe(true);
    const second = expectList();

    selectedWorkspace.set({ id: 'workspace-2', name: 'Clinic Two', slug: 'two' });
    fixture.detectChanges();
    expect(second.cancelled).toBe(true);
    expect(component.items()).toEqual([]);
    flushList([task({ id: 'workspace-2-task' })]);
    expect(component.items().map((item) => item.id)).toEqual(['workspace-2-task']);
  });

  it('uses task timezone snapshots and clearly labels both fallback zones', () => {
    const { component } = createComponent();
    flushList();

    expect(component.displayTimezoneLabel(task())).toBe('Asia/Dhaka (scheduling snapshot)');
    expect(component.displayTimezoneLabel(task({ timezone: null }))).toBe(
      'Asia/Dhaka (current clinic display zone; original unavailable)',
    );
    timezone.set(null);
    expect(component.displayTimezoneLabel(task({ timezone: null }))).toBe(
      'UTC (display zone; original unavailable)',
    );
  });

  it('shows Record Outcome only by capability and renders completed history without remarks', () => {
    const { fixture } = createComponent();
    const completed = task({
      id: 'completed-task',
      status: 'completed',
      completed_at: '2026-11-28T04:00:00Z',
      outcome: {
        id: 'outcome-1',
        code: 'not_reached',
        label: 'Not reached / No answer',
        contact_method: 'phone_call',
        occurred_at: '2026-11-28T03:30:00Z',
        activity_id: 'activity-1',
        remarks: 'Private outcome remarks must stay out of the list',
        performed_by: { id: 'user-1', label: 'Current User' },
        recorded_at: '2026-11-28T04:00:00Z',
        next_action: 'none',
        next_task_id: null,
        booking_id: null,
        updated_service_interest_id: null,
        updated_lead_row_version: null,
      },
      capabilities: {
        ...task().capabilities,
        can_record_outcome: false,
        blocking_reasons: ['task_not_open'],
      },
    });
    flushList([task(), completed]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const actions = Array.from(root.querySelectorAll<HTMLButtonElement>('tbody button'), (button) =>
      button.textContent?.trim(),
    );
    expect(actions).toEqual(['Record Outcome']);
    expect(root.textContent).toContain('Not reached / No answer');
    expect(root.textContent).not.toContain('Private outcome remarks');
  });

  it('shows the backend timezone error and does not expose settings without permission', () => {
    timezone.set(null);
    queryParams.next(convertToParamMap({ view: 'today' }));
    const { fixture } = createComponent();
    expectList().flush(
      {
        detail: {
          code: 'clinic_timezone_not_configured',
          message: 'Clinic timezone is not configured for this workspace.',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Clinic timezone is not configured for this workspace.',
    );
    expect(fixture.nativeElement.querySelector('a[href="/settings/date-time"]')).toBeNull();
  });

  it('searches only eligible Leads on the server and keeps matches with shared contacts distinct', () => {
    vi.useFakeTimers();
    permissions.add(PERMISSIONS.leadsUpdate);
    const { component } = createComponent();
    flushList();
    flushAssignees();
    component.openCreate();
    component.requestLeadOptions('01700', 1, false);
    vi.advanceTimersByTime(251);

    const request = http.expectOne(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/follow-ups/eligible-leads` &&
        candidate.params.get('search') === '01700',
    );
    request.flush({
      success: true,
      data: {
        items: [eligibleLead('lead-1', 'Jane'), eligibleLead('lead-2', 'John')],
        page: 1,
        size: 20,
        total: 2,
      },
    });

    expect(component.leadOptions().map((lead) => lead.id)).toEqual(['lead-1', 'lead-2']);
    http.expectNone((candidate) => /\/leads(?:\?|$)/.test(candidate.urlWithParams));
  });

  it('hides creation and assignee loading for view-only users', () => {
    const viewOnly = createComponent();
    flushList();
    expect(
      viewOnly.fixture.nativeElement.querySelector('.follow-up-header .primary-button'),
    ).toBeNull();
    http.expectNone(`${API_CONFIG.baseUrl}/follow-ups/eligible-assignees`);
  });

  it('uses the sole eligible assignee without exposing team reassignment', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    const { fixture, component } = createComponent();
    flushList();
    flushAssignees([{ id: 'user-1', label: 'Current User' }]);
    component.openCreate();
    fixture.detectChanges();

    expect(component.createForm.get('assignedUserId')?.value).toBe('user-1');
    expect(fixture.nativeElement.querySelector('[formcontrolname="assignedUserId"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.readonly-value')?.textContent).toContain(
      'Current User',
    );
  });

  it('sends the exact payload once, creates no side effects, and refreshes after success', () => {
    vi.useFakeTimers();
    permissions.add(PERMISSIONS.leadsUpdate);
    const { component } = createComponent();
    flushList();
    flushAssignees();
    prepareCreate(component);

    component.submitCreate();
    component.submitCreate();
    const requests = http.match(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/follow-ups` && candidate.method === 'POST',
    );
    expect(requests).toHaveLength(1);
    const create = requests[0];
    expect(create.request.body).toEqual({
      lead_id: 'lead-1',
      due_at: '2026-11-29T09:00:00+06:00',
      assigned_user_id: 'user-1',
      contact_method: 'whatsapp',
      purpose: 'Confirm treatment plan',
      remarks: 'Bring the scan',
      priority: 'high',
    });
    expect(create.request.headers.get('Idempotency-Key')).toMatch(/^follow-up-.{8,}$/);
    expect(component.saving()).toBe(true);
    create.flush({
      success: true,
      message: 'Follow-up created.',
      data: {
        task: task(),
        idempotent_replay: false,
        pending_follow_up_count: 2,
        warnings: [],
      },
    });
    flushList([task()]);

    expect(component.createSuccess()?.data.task.id).toBe('follow-up-1');
    http.expectNone((candidate) =>
      /\/(?:leads|messages|bookings)(?:\?|$)/.test(candidate.urlWithParams),
    );
  });

  it('refreshes the current URL-backed list after atomic outcome completion', () => {
    const { component } = createComponent();
    flushList([task()]);

    component.outcomeSaved({
      success: true,
      message: 'Follow-up outcome recorded',
      data: { idempotent_replay: false },
    } as FollowUpOutcomeResponse);

    flushList([], 1, 0);
    expect(component.items()).toEqual([]);
  });

  it('retries an uncertain create with the identical frozen payload and key', () => {
    vi.useFakeTimers();
    permissions.add(PERMISSIONS.leadsUpdate);
    const { component } = createComponent();
    flushList();
    flushAssignees();
    prepareCreate(component);
    component.submitCreate();

    const first = http.expectOne(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/follow-ups` && candidate.method === 'POST',
    );
    const firstBody = first.request.body;
    const firstKey = first.request.headers.get('Idempotency-Key');
    first.error(new ProgressEvent('network error'));
    expect(component.uncertainSubmission()).toBe(true);

    component.retrySameSubmission();
    const retry = http.expectOne(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/follow-ups` && candidate.method === 'POST',
    );
    expect(retry.request.body).toEqual(firstBody);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(firstKey);
    retry.flush({
      success: true,
      message: 'Recovered',
      data: {
        task: task(),
        idempotent_replay: true,
        pending_follow_up_count: 2,
        warnings: [],
      },
    });
    flushList([task()]);

    expect(component.createSuccess()?.data.idempotent_replay).toBe(true);
  });

  it('preserves the draft when Lead eligibility changes before save', () => {
    vi.useFakeTimers();
    permissions.add(PERMISSIONS.leadsUpdate);
    const { component } = createComponent();
    flushList();
    flushAssignees();
    prepareCreate(component);
    component.submitCreate();

    http
      .expectOne(
        (candidate) =>
          candidate.url === `${API_CONFIG.baseUrl}/follow-ups` && candidate.method === 'POST',
      )
      .flush(
        { detail: { code: 'lead_converted', message: 'The Lead is now converted.' } },
        { status: 409, statusText: 'Conflict' },
      );

    expect(component.createError()).toContain('Choose another eligible Lead');
    expect(component.createForm.get('purpose')?.value).toBe('  Confirm   treatment plan  ');
    expect(component.createForm.get('remarks')?.value).toBe('Bring the scan');
  });

  it('discards a create result that returns after a workspace switch', () => {
    vi.useFakeTimers();
    permissions.add(PERMISSIONS.leadsUpdate);
    const { fixture, component } = createComponent();
    flushList();
    flushAssignees();
    prepareCreate(component);
    component.submitCreate();
    const create = http.expectOne(
      (candidate) =>
        candidate.url === `${API_CONFIG.baseUrl}/follow-ups` && candidate.method === 'POST',
    );

    selectedWorkspace.set({ id: 'workspace-2', name: 'Clinic Two', slug: 'two' });
    fixture.detectChanges();
    flushAssignees();
    flushList();
    expect(component.modalOpen()).toBe(false);

    create.flush({
      success: true,
      message: 'Created in old workspace',
      data: {
        task: task({ id: 'old-workspace-task' }),
        idempotent_replay: false,
        pending_follow_up_count: 1,
        warnings: [],
      },
    });
    expect(component.createSuccess()).toBeNull();
    expect(component.items()).toEqual([]);
  });
});
