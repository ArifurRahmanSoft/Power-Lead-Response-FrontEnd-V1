import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { PermissionKey, PERMISSIONS, SelectedWorkspace } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { Lead } from '../../models/lead.models';
import { LeadListComponent } from './lead-list.component';

interface ExposedLeadList {
  filters: FormGroup<{
    search: FormControl<string>;
    company: FormControl<string>;
    country: FormControl<string>;
    industry: FormControl<string>;
    serviceRequested: FormControl<string>;
    status: FormControl<string>;
    emailStatus: FormControl<string>;
    source: FormControl<string>;
    assignedUserId: FormControl<string>;
    operationalPosition: FormControl<string>;
    hasOverdueFollowUp: FormControl<boolean>;
  }>;
  serviceOptionSearch: FormControl<string>;
  serviceOptions(): Array<{ label: string; value: string }>;
  serviceOptionsLoading(): boolean;
  serviceOptionsError(): string;
  clearFilters(): void;
  retryServiceOptions(): void;
  items: WritableSignal<Lead[]>;
  total: WritableSignal<number>;
  selectedCount(): number;
  selectedOnPageCount(): number;
  allPageSelected(): boolean;
  pageSelectionIndeterminate(): boolean;
  selectionMode(): 'selected' | 'all_matching';
  selectionNotice(): string;
  notice(): string;
  convertedCustomerId(): string | null;
  canConvertLead(lead: Lead): boolean;
  conversionCandidate(): Lead | null;
  conversionError(): string;
  duplicateCustomerId(): string | null;
  openSetAsCustomer(lead: Lead): void;
  setAsCustomer(): void;
  emailStatusLabel(lead: Lead): string;
  emailStageLabel(lead: Lead): string;
  smsStatusLabel(lead: Lead): string;
  smsTypeLabel(lead: Lead): string;
  toggleLeadSelection(leadId: string, event: Event): void;
  togglePageSelection(event: Event): void;
  selectAllMatching(): void;
  sendSelected(): void;
  composeFilters(): Readonly<Record<string, string>>;
  operationalActionRoute(lead: Lead): readonly string[] | null;
  operationalActionQueryParams(lead: Lead): Record<string, string> | null;
  clearSelection(message?: string): void;
  refreshEmailStatus(): void;
  refreshSmsStatus(): void;
  sendSelectedSms(): void;
  composeSmsRecipients(): ReadonlyArray<{ id: string; name: string; phone: string | null }>;
  composeSmsRecipientCount(): number;
}

