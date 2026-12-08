import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthUser, PERMISSIONS, PermissionKey } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { CustomerDetail, PatientDetail } from '../../models/customer.models';
import { OutboundMessage } from '../../../mail/models/outbound-message.models';
import { CustomerDetailComponent } from './customer-detail.component';

interface ExposedCustomerDetail {
  customer: WritableSignal<CustomerDetail | null>;
  patient: WritableSignal<PatientDetail | null>;
  emailEligibilityIssues(): readonly string[];
  sourceLabel(): string;
  statusLabel(status: string): string;
  failureReason(message: OutboundMessage): string;
}

const customerId = 'be2bd7db-b307-49de-8f9d-433be8ac9768';
const currentUser: AuthUser = {
  id: 'user-1',
  login_id: 'owner',
  name: 'Workspace Owner',
  email: 'owner@example.com',
};
const customer: CustomerDetail = {
  id: customerId,
  first_name: 'Empty',
  last_name: 'History',
  email: 'empty@example.com',
  phone: null,
  company: 'Example Co',
  communication_purpose: 'customer_relationship',
  communication_consent_status: 'unknown',
  channel_restrictions: [],
  suppressed_at: null,
  suppression_reason: null,
  created_at: '2026-10-15T04:00:00Z',
  row_version: 1,
  conversions: [],
};
const patient: PatientDetail = {
  id: customerId,
  display_identifier: customerId,
  first_name: 'Empty',
  last_name: 'History',
  name: 'Empty History',
  email: 'empty@example.com',
  phone: null,
  whatsapp_number: null,
  created_at: '2026-10-15T04:00:00Z',
  row_version: 1,
  origin: {
    type: 'unknown',
    source_lead_count: 0,
    attendance_based_conversion_count: 0,
    latest_converted_at: null,
  },
  provenance: [],
};

