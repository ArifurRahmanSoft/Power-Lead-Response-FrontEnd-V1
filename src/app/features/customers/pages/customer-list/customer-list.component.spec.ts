import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { PERMISSIONS, PermissionKey } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { PatientListItem, PatientOriginType } from '../../models/customer.models';
import { CustomersService } from '../../services/customers.service';
import { CustomerListComponent } from './customer-list.component';

function patient(id: string, type: PatientOriginType, sourceCount = 0): PatientListItem {
  return {
    id,
    display_identifier: id,
    first_name: 'Jane',
    last_name: 'Doe',
    name: 'Jane Doe',
    email: 'jane@example.com',
    phone: '01700000000',
    whatsapp_number: null,
    created_at: '2026-10-15T04:00:00Z',
    origin: {
      type,
      source_lead_count: sourceCount,
      attendance_based_conversion_count: sourceCount,
      latest_converted_at: sourceCount ? '2026-10-16T04:00:00Z' : null,
    },
  };
}

describe('CustomerListComponent Patient rendering', () => {
  let fixture: ComponentFixture<CustomerListComponent>;
  let http: HttpTestingController;
  let permissions: WritableSignal<ReadonlySet<PermissionKey>>;

  beforeEach(() => {
    const queryParams = new BehaviorSubject(convertToParamMap({}));
    permissions = signal(new Set([PERMISSIONS.customersView]) as ReadonlySet<PermissionKey>);
    TestBed.configureTestingModule({
      imports: [CustomerListComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: {
          selectedWorkspace: signal({ id: 'workspace-1', name: 'Clinic', slug: 'clinic' }),
          hasPermission: (permission: PermissionKey) => permissions().has(permission),
        } },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams.asObservable() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CustomerListComponent);
    fixture.detectChanges();
  });

  afterEach(() => { fixture.destroy(); http.verify(); });

  it('renders truthful direct, lead, mixed, and unknown origins from the Patient endpoint', () => {
    http.expectOne(`${API_CONFIG.baseUrl}/patients?page=1&size=20`).flush({
      success: true,
      data: {
        items: [patient('lead-patient', 'lead', 2), patient('direct-patient', 'direct'), patient('mixed-patient', 'mixed', 1), patient('legacy-patient', 'unknown')],
        page: 1, size: 20, total: 4,
      },
    });
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Lead conversion');
    expect(text).toContain('2 source Leads');
    expect(text).toContain('Direct entry');
    expect(text).toContain('Direct entry + Lead conversion');
    expect(text).toContain('Not recorded');
  });

  it('uses canonical Patient routes while retaining customer permissions', () => {
    http.expectOne(`${API_CONFIG.baseUrl}/patients?page=1&size=20`).flush({
      success: true,
      data: { items: [patient('patient-1', 'direct')], page: 1, size: 20, total: 1 },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Add Patient');
    expect(fixture.nativeElement.querySelector('a[href="/patients/patient-1/edit"]')).toBeNull();
    permissions.set(new Set([PERMISSIONS.customersView, PERMISSIONS.customersCreate, PERMISSIONS.customersUpdate]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Add Patient');
    expect(fixture.nativeElement.querySelector('a[href="/patients/patient-1/edit"]')).not.toBeNull();
  });

  it('reloads the canonical Patient page after an external conversion mutation', () => {
    http.expectOne(`${API_CONFIG.baseUrl}/patients?page=1&size=20`).flush({
      success: true,
      data: { items: [], page: 1, size: 20, total: 0 },
    });
    TestBed.inject(CustomersService).notifyExternalMutation();
    http.expectOne(`${API_CONFIG.baseUrl}/patients?page=1&size=20`).flush({
      success: true,
      data: { items: [patient('patient-1', 'lead', 1)], page: 1, size: 20, total: 1 },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Jane Doe');
  });
});
