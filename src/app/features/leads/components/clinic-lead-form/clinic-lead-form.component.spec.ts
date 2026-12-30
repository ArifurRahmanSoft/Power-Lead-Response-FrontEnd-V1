import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';

import { PERMISSIONS, PermissionKey } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import {
  CLINIC_LOOKUP_GROUPS,
  ClinicDropdownOptions,
  ClinicLead,
} from '../../models/clinic-intake.models';
import { ClinicIntakeService } from '../../services/clinic-intake.service';
import { ClinicLeadFormComponent } from './clinic-lead-form.component';

const OWNER = '11111111-1111-4111-8111-111111111111';
const NEW_OWNER = '22222222-2222-4222-8222-222222222222';

function dropdowns(): ClinicDropdownOptions {
  const result = Object.fromEntries(
    CLINIC_LOOKUP_GROUPS.map((group, index) => [
      group,
      [{ id: index + 1, code: `${group}_choice`, label: `${group} choice` }],
    ]),
  ) as unknown as ClinicDropdownOptions;
  result.lead_source = [
    { id: 3, code: 'provider_referral', label: 'Provider referral' },
    { id: 4, code: 'website_inquiry', label: 'Website inquiry' },
  ];
  result.service_interest = [{ id: 20, label: 'TMS consultation' }];
  return result;
}

function clinicLead(): ClinicLead {
  const option = (id: number, code: string, label: string, is_active = true) => ({
    id,
    code,
    label,
    is_active,
  });
  return {
    id: 'lead-id',
    tracking_id: 'PL-1',
    first_name: 'Clinic',
    last_name: 'Patient',
    email: null,
    phone: '+12025550125',
    whatsapp_number: '+14155552671',
    assigned_owner_id: OWNER,
    row_version: 7,
    intake: {
      preferred_name: 'Pat',
      date_of_birth: '1990-05-10',
      contact_method: 'phone_call',
      best_contact_time: option(1, 'morning', 'Morning'),
      preferred_language: option(2, 'english', 'English'),
      okay_voicemail: false,
      okay_sms: false,
      lead_source: option(4, 'website_inquiry', 'Website inquiry'),
      received_at: '2026-11-21T09:00:00+06:00',
      service_interest: { id: 20, label: 'Historical service', is_active: false },
      primary_concern: option(4, 'concern', 'Primary concern'),
      inquiry_summary: null,
      initial_lead_status: option(5, 'new_inquiry', 'New inquiry'),
      referrer_name: null,
      referrer_role: null,
      referrer_organization: null,
      referrer_phone: null,
      patient_referral_consent: false,
      diagnosis_status: null,
      current_provider_status: null,
      medication_trial_status: null,
      psychotherapy_status: null,
      previous_tms: null,
      insurance_status: null,
      implant_flag: null,
      neurological_flag: null,
      clinical_handoff_note: null,
      safety_flag: option(99, 'historical_safety', 'Historical safety', false),
      next_action: option(16, 'call', 'Call intake'),
      follow_up_due: '2026-11-22T10:00:00+06:00',
      internal_note: null,
      entered_by_user_id: OWNER,
      created_at: '2026-11-21T03:00:00Z',
      updated_by_user_id: OWNER,
      updated_at: '2026-11-21T03:00:00Z',
    },
  };
}

function createResponse(
  action: any = {
    type: 'none',
    task_id: null,
    booking_id: null,
    status: null,
    due_at: null,
    scheduled_at: null,
    contact_method: null,
    assignee: null,
    service: null,
  },
  idempotentReplay = false,
) {
  return {
    success: true,
    message: idempotentReplay ? 'Clinic lead creation replayed' : 'Clinic lead created',
    data: clinicLead(),
    immediate_action: action,
    idempotent_replay: idempotentReplay,
  };
}

