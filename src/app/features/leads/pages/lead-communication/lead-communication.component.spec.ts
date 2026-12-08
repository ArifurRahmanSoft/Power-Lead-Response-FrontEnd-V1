import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { PermissionKey, PERMISSIONS, SelectedWorkspace } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import {
  CommunicationHistoryItem,
  LeadCommunicationSummary,
} from '../../models/lead-communication.models';
import { LeadCommunicationComponent } from './lead-communication.component';

interface ExposedCommunicationComponent {
  filters: FormGroup;
  items(): LeadCommunicationSummary[];
  error(): string;
  errorCode(): string | null;
  historyItems(): CommunicationHistoryItem[];
  methodLabel(value: string | null): string;
  outcomeLabel(value: string | null): string;
  openHistory(lead: LeadCommunicationSummary): void;
  goToHistoryPage(page: number): void;
  clearDateFilters(): void;
  leadListUrl(): { toString(): string };
}

function summary(overrides: Partial<LeadCommunicationSummary> = {}): LeadCommunicationSummary {
  return {
    lead_id: 'lead-1',
    tracking_id: 'PL-101',
    name: 'Jane Doe',
    phone: '01700000000',
    whatsapp_number: '01800000000',
    email: 'jane@example.com',
    assigned_owner: { id: 'user-1', label: 'Owner One', kind: 'user' },
    lifecycle_status: 'qualified',
    service_interest_label: 'Consultation',
    total_attempts: 7,
    connected_count: 2,
    first_communication_at: '2026-11-01T03:00:00Z',
    latest_communication_at: '2026-11-30T04:00:00Z',
    latest_method: 'phone',
    latest_outcome: 'not_reached',
    next_pending_follow_up: {
      id: 'follow-up-1',
      due_at: '2026-12-02T03:00:00Z',
      status: 'pending',
      contact_method: 'phone_call',
      assigned_user: { id: 'user-1', label: 'Owner One', kind: 'user' },
    },
    next_active_booking: {
      id: 'booking-1',
      scheduled_at: '2026-12-03T04:00:00Z',
      status: 'confirmed',
      responsible_user: { id: 'user-2', label: 'Clinician Two', kind: 'user' },
    },
    capabilities: { can_view_lead: true, can_view_history: true },
    ...overrides,
  };
}

