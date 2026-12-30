import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { ClinicLeadCreateRequest } from '../models/clinic-intake.models';
import { ClinicIntakeService } from './clinic-intake.service';

describe('ClinicIntakeService', () => {
  let service: ClinicIntakeService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ClinicIntakeService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ClinicIntakeService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the exact clinic lookup, assignee and detail endpoints', () => {
    service.getDropdownOptions().subscribe();
    expect(http.expectOne(`${API_CONFIG.baseUrl}/leads/dropdown-options`).request.method).toBe(
      'GET',
    );

    service.getEligibleAssignees().subscribe();
    expect(http.expectOne(`${API_CONFIG.baseUrl}/leads/eligible-assignees`).request.method).toBe(
      'GET',
    );

    service.get('lead-id').subscribe();
    expect(http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/clinic-intake`).request.method).toBe(
      'GET',
    );
  });

  it('sends exact create and concurrency-safe patch payloads without retrying', () => {
    const create = {
      first_name: 'Clinic',
      last_name: 'Patient',
      email: null,
      phone: '+12025550125',
      whatsapp_number: '+14155552671',
      date_of_birth: '1990-05-10',
      contact_method: 'whatsapp',
      best_contact_time_id: null,
      preferred_language_id: null,
      okay_voicemail: false,
      okay_sms: false,
      lead_source_id: 1,
      received_at: '2026-11-21T03:00:00.000Z',
      service_interest_id: 2,
      primary_concern_id: 3,
      inquiry_summary: null,
      initial_lead_status_id: 4,
      assigned_owner_id: '11111111-1111-4111-8111-111111111111',
      referrer_name: null,
      referrer_role_id: null,
      referrer_organization: null,
      referrer_phone: null,
      patient_referral_consent: false,
      diagnosis_status_id: null,
      current_provider_status_id: null,
      medication_trial_status_id: null,
      psychotherapy_status_id: null,
      previous_tms_id: null,
      insurance_status_id: null,
      implant_flag_id: null,
      neurological_flag_id: null,
      clinical_handoff_note: null,
      internal_note: null,
      immediate_action: { type: 'none' },
    } satisfies ClinicLeadCreateRequest;

    service.create(create, 'clinic-request-123').subscribe();
    const createRequest = http.expectOne(`${API_CONFIG.baseUrl}/leads/clinic`);
    expect(createRequest.request.method).toBe('POST');
    expect(createRequest.request.body).toEqual(create);
    expect(createRequest.request.headers.get('Idempotency-Key')).toBe('clinic-request-123');

    service
      .update('lead-id', {
        row_version: 7,
        contact_method: 'whatsapp',
        whatsapp_number: '+442079460018',
      })
      .subscribe();
    const update = http.expectOne(`${API_CONFIG.baseUrl}/leads/lead-id/clinic-intake`);
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({
      row_version: 7,
      contact_method: 'whatsapp',
      whatsapp_number: '+442079460018',
    });
  });
});
