import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { PERMISSIONS, PermissionKey, SelectedWorkspace } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { AllLeadItem, AllLeadsPage } from '../../models/lead.models';
import { AllLeadsComponent } from './all-leads.component';

interface ExposedAllLeads {
  items(): AllLeadItem[];
  filters: FormGroup;
  goToPage(page: number): void;
}

function lead(id: string, overrides: Partial<AllLeadItem> = {}): AllLeadItem {
  return {
    id,
    tracking_id: `PL-${id}`,
    name: 'Jane Doe',
    first_name: 'Jane',
    last_name: 'Doe',
    phone: '+8801712345678',
    whatsapp_number: '+8801812345678',
    email: 'jane@example.com',
    service_interest: { id: 12, label: 'Consultation' },
    lifecycle_status: 'converted',
    operational_summary: { position_code: 'patient', position_label: 'Patient' },
    assigned_user: { id: 'user-1', label: 'Nadia' },
    is_converted: true,
    patient_reference: { id: 'patient-1' },
    can_view_lead: true,
    can_view_patient: true,
    ...overrides,
  };
}

function page(items: AllLeadItem[], overrides: Partial<AllLeadsPage> = {}): AllLeadsPage {
  return {
    items,
    page: 1,
    size: 20,
    total: items.length,
    scope: 'team',
    scope_description: 'Authorized workspace team Leads',
    applied_filters: {},
    calculated_at: '2026-12-03T03:00:00Z',
    ...overrides,
  };
}