describe('LeadListComponent service filter', () => {
  let http: HttpTestingController;
  let router: Router;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let selectedWorkspace: WritableSignal<SelectedWorkspace | null>;
  let permissions: Set<PermissionKey>;

  beforeEach(() => {
    queryParams = new BehaviorSubject(convertToParamMap({ page: '3', company: 'Acme' }));
    selectedWorkspace = signal({ id: 'workspace-1', name: 'One', slug: 'one' });
    permissions = new Set();
    TestBed.configureTestingModule({
      imports: [LeadListComponent],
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
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
        { provide: SettingsService, useValue: {} },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function createComponent(): {
    fixture: ComponentFixture<LeadListComponent>;
    component: ExposedLeadList;
  } {
    const fixture = TestBed.createComponent(LeadListComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as unknown as ExposedLeadList,
    };
  }

  function flushInitialRequests(): void {
    http
      .expectOne(
        (request) =>
          request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
      )
      .flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: {
        items: [
          { label: 'SEO', value: 'seo' },
          { label: 'Website Design', value: 'website design' },
        ],
        page: 1,
        size: 100,
        total: 2,
      },
    });
  }

  it('always renders Lead list and Communication navigation above an empty result set', () => {
    const { fixture } = createComponent();
    flushInitialRequests();
    fixture.detectChanges();

    const navigation = fixture.nativeElement.querySelector('app-leads-section-nav nav');
    const links = navigation?.querySelectorAll('a');
    expect(navigation).not.toBeNull();
    expect(links).toHaveLength(2);
    expect(links?.[0].textContent?.trim()).toBe('Lead list');
    expect(links?.[0].getAttribute('aria-current')).toBe('page');
    expect(links?.[1].textContent?.trim()).toBe('Communication');
    expect(links?.[1].getAttribute('href')).toContain('/leads/communications');
    expect(fixture.nativeElement.textContent).toContain('No leads found');
  });

  it('shows only the supported lead-list filter controls', () => {
    const { fixture } = createComponent();
    flushInitialRequests();
    fixture.detectChanges();

    for (const control of [
      'search',
      'serviceRequested',
      'emailStatus',
      'source',
      'hasOverdueFollowUp',
    ]) {
      expect(fixture.nativeElement.querySelector(`[formcontrolname="${control}"]`)).toBeNull();
    }
    expect(fixture.nativeElement.querySelector('[formcontrolname="status"]')).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector('[formcontrolname="operationalPosition"]'),
    ).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector('[formcontrolname="assignedUserId"]'),
    ).not.toBeNull();
  });

  it('renders only the supported Lead list columns', () => {
    const { fixture, component } = createComponent();
    flushInitialRequests();
    component.items.set([
      {
        id: 'lead-1',
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane@example.com',
        company: 'Clinic',
        phone: '+8801712345678',
        country: 'Bangladesh',
        status: 'new',
        sms_summary: {
          provider_status: 'delivered',
          contact_type: 'first_follow_up',
          last_successful_at: '2026-11-30T08:00:00Z',
        },
      } as unknown as Lead,
    ]);
    component.total.set(1);
    fixture.detectChanges();

    const headers = Array.from(
      fixture.nativeElement.querySelectorAll('thead th'),
      (header) => (header as HTMLElement).textContent?.trim() || '',
    );
    expect(headers).toEqual([
      '',
      'Full name',
      'Mobile Number',
      'Email',
      'Status',
      'Current Position',
      'Assignee',
      'Email Status',
      'Last Email Type',
      'Actions',
    ]);
    expect(fixture.nativeElement.querySelectorAll('tbody tr:first-child td')).toHaveLength(10);
    expect(fixture.nativeElement.querySelector('th.actions-column')?.textContent?.trim()).toBe(
      'Actions',
    );
    expect(
      fixture.nativeElement.querySelector('td.actions-column .row-action-view'),
    ).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-label="Country"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-label="Company"]')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-label="Mobile Number"]')?.textContent,
    ).toContain('+8801712345678');
    expect(fixture.nativeElement.querySelector('[data-label="Next Action"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-label="Last Outcome"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.sms-status-badge')).toBeNull();
    expect(fixture.nativeElement.querySelector('tbody tr')?.textContent).not.toContain(
      'First Follow Up',
    );
  });

  it('renders backend operational position facts', () => {
    const { fixture, component } = createComponent();
    flushInitialRequests();
    component.items.set([
      {
        id: 'lead-1',
        tracking_id: 'PL-101',
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane@example.com',
        status: 'new',
        operational_summary: {
          position_code: 'booked',
          position_label: 'Booked',
          attention: {
            indicators: ['overdue_follow_up'],
            pending_follow_up_count: 1,
            overdue_follow_up_count: 1,
            unresolved_past_booking_count: 0,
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
          last_communication: {
            activity_id: 'activity-1',
            method: 'sms',
            outcome_code: 'connected',
            outcome_label: 'Replied',
            occurred_at: '2026-12-01T02:00:00Z',
            performer: { id: 'user-1', label: 'Nadia' },
          },
          capabilities: {
            can_create_follow_up: true,
            can_log_contact: true,
            can_view_patient: false,
          },
          calculated_at: '2026-12-01T04:00:00Z',
        },
      } as unknown as Lead,
    ]);
    component.total.set(1);
    fixture.detectChanges();

    const rowText = fixture.nativeElement.querySelector('tbody tr')?.textContent;
    expect(rowText).toContain('Booked');
    expect(rowText).toContain('1 overdue Follow-up');
    expect(rowText).not.toContain('Replied');
    expect(rowText).not.toContain('SMS Status');
    expect(rowText).not.toContain('Message Type');
    const optionValues = Array.from(
      fixture.nativeElement.querySelectorAll(
        'select[formcontrolname="operationalPosition"] option',
      ),
      (option) => (option as HTMLOptionElement).value,
    );
    expect(optionValues).not.toContain('patient');
    expect(optionValues).not.toContain('archived');
  });

  it('maps every action code only to its established authorized workflow', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    permissions.add(PERMISSIONS.customersView);
    const { component } = createComponent();
    flushInitialRequests();
    const actionLead = (code: string, type: string, id: string, canPerform = true) =>
      ({
        id: 'lead-1',
        tracking_id: 'PL-301',
        first_name: 'Action',
        last_name: 'Lead',
        email: 'action@example.com',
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
            code,
            label: 'Action',
            can_perform: canPerform,
            blocking_reasons: canPerform ? [] : ['lead_update_not_authorized'],
            target: type ? { type, id } : null,
            due_at: null,
            scheduled_at: null,
            timezone: null,
            assigned_staff: null,
          },
          last_communication: null,
          capabilities: {
            can_create_follow_up: true,
            can_log_contact: true,
            can_view_patient: true,
          },
          calculated_at: '2026-12-01T04:00:00Z',
        },
      }) as unknown as Lead;

    expect(
      component.operationalActionRoute(actionLead('view_patient', 'patient', 'patient-1')),
    ).toEqual(['/patients', 'patient-1']);
    for (const code of [
      'convert_attended_booking',
      'record_attendance',
      'view_scheduled_booking',
    ]) {
      const candidate = actionLead(code, 'booking', 'booking-1');
      expect(component.operationalActionRoute(candidate)).toEqual(['/bookings']);
      expect(component.operationalActionQueryParams(candidate)).toEqual({
        booking_id: 'booking-1',
      });
    }
    expect(
      component.operationalActionRoute(
        actionLead('record_follow_up_outcome', 'follow_up', 'follow-up-1'),
      ),
    ).toEqual(['/follow-ups']);
    for (const code of ['decide_next_action', 'create_first_follow_up_or_log_contact']) {
      expect(component.operationalActionRoute(actionLead(code, 'lead', 'lead-1'))).toEqual([
        '/leads',
        'lead-1',
      ]);
    }
    expect(component.operationalActionRoute(actionLead('none', '', ''))).toBeNull();
    expect(
      component.operationalActionRoute(actionLead('record_attendance', 'follow_up', 'wrong')),
    ).toBeNull();
    expect(
      component.operationalActionRoute(
        actionLead('record_attendance', 'booking', 'booking-1', false),
      ),
    ).toBeNull();
  });

  it('renders every backend position label without deriving it from lifecycle status', () => {
    const { fixture, component } = createComponent();
    flushInitialRequests();
    const positions = [
      ['patient', 'Patient'],
      ['archived', 'Archived'],
      ['closed', 'Closed'],
      ['attended_conversion_pending', 'Attended — conversion pending'],
      ['attendance_pending', 'Attendance not recorded'],
      ['booked', 'Booked'],
      ['follow_up_overdue', 'Follow-up overdue'],
      ['follow_up_scheduled', 'Follow-up scheduled'],
      ['needs_next_action', 'Needs next action'],
      ['new_contact_pending', 'New — contact pending'],
    ] as const;
    component.items.set(
      positions.map(
        ([code, positionLabel], index) =>
          ({
            id: 'lead-' + index,
            tracking_id: 'PL-' + index,
            first_name: 'Position',
            last_name: String(index),
            email: 'position-' + index + '@example.com',
            status: 'qualified',
            operational_summary: {
              position_code: code,
              position_label: positionLabel,
              attention: {
                indicators: [],
                pending_follow_up_count: 0,
                overdue_follow_up_count: 0,
                unresolved_past_booking_count: 0,
              },
              next_follow_up: null,
              next_booking: null,
              recommended_action: {
                code: 'none',
                label: 'No active action',
                can_perform: false,
                blocking_reasons: ['lead_closed'],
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
            },
          }) as unknown as Lead,
      ),
    );
    component.total.set(positions.length);
    fixture.detectChanges();

    const rendered = Array.from(
      fixture.nativeElement.querySelectorAll('.operational-position-cell .operational-position'),
      (element) => (element as HTMLElement).textContent?.trim(),
    );
    expect(rendered).toEqual(positions.map(([, positionLabel]) => positionLabel));
    expect(fixture.nativeElement.querySelectorAll('.status-qualified')).toHaveLength(
      positions.length,
    );
  });

  it('persists selection with combined filters, resets page, and removes All services', () => {
    const { component } = createComponent();
    flushInitialRequests();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.filters.patchValue(
      { search: 'Jane', country: 'Bangladesh', status: 'qualified' },
      { emitEvent: false },
    );

    component.filters.controls.serviceRequested.setValue('website design');
    expect(navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: expect.objectContaining({
        page: 1,
        search: 'Jane',
        company: 'Acme',
        country: 'Bangladesh',
        service_requested: 'website design',
        status: 'qualified',
      }),
      queryParamsHandling: 'merge',
    });

    component.filters.controls.serviceRequested.setValue('');
    expect(navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: expect.objectContaining({ page: 1, service_requested: null }),
      queryParamsHandling: 'merge',
    });
  });

  it('restores and serializes operational filters and preserves them for all-matching email', () => {
    permissions.add(PERMISSIONS.mailSend);
    const { component } = createComponent();
    flushInitialRequests();

    queryParams.next(
      convertToParamMap({
        page: '2',
        operational_position: 'booked',
        has_overdue_follow_up: 'true',
      }),
    );
    const filtered = http.expectOne(
      (request) =>
        request.url.endsWith('/leads') &&
        request.params.get('operational_position') === 'booked' &&
        request.params.get('has_overdue_follow_up') === 'true',
    );
    filtered.flush({ success: true, data: { items: [], page: 2, size: 20, total: 7 } });

    expect(component.filters.controls.operationalPosition.value).toBe('booked');
    expect(component.filters.controls.hasOverdueFollowUp.value).toBe(true);
    component.total.set(7);
    component.selectAllMatching();
    (component as unknown as { bulkComposer: { openComposer(): void } }).bulkComposer = {
      openComposer: vi.fn(),
    };
    component.sendSelected();
    expect(component.composeFilters()).toMatchObject({
      operational_position: 'booked',
      has_overdue_follow_up: 'true',
    });

    queryParams.next(convertToParamMap({ operational_position: 'patient' }));
    const excluded = http.expectOne((request) => request.url.endsWith('/leads'));
    expect(excluded.request.params.has('operational_position')).toBe(false);
    excluded.flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
    expect(component.filters.controls.operationalPosition.value).toBe('');
  });

  it('clears the service filter with Reset filters', () => {
    const { component } = createComponent();
    flushInitialRequests();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.filters.controls.serviceRequested.setValue('seo', { emitEvent: false });
    component.serviceOptionSearch.setValue('se', { emitEvent: false });

    component.clearFilters();

    expect(component.filters.controls.serviceRequested.value).toBe('');
    expect(component.serviceOptionSearch.value).toBe('');
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {},
    });
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
  });

  it('cancels stale lead-list requests when route filters change quickly', () => {
    createComponent();
    const first = http.expectOne(
      (request) =>
        request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
    );
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });

    queryParams.next(convertToParamMap({ page: '1', service_requested: 'seo' }));
    expect(first.cancelled).toBe(true);
    const latest = http.expectOne(
      (request) =>
        request.url === `${API_CONFIG.baseUrl}/leads` &&
        request.params.get('page') === '1' &&
        request.params.get('service_requested') === 'seo',
    );
    latest.flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
  });

  it('renders the backend-paginated lead order without sorting the loaded page', () => {
    const { fixture } = createComponent();
    const serverOrderedItems = [
      {
        id: 'newest-lead',
        first_name: 'Zara',
        last_name: 'Newest',
        email: 'zara@example.com',
        created_at: '2026-11-07T12:00:00Z',
      },
      {
        id: 'older-lead',
        first_name: 'Aaron',
        last_name: 'Older',
        email: 'aaron@example.com',
        created_at: '2026-11-06T12:00:00Z',
      },
    ] as Lead[];
    http
      .expectOne(
        (request) =>
          request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
      )
      .flush({
        success: true,
        data: { items: serverOrderedItems, page: 3, size: 20, total: 42 },
      });
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });

    fixture.detectChanges();

    const names = Array.from(
      fixture.nativeElement.querySelectorAll('tbody tr td:nth-child(2) strong'),
      (element) => (element as HTMLElement).textContent?.trim(),
    );
    expect(names).toEqual(['Zara Newest', 'Aaron Older']);
    expect(fixture.nativeElement.querySelector('thead [aria-sort]')).toBeNull();
  });

  it('shows empty/error states, retries, and clears workspace-specific state', () => {
    const { fixture, component } = createComponent();
    http
      .expectOne(
        (request) =>
          request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
      )
      .flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
    expect(component.serviceOptionsLoading()).toBe(true);
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`)
      .flush('failed', { status: 500, statusText: 'Server Error' });
    expect(component.serviceOptions()).toEqual([]);
    expect(component.serviceOptionsError()).toBe('failed');

    component.retryServiceOptions();
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
    expect(component.serviceOptions()).toEqual([]);
    expect(component.serviceOptionsError()).toBe('');

    component.filters.controls.serviceRequested.setValue('seo', { emitEvent: false });
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    selectedWorkspace.set({ id: 'workspace-2', name: 'Two', slug: 'two' });
    fixture.detectChanges();

    expect(component.filters.controls.serviceRequested.value).toBe('');
    expect(component.serviceOptions()).toEqual([]);
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { page: 1, service_requested: null },
      queryParamsHandling: 'merge',
    });
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: { items: [{ label: 'Consulting', value: 'consulting' }], page: 1, size: 100, total: 1 },
    });
  });

  it('selects arbitrary rows, supports page/all-matching scope, and clears visibly on filters', () => {
    const { component } = createComponent();
    flushInitialRequests();
    const leads = ['lead-1', 'lead-2', 'lead-3'].map((id, index) => ({
      id,
      first_name: `Lead ${index + 1}`,
      last_name: 'Person',
      email: `${id}@example.com`,
      email_summary: { state: 'not_contacted_by_email', stage: null, attempt_count: 0 },
    })) as Lead[];
    component.items.set(leads);
    component.total.set(12);

    component.toggleLeadSelection('lead-1', { target: { checked: true } } as unknown as Event);
    expect(component.selectedCount()).toBe(1);
    expect(component.pageSelectionIndeterminate()).toBe(true);

    component.togglePageSelection({ target: { checked: true } } as unknown as Event);
    expect(component.selectedCount()).toBe(3);
    expect(component.allPageSelected()).toBe(true);

    component.selectAllMatching();
    expect(component.selectionMode()).toBe('all_matching');
    expect(component.selectedCount()).toBe(12);
    expect(component.selectionNotice()).toContain('All 12 matching leads');

    component.toggleLeadSelection('lead-1', {
      target: { checked: false },
    } as unknown as Event);
    expect(component.selectedCount()).toBe(0);
    expect(component.selectionNotice()).toContain('deselected');
    component.togglePageSelection({ target: { checked: true } } as unknown as Event);
    component.selectAllMatching();

    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.filters.controls.status.setValue('qualified', { emitEvent: false });
    component.clearFilters();
    expect(component.selectedCount()).toBe(0);
    expect(component.selectionNotice()).toContain('filters changed');
    http.expectOne(`${API_CONFIG.baseUrl}/leads/service-requested-options?page=1&size=100`).flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
  });

  it('refreshes lead email summaries after a batch status change', () => {
    const { component } = createComponent();
    flushInitialRequests();

    component.refreshEmailStatus();
    const refresh = http.expectOne(
      (request) =>
        request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
    );
    refresh.flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
  });

  it('refreshes lead SMS summaries after send or status refresh', () => {
    const { component } = createComponent();
    flushInitialRequests();

    component.refreshSmsStatus();
    const refresh = http.expectOne(
      (request) =>
        request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
    );
    refresh.flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
  });

  it('sends SMS only to explicitly selected rows retained across pages', () => {
    permissions.add(PERMISSIONS.mailSend);
    const { component } = createComponent();
    flushInitialRequests();
    const leadOne = {
      id: 'lead-1',
      first_name: 'First',
      last_name: 'Lead',
      phone: '+14155552671',
      email: 'first@example.com',
    } as Lead;
    const leadTwo = {
      id: 'lead-2',
      first_name: 'Second',
      last_name: 'Lead',
      phone: '+14155552672',
      email: 'second@example.com',
    } as Lead;

    component.items.set([leadOne]);
    component.toggleLeadSelection('lead-1', { target: { checked: true } } as unknown as Event);
    component.items.set([leadTwo]);
    component.toggleLeadSelection('lead-2', { target: { checked: true } } as unknown as Event);
    (component as unknown as { smsComposer: { openComposer(): void } }).smsComposer = {
      openComposer: vi.fn(),
    };
    component.sendSelectedSms();

    expect(component.composeSmsRecipientCount()).toBe(2);
    expect(component.composeSmsRecipients().map((recipient) => recipient.id)).toEqual([
      'lead-1',
      'lead-2',
    ]);
  });

  it('does not prepare an SMS request above the backend batch limit', () => {
    permissions.add(PERMISSIONS.mailSend);
    const { component } = createComponent();
    flushInitialRequests();
    component.items.set(
      Array.from({ length: 11 }, (_, index) => ({
        id: `lead-${index}`,
        first_name: 'Lead',
        last_name: `${index}`,
        phone: `+141555526${String(index).padStart(2, '0')}`,
        email: `lead-${index}@example.com`,
      })) as Lead[],
    );
    component.total.set(11);
    component.togglePageSelection({ target: { checked: true } } as unknown as Event);
    (component as unknown as { smsComposer: { openComposer(): void } }).smsComposer = {
      openComposer: vi.fn(),
    };

    component.sendSelectedSms();

    expect(component.composeSmsRecipientCount()).toBe(0);
    expect(component.selectionNotice()).toContain('up to 10 recipients');
  });

  it('keeps mail type separate from the backend send status', () => {
    const { component } = createComponent();
    flushInitialRequests();
    const leadWithUnknownOutcome = {
      id: 'lead-1',
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
      email_summary: {
        state: 'unknown',
        stage: 'follow_up',
        attempt_count: 1,
      },
    } as Lead;

    expect(component.emailStatusLabel(leadWithUnknownOutcome)).toBe('Unknown — uncertain outcome');
    expect(component.emailStageLabel(leadWithUnknownOutcome)).toBe('Follow Up');
  });

  it('handles missing SMS history and keeps provider status separate from message type', () => {
    const { component } = createComponent();
    flushInitialRequests();
    const lead = {
      id: 'lead-1',
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
    } as Lead;

    expect(component.smsStatusLabel(lead)).toBe('No SMS history');
    expect(component.smsTypeLabel(lead)).toBe('—');

    lead.sms_summary = {
      provider_status: 'accepted',
      contact_type: 'second_follow_up',
      last_successful_at: '2026-10-18T00:00:00Z',
    };
    expect(component.smsStatusLabel(lead)).toBe('Accepted — not delivered');
    expect(component.smsTypeLabel(lead)).toBe('Second Follow Up');
  });

  it('sets NEW and CONTACTED leads as customers with the minimal payload and refreshes totals', () => {
    permissions.add(PERMISSIONS.customersView);
    const { fixture, component } = createComponent();
    flushInitialRequests();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const newLead = {
      id: 'lead-new',
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
      status: 'new',
      row_version: 7,
      can_convert_to_customer: true,
    } as Lead;
    const contacted = {
      ...newLead,
      id: 'lead-contacted',
      status: 'contacted',
    } as Lead;
    const disqualified = {
      ...newLead,
      id: 'lead-disqualified',
      status: 'disqualified',
      can_convert_to_customer: false,
    } as Lead;
    component.items.set([newLead, contacted, disqualified]);
    component.total.set(3);
    fixture.detectChanges();

    expect(component.canConvertLead(newLead)).toBe(true);
    expect(component.canConvertLead(contacted)).toBe(true);
    expect(component.canConvertLead(disqualified)).toBe(false);
    const rowActionText = [...fixture.nativeElement.querySelectorAll('.row-actions')]
      .map((actions: HTMLElement) => actions.textContent)
      .join(' ');
    expect(rowActionText).not.toContain('Set as Patients');
    expect(rowActionText).not.toContain('Send Email');
    expect(rowActionText).not.toContain('Send Message');

    component.toggleLeadSelection(newLead.id, {
      target: { checked: true },
    } as unknown as Event);
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    const setCustomerButtons = buttons.filter((button) =>
      button.textContent?.includes('Set as Patients'),
    );
    expect(setCustomerButtons).toHaveLength(1);
    expect(setCustomerButtons[0].disabled).toBe(false);

    component.toggleLeadSelection(contacted.id, {
      target: { checked: true },
    } as unknown as Event);
    fixture.detectChanges();
    expect(setCustomerButtons[0].isConnected).toBe(true);
    expect(setCustomerButtons[0].disabled).toBe(true);
    expect(setCustomerButtons[0].title).toContain('Select exactly one eligible lead');

    component.toggleLeadSelection(contacted.id, {
      target: { checked: false },
    } as unknown as Event);
    fixture.detectChanges();
    expect(setCustomerButtons[0].disabled).toBe(false);

    setCustomerButtons[0].click();
    fixture.detectChanges();
    expect(component.conversionCandidate()?.id).toBe(newLead.id);
    expect(fixture.nativeElement.textContent).toContain('Set Jane Doe as a customer?');
    expect(fixture.nativeElement.textContent).toContain(
      'This record will move from Leads to Customers. Its history will be preserved.',
    );

    component.setAsCustomer();
    component.setAsCustomer();

    const conversion = http.expectOne(`${API_CONFIG.baseUrl}/leads/${newLead.id}/convert`);
    expect(conversion.request.method).toBe('POST');
    expect(conversion.request.body).toEqual({ row_version: 7 });
    conversion.flush({
      success: true,
      message: 'Lead converted to customer',
      data: {
        customer: { id: 'customer-1' },
        conversion: { id: 'conversion-1' },
        idempotent_replay: false,
      },
    });
    http
      .expectOne(
        (request) =>
          request.url === `${API_CONFIG.baseUrl}/leads` && request.params.get('page') === '3',
      )
      .flush({ success: true, data: { items: [], page: 3, size: 20, total: 40 } });

    expect(component.conversionCandidate()).toBeNull();
    expect(component.convertedCustomerId()).toBe('customer-1');
    expect(component.notice()).toContain('Lead List has been refreshed');
    expect(component.selectedCount()).toBe(0);
    expect(component.total()).toBe(40);
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { page: 2 },
      queryParamsHandling: 'merge',
    });
  });

  it('requires an explicit second confirmation to resolve a duplicate customer', () => {
    const { fixture, component } = createComponent();
    flushInitialRequests();
    const candidate = {
      id: 'lead-contacted',
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
      status: 'contacted',
      row_version: 4,
      can_convert_to_customer: true,
    } as Lead;
    component.openSetAsCustomer(candidate);
    component.setAsCustomer();
    http.expectOne(`${API_CONFIG.baseUrl}/leads/${candidate.id}/convert`).flush(
      {
        detail: {
          message: 'A customer with this email already exists; retry with link_existing',
          existing_customer_id: 'customer-existing',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(component.duplicateCustomerId()).toBe('customer-existing');
    http.expectNone(`${API_CONFIG.baseUrl}/leads/${candidate.id}/convert`);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Link Existing Customer');

    component.setAsCustomer();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/leads/${candidate.id}/convert`);
    expect(retry.request.body).toEqual({
      row_version: 4,
      duplicate_resolution: 'link_existing',
      existing_customer_id: 'customer-existing',
    });
    retry.flush({
      success: true,
      message: 'Lead converted to customer',
      data: {
        customer: { id: 'customer-existing' },
        conversion: { id: 'conversion-1' },
        idempotent_replay: false,
      },
    });
    http
      .expectOne((request) => request.url === `${API_CONFIG.baseUrl}/leads`)
      .flush({ success: true, data: { items: [], page: 3, size: 20, total: 0 } });
  });

  it('shows a returned conversion result only when customer viewing is authorized', () => {
    permissions.add(PERMISSIONS.customersView);
    vi.spyOn(router, 'getCurrentNavigation').mockReturnValue({
      extras: {
        state: {
          leadConversion: {
            message: 'Lead converted. The lead list and selection were refreshed.',
            customerId: 'customer-1',
          },
        },
      },
    } as unknown as ReturnType<Router['getCurrentNavigation']>);

    const { fixture, component } = createComponent();
    flushInitialRequests();
    fixture.detectChanges();

    expect(component.notice()).toContain('selection were refreshed');
    expect(component.convertedCustomerId()).toBe('customer-1');
    const customerLink = fixture.nativeElement.querySelector(
      'a[href="/patients/customer-1"]',
    ) as HTMLAnchorElement | null;
    expect(customerLink?.textContent).toContain('View Patient');
  });
});