describe('ClinicLeadFormComponent', () => {
  let fixture: ComponentFixture<ClinicLeadFormComponent>;
  let permissions: Set<PermissionKey>;
  let timezoneConfigured: ReturnType<typeof signal<boolean>>;
  let api: {
    getDropdownOptions: ReturnType<typeof vi.fn>;
    getEligibleAssignees: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    permissions = new Set([PERMISSIONS.leadsCreate, PERMISSIONS.leadsAssign]);
    timezoneConfigured = signal(true);
    api = {
      getDropdownOptions: vi.fn(() => of({ success: true, data: dropdowns() })),
      getEligibleAssignees: vi.fn(() =>
        of({
          success: true,
          data: [
            { id: OWNER, label: 'Owner' },
            { id: NEW_OWNER, label: 'New owner' },
          ],
        }),
      ),
      create: vi.fn(),
      update: vi.fn(),
      get: vi.fn(() => of({ success: true, data: clinicLead() })),
    };
    TestBed.configureTestingModule({
      imports: [ClinicLeadFormComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            hasPermission: (permission: PermissionKey) => permissions.has(permission),
            getCurrentUser: () => ({ id: OWNER }),
            selectedWorkspace: () => null,
          },
        },
        {
          provide: WorkspaceTimezoneService,
          useValue: {
            timezone: () => 'Asia/Dhaka',
            configured: timezoneConfigured,
            status: () => 'configured',
            revision: () => 1,
            refresh: () => of({ timezone: 'Asia/Dhaka', configured: true, row_version: 1 }),
          },
        },
        { provide: ClinicIntakeService, useValue: api },
      ],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  function createFixture(
    record: ClinicLead | null = null,
  ): ComponentFixture<ClinicLeadFormComponent> {
    fixture = TestBed.createComponent(ClinicLeadFormComponent);
    if (record) fixture.componentRef.setInput('clinicLead', record);
    fixture.detectChanges();
    return fixture;
  }

  function fillRequired(component: any): void {
    component.form.patchValue({
      first_name: ' Clinic ',
      last_name: ' Patient ',
      phone: '+12025550125',
      whatsapp_number: '+442079460018',
      date_of_birth: '1990-05-10',
      contact_method: 'phone_call',
      lead_source_id: 4,
      received_at: '2026-11-21T09:00',
      service_interest_id: 20,
      primary_concern_id: 4,
      initial_lead_status_id: 5,
      assigned_owner_id: OWNER,
    });
  }

  it('requires create and assign permission before verifying or exposing clinic creation', () => {
    permissions.delete(PERMISSIONS.leadsAssign);
    createFixture();

    expect(api.getDropdownOptions).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Creating a clinic lead requires both create and assignment permission.',
    );
  });

  it('creates with no action, omits retired fields and blocks duplicate submit', () => {
    const pending = new Subject<never>();
    api.create.mockReturnValue(pending);
    createFixture();
    const component = fixture.componentInstance as any;
    const form = component.form;

    expect(form.controls.immediate_action_type.value).toBe('none');
    expect(form.controls.okay_voicemail.value).toBe(false);
    expect(form.controls.okay_sms.value).toBe(false);
    expect(form.controls.patient_referral_consent.value).toBe(false);

    fillRequired(component);
    form.patchValue({
      lead_source_id: 3,
      referrer_name: 'Dr Example',
      referrer_organization: 'Clinic',
      patient_referral_consent: true,
    });
    form.controls.lead_source_id.setValue(4);
    expect(form.controls.referrer_name.value).toBe('');
    expect(form.controls.referrer_organization.value).toBe('');
    expect(form.controls.patient_referral_consent.value).toBe(false);

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    expect(api.create).toHaveBeenCalledTimes(1);
    const payload = api.create.mock.calls[0][0];
    expect(payload.first_name).toBe('Clinic');
    expect(payload.lead_source_id).toBe(4);
    expect(typeof payload.service_interest_id).toBe('number');
    expect(payload.okay_voicemail).toBe(false);
    expect(payload.patient_referral_consent).toBe(false);
    expect(payload.received_at).toMatch(/Z$/);
    expect(payload.immediate_action).toEqual({ type: 'none' });
    expect(payload).not.toHaveProperty('safety_flag_id');
    expect(payload).not.toHaveProperty('next_action_id');
    expect(payload).not.toHaveProperty('follow_up_due');
    expect(payload).not.toHaveProperty('entered_by_user_id');
    expect(payload).not.toHaveProperty('status');
    expect(payload.whatsapp_number).toBe('+442079460018');
    expect(payload).not.toHaveProperty('preferred_name');
    expect(api.create.mock.calls[0][1]).toMatch(/^clinic-lead-[!-~]{8,}$/);
  });

  it('blocks scheduling when unconfigured but still allows a Lead-only save', () => {
    timezoneConfigured.set(false);
    permissions.add(PERMISSIONS.leadsUpdate);
    api.create.mockReturnValue(new Subject<never>());
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);
    component.form.patchValue({
      immediate_action_type: 'follow_up',
      follow_up_date: '2026-11-27',
      follow_up_time: '14:30',
      follow_up_assigned_user_id: OWNER,
      follow_up_purpose: 'Call patient',
    });
    component.submit();
    expect(api.create).not.toHaveBeenCalled();
    expect(component.message()).toContain('clinic timezone must be configured');

    component.form.controls.immediate_action_type.setValue('none');
    component.submit();
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create.mock.calls[0][0].immediate_action).toEqual({ type: 'none' });
  });

  it('serializes only the selected follow-up branch with exact backend enums and offset', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    api.create.mockReturnValue(new Subject<never>());
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);
    component.form.patchValue({
      immediate_action_type: 'follow_up',
      scheduling_timezone: 'Asia/Dhaka',
      follow_up_date: '2026-11-27',
      follow_up_time: '14:30',
      follow_up_assigned_user_id: NEW_OWNER,
      follow_up_contact_method: 'text_message',
      follow_up_purpose: ' Confirm next steps ',
      follow_up_remarks: 'Patient requested afternoon contact.',
      follow_up_priority: 'high',
      appointment_date: '2026-12-01',
      appointment_time: '09:00',
      appointment_service_id: 20,
      appointment_responsible_user_id: OWNER,
      appointment_remarks: 'Must not leak',
    });

    component.submit();

    const payload = api.create.mock.calls[0][0];
    expect(payload.immediate_action).toEqual({
      type: 'follow_up',
      due_at: '2026-11-27T14:30:00+06:00',
      assigned_user_id: NEW_OWNER,
      contact_method: 'text_message',
      purpose: 'Confirm next steps',
      remarks: 'Patient requested afternoon contact.',
      priority: 'high',
    });
    expect(payload.immediate_action).not.toHaveProperty('scheduled_at');
    expect(payload.immediate_action).not.toHaveProperty('service_id');
    expect(payload.immediate_action).not.toHaveProperty('responsible_user_id');
  });

  it('keeps owner, action assignee and service independent while omitting the hidden branch', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    api.create.mockReturnValue(new Subject<never>());
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);
    component.form.controls.immediate_action_type.setValue('follow_up');
    component.form.controls.follow_up_assigned_user_id.setValue(NEW_OWNER);
    component.form.controls.immediate_action_type.setValue('appointment');
    component.form.patchValue({
      scheduling_timezone: 'Asia/Dhaka',
      appointment_date: '2026-12-01',
      appointment_time: '09:15',
      appointment_duration_minutes: 45,
      appointment_service_id: 20,
      appointment_responsible_user_id: OWNER,
      appointment_remarks: 'Bring intake documents',
      follow_up_date: '2026-11-27',
      follow_up_time: '14:30',
      follow_up_purpose: 'Must not leak',
    });
    component.form.controls.service_interest_id.setValue(20);

    component.submit();

    const payload = api.create.mock.calls[0][0];
    expect(payload.assigned_owner_id).toBe(OWNER);
    expect(payload.immediate_action).toEqual({
      type: 'appointment',
      scheduled_at: '2026-12-01T09:15:00+06:00',
      duration_minutes: 45,
      service_id: 20,
      responsible_user_id: OWNER,
      remarks: 'Bring intake documents',
    });
    expect(payload.immediate_action).not.toHaveProperty('due_at');
    expect(payload.immediate_action).not.toHaveProperty('purpose');
    expect(component.form.controls.follow_up_assigned_user_id.value).toBe(NEW_OWNER);
  });

  it('disables action choices without leads.update while still allowing no-action creation', () => {
    createFixture();
    const options = fixture.nativeElement.querySelectorAll(
      '[formControlName="immediate_action_type"] option',
    ) as NodeListOf<HTMLOptionElement>;

    expect(options[0].disabled).toBe(false);
    expect(options[1].disabled).toBe(true);
    expect(options[2].disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('leads.update permission is required');
  });

  it('retries an uncertain create with the same key and identical frozen payload', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    api.create
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Network error' })),
      )
      .mockReturnValueOnce(of(createResponse(undefined, true)));
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);

    component.submit();
    const firstPayload = api.create.mock.calls[0][0];
    const firstKey = api.create.mock.calls[0][1];
    expect(component.uncertainSubmission()).toBe(true);
    expect(component.form.disabled).toBe(true);

    component.retrySameSubmission();

    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.create.mock.calls[1][0]).toBe(firstPayload);
    expect(api.create.mock.calls[1][1]).toBe(firstKey);
    expect(component.createSuccess().idempotentReplay).toBe(true);
    expect(component.uncertainSubmission()).toBe(false);
  });

  it('allows correction after a definite 422 and uses a new key for the changed request', () => {
    api.create
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: {
                detail: [
                  { loc: ['body', 'phone'], msg: 'Value error, enter a valid phone number' },
                ],
              },
            }),
        ),
      )
      .mockReturnValueOnce(new Subject<never>());
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);

    component.submit();
    const firstKey = api.create.mock.calls[0][1];
    expect(component.uncertainSubmission()).toBe(false);
    expect(component.form.enabled).toBe(true);
    expect(component.fieldError('phone')).toContain('valid phone number');

    component.form.controls.phone.setValue('+14155552671');
    component.submit();

    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.create.mock.calls[1][1]).not.toBe(firstKey);
    expect(api.create.mock.calls[1][0].phone).toBe('+14155552671');
  });

  it('allows retry when a related scheduling field changes after a server validation error', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    api.create
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: {
                detail: [
                  {
                    loc: ['body', 'immediate_action', 'follow_up', 'due_at'],
                    msg: 'Value error, choose a future follow-up time',
                  },
                ],
              },
            }),
        ),
      )
      .mockReturnValueOnce(new Subject<never>());
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);
    component.form.patchValue({
      immediate_action_type: 'follow_up',
      scheduling_timezone: 'Asia/Dhaka',
      follow_up_date: '2026-11-27',
      follow_up_time: '14:30',
      follow_up_assigned_user_id: OWNER,
      follow_up_purpose: 'Call patient',
    });

    component.submit();
    expect(component.form.controls.follow_up_date.hasError('server')).toBe(true);

    component.form.controls.follow_up_time.setValue('15:30');
    component.submit();

    expect(component.form.controls.follow_up_date.hasError('server')).toBe(false);
    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.create.mock.calls[1][0].immediate_action.due_at).toBe('2026-11-27T15:30:00+06:00');
  });

  it('keeps appointment duration limits when conditional validators are refreshed', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    createFixture();
    const component = fixture.componentInstance as any;

    component.form.controls.immediate_action_type.setValue('appointment');
    component.form.controls.appointment_duration_minutes.setValue(1);

    expect(component.form.controls.appointment_duration_minutes.hasError('min')).toBe(true);
  });

  it('maps top-level action summary fields and labels an idempotent replay as recovery', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    api.create.mockReturnValue(
      of(
        createResponse(
          {
            type: 'follow_up',
            task_id: 'task-id',
            booking_id: null,
            status: 'pending',
            due_at: '2026-11-27T08:30:00Z',
            scheduled_at: null,
            contact_method: 'phone_call',
            assignee: { id: NEW_OWNER, label: 'New owner' },
            service: null,
          },
          true,
        ),
      ),
    );
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);
    component.form.patchValue({
      immediate_action_type: 'follow_up',
      scheduling_timezone: 'Asia/Dhaka',
      follow_up_date: '2026-11-27',
      follow_up_time: '14:30',
      follow_up_assigned_user_id: NEW_OWNER,
      follow_up_purpose: 'Confirm next steps',
    });

    component.submit();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Submission recovered');
    expect(text).toContain('did not create a second Lead');
    expect(text).toContain('Follow-up created');
    expect(text).toContain('New owner');
    expect(api.get).not.toHaveBeenCalled();
  });

  it('maps top-level WhatsApp, preserves inactive and preferred-name history, and patches only intentional changes', () => {
    permissions.delete(PERMISSIONS.leadsAssign);
    const record = clinicLead();
    api.update.mockReturnValue(of({ success: true, data: record }));
    createFixture(record);
    const component = fixture.componentInstance as any;

    expect(api.getEligibleAssignees).not.toHaveBeenCalled();
    expect(component.form.controls.assigned_owner_id.disabled).toBe(true);
    expect(component.form.controls.safety_flag_id).toBeUndefined();
    expect(component.form.controls.next_action_id).toBeUndefined();
    expect(component.form.controls.follow_up_due).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('Historical safety');
    expect(fixture.nativeElement.textContent).toContain('Call intake');
    expect(fixture.nativeElement.textContent).toContain('Historical service (inactive)');

    expect(component.form.controls.whatsapp_number.value).toBe('+14155552671');
    component.form.controls.whatsapp_number.setValue('+442079460018');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

    expect(api.update).toHaveBeenCalledWith('lead-id', {
      row_version: 7,
      whatsapp_number: '+442079460018',
    });
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('preferred_name');
    expect(api.get).toHaveBeenCalledWith('lead-id');
  });

  it('prefills and patches the nested response preference with the top-level request contract', () => {
    const record = clinicLead();
    record.intake.contact_method = 'whatsapp';
    api.update.mockReturnValue(of({ success: true, data: record }));
    createFixture(record);
    const component = fixture.componentInstance as any;

    expect(component.form.controls.contact_method.value).toBe('whatsapp');
    expect(component.form.controls.whatsapp_number.value).toBe('+14155552671');
    expect(component.form.controls.whatsapp_number.hasError('required')).toBe(false);
    const selected = fixture.nativeElement.querySelector(
      'input[type="radio"][value="whatsapp"]',
    ) as HTMLInputElement;
    expect(selected.checked).toBe(true);

    component.form.controls.whatsapp_number.setValue('');
    expect(component.form.controls.whatsapp_number.hasError('required')).toBe(true);
    component.form.controls.contact_method.setValue('phone_call');
    expect(component.form.controls.whatsapp_number.value).toBe('');
    expect(component.form.controls.whatsapp_number.hasError('required')).toBe(false);
    component.submit();

    expect(api.update).toHaveBeenCalledWith('lead-id', {
      row_version: 7,
      whatsapp_number: null,
      contact_method: 'phone_call',
    });
  });

  it('requires email only for email contact and rejects a future date of birth', () => {
    createFixture();
    const form = (fixture.componentInstance as any).form;

    form.controls.contact_method.setValue('email');
    form.controls.email.setValue('');
    form.controls.date_of_birth.setValue('2999-01-01');

    expect(form.controls.email.hasError('required')).toBe(true);
    expect(form.controls.date_of_birth.hasError('futureDate')).toBe(true);

    form.controls.contact_method.setValue('phone_call');
    expect(form.controls.email.hasError('required')).toBe(false);
  });

  it('renders WhatsApp as a preferred method and updates required validation without clearing data', () => {
    createFixture();
    const component = fixture.componentInstance as any;
    const form = component.form;
    const methods = Array.from(
      fixture.nativeElement.querySelectorAll(
        'input[type="radio"][formControlName="contact_method"]',
      ) as NodeListOf<HTMLInputElement>,
      (input) => input.value,
    );

    expect(methods).toEqual(['phone_call', 'text_message', 'email', 'whatsapp']);
    form.controls.whatsapp_number.setValue('+442079460018');
    form.controls.contact_method.setValue('whatsapp');
    expect(form.controls.whatsapp_number.hasError('required')).toBe(false);

    form.controls.whatsapp_number.setValue('');
    form.controls.whatsapp_number.markAsTouched();
    expect(form.controls.whatsapp_number.hasError('required')).toBe(true);
    expect(component.fieldError('whatsapp_number')).toContain('required');

    form.controls.whatsapp_number.setValue('+442079460018');
    form.controls.contact_method.setValue('phone_call');
    expect(form.controls.whatsapp_number.value).toBe('+442079460018');
    expect(form.controls.whatsapp_number.hasError('required')).toBe(false);
  });

  it('creates with exact top-level WhatsApp preference fields', () => {
    api.create.mockReturnValue(new Subject<never>());
    createFixture();
    const component = fixture.componentInstance as any;
    fillRequired(component);
    component.form.patchValue({
      contact_method: 'whatsapp',
      whatsapp_number: '+442079460018',
    });

    component.submit();

    expect(api.create).toHaveBeenCalledTimes(1);
    const payload = api.create.mock.calls[0][0];
    expect(payload.contact_method).toBe('whatsapp');
    expect(payload.whatsapp_number).toBe('+442079460018');
    expect(payload).not.toHaveProperty('intake');
  });

  it('sends reassignment metadata only when the owner intentionally changes', () => {
    const record = clinicLead();
    api.update.mockReturnValue(of({ success: true, data: record }));
    createFixture(record);
    const form = (fixture.componentInstance as any).form;

    form.controls.assigned_owner_id.setValue(NEW_OWNER);
    form.controls.assignment_reason.setValue('Coverage rotation');
    form.controls.pending_task_disposition.setValue('retain');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

    expect(api.update).toHaveBeenCalledWith('lead-id', {
      row_version: 7,
      assigned_owner_id: NEW_OWNER,
      assignment_reason: 'Coverage rotation',
      pending_task_disposition: 'retain',
    });
  });

  it('preserves unsaved input and exposes row-version conflicts for explicit review', () => {
    api.update.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { detail: 'Lead was modified by another request' },
          }),
      ),
    );
    createFixture(clinicLead());
    const component = fixture.componentInstance as any;
    component.form.controls.whatsapp_number.setValue('+442079460018');

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

    expect(component.form.controls.whatsapp_number.value).toBe('+442079460018');
    expect(component.stale()).toBe(true);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.get).not.toHaveBeenCalled();
  });

  it('shows a blocking empty state when no services are configured', () => {
    const empty = dropdowns();
    empty.service_interest = [];
    api.getDropdownOptions.mockReturnValue(of({ success: true, data: empty }));

    createFixture();

    expect(fixture.nativeElement.textContent).toContain('No services are configured');
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(true);
  });

  it('preserves concurrent edits, confirms overwrites, marks applied controls dirty and never saves on Apply', () => {
    createFixture();
    const component = fixture.componentInstance as any;
    component.captureClinicVoiceBaseline();
    component.form.controls.first_name.setValue('Typed while extracting');

    component.requestClinicVoiceApply({
      first_name: 'Voice name',
      last_name: 'Voice surname',
      okay_sms: false,
    });

    expect(component.form.controls.first_name.value).toBe('Typed while extracting');
    expect(component.form.controls.last_name.value).toBe('');
    expect(component.clinicVoiceConflicts()).toHaveLength(1);
    expect(component.clinicVoiceConflicts()[0].note).toContain('changed after recording started');
    expect(api.create).not.toHaveBeenCalled();

    component.confirmClinicVoiceOverwrite();

    expect(component.form.controls.first_name.value).toBe('Voice name');
    expect(component.form.controls.last_name.value).toBe('Voice surname');
    expect(component.form.controls.first_name.dirty).toBe(true);
    expect(component.form.controls.last_name.dirty).toBe(true);
    expect(component.form.controls.okay_sms.value).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
    expect(component.clinicVoiceNotice()).toContain('Create Lead when ready');
  });

  it('requires fresh confirmation for an edit made while the overwrite prompt is open', () => {
    createFixture();
    const component = fixture.componentInstance as any;
    component.form.controls.first_name.setValue('Existing');
    component.captureClinicVoiceBaseline();
    component.requestClinicVoiceApply({ first_name: 'Voice first', last_name: 'Voice last' });
    component.form.controls.last_name.setValue('Newest typed value');

    component.confirmClinicVoiceOverwrite();

    expect(component.form.controls.first_name.value).toBe('Existing');
    expect(component.form.controls.last_name.value).toBe('Newest typed value');
    expect(component.clinicVoiceConflicts().map((item: any) => item.field)).toContain('last_name');

    component.confirmClinicVoiceOverwrite();
    expect(component.form.controls.first_name.value).toBe('Voice first');
    expect(component.form.controls.last_name.value).toBe('Voice last');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('warns before a non-referral source clears referral values and applies source first', () => {
    createFixture();
    const component = fixture.componentInstance as any;
    component.form.patchValue({
      lead_source_id: 3,
      referrer_name: 'Dr Existing',
      referrer_organization: 'Existing Clinic',
      patient_referral_consent: true,
    });
    component.captureClinicVoiceBaseline();

    component.requestClinicVoiceApply({ lead_source_id: 4 });

    expect(component.form.controls.lead_source_id.value).toBe(3);
    expect(component.clinicVoiceConflicts()[0].note).toContain(
      'clear the existing referral fields',
    );

    component.confirmClinicVoiceOverwrite();

    expect(component.form.controls.lead_source_id.value).toBe(4);
    expect(component.form.controls.referrer_name.value).toBe('');
    expect(component.form.controls.referrer_organization.value).toBe('');
    expect(component.form.controls.patient_referral_consent.value).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
  });

  it('applies only supplied values and leaves missing controls unchanged', () => {
    createFixture();
    const component = fixture.componentInstance as any;
    component.form.patchValue({ first_name: 'Existing', phone: '+12025550125' });
    component.captureClinicVoiceBaseline();

    component.requestClinicVoiceApply({ whatsapp_number: '+442079460018' });

    expect(component.form.controls.first_name.value).toBe('Existing');
    expect(component.form.controls.phone.value).toBe('+12025550125');
    expect(component.form.controls.whatsapp_number.value).toBe('+442079460018');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('never changes Immediate action or creates an action when applying a voice draft', () => {
    permissions.add(PERMISSIONS.leadsUpdate);
    createFixture();
    const component = fixture.componentInstance as any;
    component.form.patchValue({
      immediate_action_type: 'appointment',
      scheduling_timezone: 'Asia/Dhaka',
      appointment_date: '2026-12-01',
      appointment_time: '09:15',
      appointment_service_id: 20,
      appointment_responsible_user_id: NEW_OWNER,
      appointment_remarks: 'Keep this manually entered action',
    });
    const actionBefore = {
      type: component.form.controls.immediate_action_type.value,
      timezone: component.form.controls.scheduling_timezone.value,
      date: component.form.controls.appointment_date.value,
      time: component.form.controls.appointment_time.value,
      service: component.form.controls.appointment_service_id.value,
      staff: component.form.controls.appointment_responsible_user_id.value,
      remarks: component.form.controls.appointment_remarks.value,
    };
    component.captureClinicVoiceBaseline();

    component.requestClinicVoiceApply({ first_name: 'Voice first', phone: '+14155552671' });

    expect(component.form.controls.first_name.value).toBe('Voice first');
    expect(component.form.controls.phone.value).toBe('+14155552671');
    expect({
      type: component.form.controls.immediate_action_type.value,
      timezone: component.form.controls.scheduling_timezone.value,
      date: component.form.controls.appointment_date.value,
      time: component.form.controls.appointment_time.value,
      service: component.form.controls.appointment_service_id.value,
      staff: component.form.controls.appointment_responsible_user_id.value,
      remarks: component.form.controls.appointment_remarks.value,
    }).toEqual(actionBefore);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
  });

  it('renders the requested desktop/mobile reading order and a tel WhatsApp input', () => {
    createFixture();
    const controls = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.lead-form-card:first-of-type .lead-form-grid [formControlName]',
      ) as NodeListOf<HTMLElement>,
      (element) => element.getAttribute('formControlName'),
    );

    expect(controls.slice(0, 6)).toEqual([
      'first_name',
      'last_name',
      'phone',
      'whatsapp_number',
      'email',
      'date_of_birth',
    ]);
    const whatsapp = fixture.nativeElement.querySelector(
      '[formControlName="whatsapp_number"]',
    ) as HTMLInputElement;
    expect(whatsapp.type).toBe('tel');
    expect(whatsapp.placeholder).toBe('+14155552671');
  });

  it('distinguishes untouched, cleared, and changed WhatsApp PATCH values', () => {
    createFixture(clinicLead());
    const component = fixture.componentInstance as any;

    expect(component.changedFields(component.leadFieldsPayload())).not.toHaveProperty(
      'whatsapp_number',
    );
    expect(component.changedFields(component.leadFieldsPayload())).not.toHaveProperty(
      'preferred_name',
    );
    expect(component.changedFields(component.leadFieldsPayload())).not.toHaveProperty(
      'safety_flag_id',
    );

    component.form.controls.whatsapp_number.setValue('');
    expect(component.changedFields(component.leadFieldsPayload()).whatsapp_number).toBeNull();

    component.form.controls.whatsapp_number.setValue('+442079460018');
    expect(component.changedFields(component.leadFieldsPayload()).whatsapp_number).toBe(
      '+442079460018',
    );
  });

  it('keeps WhatsApp optional for other methods, resets it, and exposes backend field errors', () => {
    createFixture(clinicLead());
    const component = fixture.componentInstance as any;

    component.populate(null);
    expect(component.form.controls.whatsapp_number.value).toBe('');
    expect(component.form.controls.whatsapp_number.valid).toBe(true);

    component.form.controls.whatsapp_number.setValue('01712345678');
    component.handleError(
      new HttpErrorResponse({
        status: 422,
        error: {
          detail: [
            {
              loc: ['body', 'whatsapp_number'],
              msg: 'Value error, enter the full international number beginning with +',
            },
          ],
        },
      }),
    );
    fixture.detectChanges();

    expect(component.fieldError('whatsapp_number')).toContain('international number');
    expect(component.form.controls.whatsapp_number.touched).toBe(true);
  });

  it('maps detail.errors entries to contact method and WhatsApp controls', () => {
    createFixture();
    const component = fixture.componentInstance as any;

    component.handleError(
      new HttpErrorResponse({
        status: 422,
        error: {
          detail: {
            message: 'Review preferred contact details.',
            errors: [
              { field: 'contact_method', message: 'Choose a supported contact method.' },
              {
                loc: ['body', 'whatsapp_number'],
                msg: 'Value error, enter a full international WhatsApp number.',
              },
            ],
          },
        },
      }),
    );

    expect(component.fieldError('contact_method')).toBe('Choose a supported contact method.');
    expect(component.fieldError('whatsapp_number')).toBe(
      'enter a full international WhatsApp number.',
    );
    expect(component.form.controls.contact_method.touched).toBe(true);
    expect(component.form.controls.whatsapp_number.touched).toBe(true);
  });

  it('keeps DOB date-only and converts an applied local datetime exactly once for submission', () => {
    createFixture();
    const component = fixture.componentInstance as any;
    component.captureClinicVoiceBaseline();

    component.requestClinicVoiceApply({
      date_of_birth: '1990-05-10',
      received_at: '2026-11-22T12:30',
    });
    component.confirmClinicVoiceOverwrite();

    const payload = component.leadFieldsPayload();
    expect(component.form.controls.date_of_birth.value).toBe('1990-05-10');
    expect(payload.date_of_birth).toBe('1990-05-10');
    expect(payload.received_at).toBe(new Date('2026-11-22T12:30').toISOString());
    expect(api.create).not.toHaveBeenCalled();
  });
});