describe('AllLeadsComponent', () => {
  let fixture: ComponentFixture<AllLeadsComponent>;
  let component: ExposedAllLeads;
  let http: HttpTestingController;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let workspace: WritableSignal<SelectedWorkspace | null>;
  let permissions: Set<PermissionKey>;
  let router: Router;

  beforeEach(() => {
    query = new BehaviorSubject(convertToParamMap({}));
    workspace = signal<SelectedWorkspace | null>({
      id: 'workspace-1',
      name: 'Clinic',
      slug: 'clinic',
    });
    permissions = new Set([
      PERMISSIONS.leadsView,
      PERMISSIONS.leadsAssign,
      PERMISSIONS.customersView,
    ]);
    TestBed.configureTestingModule({
      imports: [AllLeadsComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: query.asObservable(),
            snapshot: { queryParamMap: query.value },
          },
        },
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace: workspace.asReadonly(),
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    fixture?.destroy();
    http.verify();
    vi.useRealTimers();
  });

  function create(): void {
    fixture = TestBed.createComponent(AllLeadsComponent);
    component = fixture.componentInstance as unknown as ExposedAllLeads;
    fixture.detectChanges();
  }

  function flushSelectors(): void {
    http.expectOne(`${API_CONFIG.baseUrl}/leads/dropdown-options`).flush({
      success: true,
      data: { service_interest: [{ id: 12, label: 'Consultation' }] },
    });
    if (permissions.has(PERMISSIONS.leadsAssign)) {
      http.expectOne(`${API_CONFIG.baseUrl}/leads/eligible-assignees`).flush({
        success: true,
        data: [{ id: 'user-1', label: 'Nadia' }],
      });
    }
  }

  it('maps the exact All Leads response into only the required read-only columns', () => {
    vi.spyOn(router, 'url', 'get').mockReturnValue('/leads/all?search=Jane&page=2');
    create();
    const request = http.expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`);
    expect(request.request.method).toBe('GET');
    request.flush({ success: true, data: page([lead('1')]) });
    flushSelectors();
    fixture.detectChanges();

    const headers = Array.from(fixture.nativeElement.querySelectorAll('thead th'), (header) =>
      (header as HTMLElement).textContent?.trim(),
    );
    expect(headers).toEqual([
      'Name',
      'Mobile',
      'Email',
      'Service',
      'Status',
      'Current Position',
      'Assigned To',
      'Actions',
    ]);
    const row = fixture.nativeElement.querySelector('tbody tr') as HTMLElement;
    expect(row.textContent).toContain('Jane Doe');
    expect(row.textContent).toContain('PL-1');
    expect(row.textContent).toContain('+8801712345678');
    expect(row.textContent).not.toContain('+8801812345678');
    expect(row.textContent).toContain('Consultation');
    expect(row.textContent).toContain('Converted');
    expect(row.textContent).toContain('Patient');
    expect(row.textContent).toContain('Nadia');
    expect(row.querySelector('input[type="checkbox"]')).toBeNull();
    expect(row.textContent).not.toContain('Edit');
    expect(row.textContent).not.toContain('Delete');
    expect(row.textContent).not.toContain('Message');
    const links = row.querySelectorAll('a');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toContain('/leads/1?returnUrl=');
    expect(decodeURIComponent(links[0].getAttribute('href') || '')).toContain(
      'returnUrl=/leads/all?search=Jane&page=2',
    );
    expect(links[1].getAttribute('href')).toContain('/patients/patient-1?returnUrl=');
    expect(fixture.nativeElement.textContent).toContain('Team Leads');
  });

  it('restores every server filter and pagination value from the URL', () => {
    query.next(
      convertToParamMap({
        page: '3',
        size: '50',
        search: 'Jane',
        service_id: '12',
        status: 'converted',
        operational_position: 'patient',
        assigned_user_id: 'user-1',
        conversion: 'converted',
        scope: 'team',
      }),
    );
    create();
    const request = http.expectOne(
      `${API_CONFIG.baseUrl}/leads/all?page=3&size=50&search=Jane&service_id=12&status=converted&operational_position=patient&assigned_user_id=user-1&conversion=converted&scope=team`,
    );
    request.flush({ success: true, data: page([], { page: 3, size: 50, total: 150 }) });
    flushSelectors();

    expect(component.filters.getRawValue()).toMatchObject({
      search: 'Jane',
      conversion: 'converted',
      serviceId: '12',
      status: 'converted',
      operationalPosition: 'patient',
      assignedUserId: 'user-1',
      scope: 'team',
    });
  });

  it('debounces search, resets page, and serializes changed filters into the URL', () => {
    vi.useFakeTimers();
    create();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`)
      .flush({ success: true, data: page([]) });
    flushSelectors();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    component.filters.get('search')!.setValue(' Jane ');
    vi.advanceTimersByTime(349);
    expect(navigate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: expect.objectContaining({ page: 1, search: 'Jane' }),
      queryParamsHandling: 'merge',
    });
  });

  it('keeps converted Leads and separate source rows linked to the same Patient', () => {
    create();
    http.expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`).flush({
      success: true,
      data: page([
        lead('1'),
        lead('2', { name: 'Jane Referral', patient_reference: { id: 'patient-1' } }),
      ]),
    });
    flushSelectors();
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Converted');
    expect(rows[1].textContent).toContain('Jane Referral');
    expect(fixture.nativeElement.querySelectorAll('a[href^="/patients/patient-1"]')).toHaveLength(
      2,
    );
  });

  it('never creates a Patient link without both authorization and a reference', () => {
    create();
    http.expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`).flush({
      success: true,
      data: page([
        lead('1', { patient_reference: null }),
        lead('2', { can_view_patient: false }),
        lead('3', { can_view_lead: false, can_view_patient: false }),
      ]),
    });
    flushSelectors();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('a[href^="/patients/"]')).toBeNull();
    const lastRow = fixture.nativeElement.querySelector('tbody tr:last-child') as HTMLElement;
    expect(lastRow.querySelector('a')).toBeNull();
    expect(lastRow.querySelector('[aria-label="No available actions"]')).not.toBeNull();
  });

  it('shows the authoritative own scope and omits team-only selector requests', () => {
    permissions.delete(PERMISSIONS.leadsAssign);
    create();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`)
      .flush({ success: true, data: page([], { scope: 'own', scope_description: 'My records' }) });
    flushSelectors();
    fixture.detectChanges();

    http.expectNone(`${API_CONFIG.baseUrl}/leads/eligible-assignees`);
    expect(fixture.nativeElement.textContent).toContain('My Leads');
    expect(fixture.nativeElement.querySelector('[formcontrolname="scope"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[formcontrolname="assignedUserId"]')).toBeNull();
  });

  it('reports an unauthorized team scope without broadening it', () => {
    query.next(convertToParamMap({ scope: 'team' }));
    create();
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all&scope=team`)
      .flush(
        { detail: { code: 'all_leads_scope_not_authorized', message: 'Not authorized' } },
        { status: 403, statusText: 'Forbidden' },
      );
    flushSelectors();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Scope unavailable');
    expect(fixture.nativeElement.textContent).toContain('not authorized');
    http.expectNone((request) => request.url === `${API_CONFIG.baseUrl}/leads/all`);
  });

  it('clears data, cancels stale requests, and reloads selectors on workspace change', () => {
    create();
    const first = http.expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`);
    flushSelectors();

    workspace.set({ id: 'workspace-2', name: 'Second', slug: 'second' });
    fixture.detectChanges();

    expect(first.cancelled).toBe(true);
    expect(component.items()).toEqual([]);
    http
      .expectOne(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`)
      .flush({ success: true, data: page([lead('2')]) });
    flushSelectors();
    fixture.detectChanges();
    expect(component.items().map((item) => item.id)).toEqual(['2']);

    workspace.set(null);
    fixture.detectChanges();
    expect(component.items()).toEqual([]);
    http.expectNone(`${API_CONFIG.baseUrl}/leads/all?page=1&size=20&conversion=all`);
  });
});