describe('LeadCommunicationComponent', () => {
  let http: HttpTestingController;
  let router: Router;
  let fixture: ComponentFixture<LeadCommunicationComponent>;
  let component: ExposedCommunicationComponent;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let selectedWorkspace: WritableSignal<SelectedWorkspace | null>;
  let permissions: Set<PermissionKey>;

  const filterOptions = {
    success: true,
    data: {
      methods: [
        { value: 'email', label: 'Email' },
        { value: 'phone', label: 'Phone' },
        { value: 'sms', label: 'SMS' },
        { value: 'whatsapp', label: 'WhatsApp' },
        { value: 'other', label: 'Other' },
      ],
      outcomes: [
        { value: 'connected', label: 'Connected' },
        { value: 'not_reached', label: 'Not reached / No answer' },
        { value: 'busy', label: 'Busy' },
        { value: 'callback_requested', label: 'Callback requested' },
        { value: 'invalid_contact', label: 'Invalid contact' },
        { value: 'not_interested', label: 'Not interested' },
        { value: 'other', label: 'Other / legacy text' },
        { value: 'unspecified', label: 'Outcome not recorded' },
      ],
    },
  };

  beforeEach(() => {
    queryParams = new BehaviorSubject(convertToParamMap({}));
    selectedWorkspace = signal({ id: 'workspace-1', name: 'Clinic One', slug: 'one' });
    permissions = new Set([PERMISSIONS.leadsView]);
    TestBed.configureTestingModule({
      imports: [LeadCommunicationComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: queryParams.asObservable(),
            snapshot: {
              queryParamMap: {
                get: (name: string) => queryParams.value.get(name),
              },
            },
          },
        },
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace,
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
        {
          provide: WorkspaceTimezoneService,
          useValue: { timezone: () => 'Asia/Dhaka' },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function create(): void {
    fixture = TestBed.createComponent(LeadCommunicationComponent);
    component = fixture.componentInstance as unknown as ExposedCommunicationComponent;
    fixture.detectChanges();
  }

  function expectOptions() {
    return http.expectOne(`${API_CONFIG.baseUrl}/leads/communications/filter-options`);
  }

  function expectList() {
    return http.expectOne(
      (request) => request.url === `${API_CONFIG.baseUrl}/leads/communications`,
    );
  }

  function flushInitial(items: LeadCommunicationSummary[] = []): void {
    expectOptions().flush(filterOptions);
    expectList().flush({
      success: true,
      data: { items, page: 1, size: 20, total: items.length },
    });
    fixture.detectChanges();
  }

  it('always renders both navigation tabs with Communication active when the list is empty', () => {
    create();
    flushInitial();

    const navigation = fixture.nativeElement.querySelector('app-leads-section-nav nav');
    const links = navigation?.querySelectorAll('a');
    expect(navigation).not.toBeNull();
    expect(links).toHaveLength(2);
    expect(links?.[0].textContent?.trim()).toBe('Lead list');
    expect(links?.[0].getAttribute('href')).toBe('/leads');
    expect(links?.[1].textContent?.trim()).toBe('Communication');
    expect(links?.[1].getAttribute('aria-current')).toBe('page');
    expect(fixture.nativeElement.textContent).toContain('No matching communication records');
  });

  it('restores the filtered Lead-list link after direct load or refresh', () => {
    queryParams.next(
      convertToParamMap({
        returnUrl: '/leads?search=Jane&status=qualified&page=3',
      }),
    );
    create();
    flushInitial();

    expect(component.leadListUrl().toString()).toBe('/leads?search=Jane&status=qualified&page=3');
    const leadListLink = fixture.nativeElement.querySelector('app-leads-section-nav a:first-child');
    expect(leadListLink.getAttribute('href')).toBe('/leads?search=Jane&status=qualified&page=3');
  });

  it('restores URL filters, maps phone/SMS labels, and renders lifetime totals with both next actions', () => {
    queryParams.next(
      convertToParamMap({
        search: 'Jane',
        method: 'phone',
        outcome: 'not_reached',
        date_from: '2026-11-01',
        date_to: '2026-11-30',
        page: '1',
      }),
    );
    create();
    expectOptions().flush(filterOptions);
    const request = expectList();
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('search')).toBe('Jane');
    expect(request.request.params.get('method')).toBe('phone');
    expect(request.request.params.get('date_from')).toBe('2026-11-01');
    expect(request.request.params.has('occurred_from')).toBe(false);
    request.flush({
      success: true,
      data: { items: [summary()], page: 1, size: 20, total: 1 },
    });
    fixture.detectChanges();

    expect(component.methodLabel('phone')).toBe('Phone call');
    expect(component.methodLabel('sms')).toBe('SMS');
    expect(component.outcomeLabel('unspecified')).toBe('Not recorded');
    const text = fixture.nativeElement.textContent;
    expect(text).toContain(
      'Filters find Leads with matching communication. Counts and latest activity show their full recorded communication history.',
    );
    expect(text).toContain('7 attempts');
    expect(text).toContain('2 connected');
    expect(text).toContain('Owner One');
    expect(text).toContain('Clinician Two');
  });

  it('paginates lifetime history without list filters and renders occurrence/recording separately', () => {
    create();
    const lead = summary();
    flushInitial([lead]);
    component.openHistory(lead);

    const history = http.expectOne(
      (request) => request.url === `${API_CONFIG.baseUrl}/leads/lead-1/communications`,
    );
    expect(history.request.method).toBe('GET');
    expect(history.request.params.keys().sort()).toEqual(['page', 'size']);
    history.flush({
      success: true,
      data: {
        lead_id: 'lead-1',
        page: 1,
        size: 20,
        total: 21,
        items: [
          {
            id: 'activity-1',
            source_type: 'manual_activity',
            source_reference: null,
            occurred_at: '2026-11-01T03:00:00Z',
            recorded_at: '2026-11-02T04:00:00Z',
            performer: null,
            method: 'sms',
            direction: 'outbound',
            outcome: null,
            outcome_code: 'unspecified',
            remarks: '<b>Plain text only</b>',
            linked_follow_up: null,
            resulting_next_follow_up: null,
            resulting_booking: null,
          },
        ],
      },
    });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Occurred');
    expect(text).toContain('Recorded');
    expect(text).toContain('Unknown performer');
    expect(text).toContain('Not recorded');
    expect(text).toContain('<b>Plain text only</b>');
    expect(fixture.nativeElement.querySelector('.history-remarks b')).toBeNull();

    component.goToHistoryPage(2);
    const second = http.expectOne(
      (request) =>
        request.url === `${API_CONFIG.baseUrl}/leads/lead-1/communications` &&
        request.params.get('page') === '2',
    );
    second.flush({
      success: true,
      data: { lead_id: 'lead-1', items: [], page: 2, size: 20, total: 21 },
    });
  });

  it('uses capabilities for Lead/history actions and never derives access from IDs', () => {
    create();
    flushInitial([
      summary({
        capabilities: { can_view_lead: false, can_view_history: false },
      }),
    ]);
    expect(fixture.nativeElement.querySelector('.communication-lead-link')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('View History');
    http.expectNone(`${API_CONFIG.baseUrl}/leads/lead-1/communications`);
  });

  it('loads the existing eligible-owner selector only with leads.assign team scope', () => {
    permissions.add(PERMISSIONS.leadsAssign);
    queryParams.next(convertToParamMap({ assigned_user_id: 'user-2' }));
    create();
    expectOptions().flush(filterOptions);
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/eligible-assignees`)
      .flush({ success: true, data: [{ id: 'user-2', label: 'Owner Two' }] });
    const request = expectList();
    expect(request.request.params.get('assigned_user_id')).toBe('user-2');
    request.flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Owner Two');
  });

  it('explains the timezone filter error and clears only date filters for recovery', () => {
    queryParams.next(convertToParamMap({ date_from: '2026-11-01', method: 'email' }));
    create();
    expectOptions().flush(filterOptions);
    expectList().flush(
      {
        detail: {
          code: 'clinic_timezone_not_configured',
          message: 'Configure the workspace clinic timezone',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(component.errorCode()).toBe('clinic_timezone_not_configured');
    expect(fixture.nativeElement.textContent).toContain(
      'Date filtering requires clinic timezone configuration.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('No matching communication records');

    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.clearDateFilters();
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { page: 1, date_from: null, date_to: null },
      queryParamsHandling: 'merge',
    });
  });

  it('cancels obsolete list requests and isolates workspace responses', () => {
    create();
    const firstOptions = expectOptions();
    const firstList = expectList();

    queryParams.next(convertToParamMap({ search: 'new query' }));
    expect(firstList.cancelled).toBe(true);
    const secondList = expectList();

    selectedWorkspace.set({ id: 'workspace-2', name: 'Clinic Two', slug: 'two' });
    fixture.detectChanges();
    expect(secondList.cancelled).toBe(true);
    expect(firstOptions.cancelled).toBe(true);
    expect(component.items()).toEqual([]);

    queryParams.next(convertToParamMap({}));
    expectOptions().flush(filterOptions);
    const workspaceTwoList = expectList();
    expect(workspaceTwoList.request.method).toBe('GET');
    workspaceTwoList.flush({
      success: true,
      data: { items: [summary({ lead_id: 'workspace-2-lead' })], page: 1, size: 20, total: 1 },
    });
    expect(component.items().map((item) => item.lead_id)).toEqual(['workspace-2-lead']);
  });
});