describe('CustomerDetailComponent email activity', () => {
  let fixture: ComponentFixture<CustomerDetailComponent>;
  let component: ExposedCustomerDetail;
  let http: HttpTestingController;
  let permissions: WritableSignal<ReadonlySet<PermissionKey>>;

  beforeEach(() => {
    permissions = signal(
      new Set([PERMISSIONS.customersView, PERMISSIONS.mailView]) as ReadonlySet<PermissionKey>,
    );
    TestBed.configureTestingModule({
      imports: [CustomerDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: customerId }) },
          },
        },
        {
          provide: AuthService,
          useValue: {
            user: signal<AuthUser | null>(currentUser),
            selectedWorkspace: signal({ id: 'workspace-1', name: 'Clinic', slug: 'clinic' }),
            hasPermission: (permission: PermissionKey) => permissions().has(permission),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CustomerDetailComponent);
    component = fixture.componentInstance as unknown as ExposedCustomerDetail;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function flushCustomer(): void {
    http
      .expectOne(`${API_CONFIG.baseUrl}/customers/${customerId}`)
      .flush({ success: true, data: customer });
    http
      .expectOne(`${API_CONFIG.baseUrl}/patients/${customerId}`)
      .flush({ success: true, data: patient });
    fixture.detectChanges();
  }

  function expectHistoryRequest() {
    return http.expectOne(
      `${API_CONFIG.baseUrl}/mail/messages?page=1&size=100&customer_id=${customerId}`,
    );
  }

  it('treats an authorized empty history page as a normal empty state', () => {
    flushCustomer();
    const history = expectHistoryRequest();
    expect(history.request.method).toBe('GET');
    history.flush({ success: true, data: { items: [], page: 1, size: 100, total: 0 } });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No system email activity yet');
    expect(fixture.nativeElement.textContent).not.toContain('Unable to reach');
  });

  it('blocks only explicit customer consent denial while preserving suppression restrictions', () => {
    flushCustomer();
    expectHistoryRequest().flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });

    expect(component.emailEligibilityIssues()).toEqual([]);
    component.customer.set({ ...customer, communication_consent_status: 'not_requested' });
    expect(component.emailEligibilityIssues()).toEqual([]);

    component.customer.set({ ...customer, communication_consent_status: 'denied' });
    expect(component.emailEligibilityIssues()).toEqual([
      'Customer email consent is explicitly denied.',
    ]);

    component.customer.set({
      ...customer,
      communication_consent_status: 'unknown',
      suppressed_at: '2026-10-16T04:00:00Z',
      suppression_reason: 'Manual opt-out',
    });
    expect(component.emailEligibilityIssues()).toEqual([
      'Customer email communication is suppressed.',
    ]);
  });

  it('preserves customer details and retries only history after a server failure', () => {
    flushCustomer();
    expectHistoryRequest().flush(
      { message: 'An unexpected error occurred' },
      { status: 500, statusText: 'Server Error' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Empty History');
    expect(fixture.nativeElement.textContent).toContain('empty@example.com');
    expect(fixture.nativeElement.textContent).toContain('returned a server error');

    const retry = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (button: unknown) =>
        (button as HTMLButtonElement).textContent?.includes('Retry email history'),
    ) as HTMLButtonElement;
    retry.click();
    fixture.detectChanges();

    expectHistoryRequest().flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
    fixture.detectChanges();
    http.expectNone(`${API_CONFIG.baseUrl}/customers/${customerId}`);
    expect(fixture.nativeElement.textContent).toContain('No system email activity yet');
  });

  it('uses backend history status and reason while preserving the mail type', () => {
    flushCustomer();
    const message = {
      id: 'message-1',
      job_id: 'job-1',
      context_type: 'customer',
      lead_id: null,
      customer_id: customerId,
      purpose: 'customer_service',
      contact_stage: 'final_follow_up',
      recipient_email: 'empty@example.com',
      sender: { display_name: 'Support', sender_email: 'support@example.com', reply_to: null },
      template_id: 'template-1',
      template_version: 2,
      subject: 'Follow-up',
      status: 'failed',
      created_at: '2026-10-15T04:00:00Z',
      processing_at: null,
      sent_at: null,
      failed_at: '2026-10-15T04:01:00Z',
      cancelled_at: null,
      failure_reason: 'Recipient mailbox is unavailable',
      events: [],
    } satisfies OutboundMessage;
    expectHistoryRequest().flush({
      success: true,
      data: { items: [message], page: 1, size: 100, total: 1 },
    });
    fixture.detectChanges();

    expect(component.statusLabel(message.status)).toBe('Failed');
    expect(component.failureReason(message)).toBe('Recipient mailbox is unavailable');
    expect(fixture.nativeElement.textContent).toContain('Mail type');
    expect(fixture.nativeElement.textContent).toContain('Final Follow Up');
    expect(fixture.nativeElement.textContent).toContain('Recipient mailbox is unavailable');
  });

  it('labels only backend-confirmed lead origin and protects lead history links', () => {
    flushCustomer();
    expectHistoryRequest().flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });

    expect(component.sourceLabel()).toBe('Not recorded');
    expect(fixture.nativeElement.textContent).toContain('Not recorded');

    component.patient.set({ ...patient, origin: { ...patient.origin, type: 'direct' } });
    fixture.detectChanges();
    expect(component.sourceLabel()).toBe('Direct entry');
    expect(fixture.nativeElement.textContent).toContain('Direct entry');

    component.patient.set({
      ...patient,
      origin: { ...patient.origin, type: 'lead', source_lead_count: 1 },
    });
    fixture.detectChanges();
    expect(component.sourceLabel()).toBe('Lead conversion');
    expect(fixture.nativeElement.textContent).toContain('1 linked source Lead');
  });

  it('shows edit only with customers.update permission', () => {
    flushCustomer();
    expectHistoryRequest().flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(`a[href="/patients/${customerId}/edit"]`),
    ).toBeNull();

    permissions.set(
      new Set([PERMISSIONS.customersView, PERMISSIONS.mailView, PERMISSIONS.customersUpdate]),
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(`a[href="/patients/${customerId}/edit"]`),
    ).not.toBeNull();
  });

  it('renders backend provenance and protects Lead and Booking links with record permissions', () => {
    flushCustomer();
    expectHistoryRequest().flush({
      success: true,
      data: { items: [], page: 1, size: 100, total: 0 },
    });
    component.patient.set({
      ...patient,
      origin: {
        type: 'lead',
        source_lead_count: 1,
        attendance_based_conversion_count: 1,
        latest_converted_at: '2026-10-16T05:00:00Z',
      },
      provenance: [
        {
          conversion_id: 'conversion-1',
          source_lead_id: 'lead-1',
          source_lead_tracking_id: 'PL-101',
          source_lead_label: 'Jane Doe',
          source_booking_id: 'booking-1',
          booking_service_id: 12,
          booking_service_label: 'Consultation',
          attended_at: '2026-10-16T04:00:00Z',
          converted_at: '2026-10-16T05:00:00Z',
          converted_by: 'user-1',
          duplicate_resolution: 'create_new',
        },
      ],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('PL-101');
    expect(fixture.nativeElement.textContent).toContain('Consultation');
    expect(fixture.nativeElement.querySelector('a[href="/leads/lead-1"]')).toBeNull();

    permissions.set(
      new Set([PERMISSIONS.customersView, PERMISSIONS.mailView, PERMISSIONS.leadsView]),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/leads/lead-1"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href^="/bookings"]')).not.toBeNull();
  });
});

describe('CustomerDetailComponent All Leads return context', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CustomerDetailComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CustomerDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: customerId }),
              queryParamMap: convertToParamMap({
                returnUrl: '/leads/all?conversion=converted&page=2',
              }),
            },
          },
        },
        {
          provide: AuthService,
          useValue: {
            user: signal<AuthUser | null>(currentUser),
            selectedWorkspace: signal({ id: 'workspace-1', name: 'Clinic', slug: 'clinic' }),
            hasPermission: (permission: PermissionKey) => permission === PERMISSIONS.customersView,
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CustomerDetailComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('restores the safe filtered All Leads URL from a Patient detail page', () => {
    const back = fixture.nativeElement.querySelector('.back-link') as HTMLAnchorElement;
    expect(back.textContent).toContain('Back to All Leads');
    expect(back.getAttribute('href')).toBe('/leads/all?conversion=converted&page=2');

    http
      .expectOne(`${API_CONFIG.baseUrl}/customers/${customerId}`)
      .flush({ success: true, data: customer });
    http
      .expectOne(`${API_CONFIG.baseUrl}/patients/${customerId}`)
      .flush({ success: true, data: patient });
  });
});
