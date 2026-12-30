import { TestBed } from '@angular/core/testing';

import { CLINIC_LOOKUP_GROUPS, ClinicDropdownOptions } from '../../models/clinic-intake.models';
import {
  ClinicLeadVoiceDraft,
  ClinicLeadVoiceExtractResponse,
  ClinicVoiceApplyValues,
  LeadVoiceExtractResponse,
  LeadVoiceFormValues,
} from '../../models/lead-voice.models';
import { LeadVoiceService } from '../../services/lead-voice.service';
import { LeadVoiceRecordingService } from '../../services/lead-voice-recording.service';
import { LeadVoiceInputComponent } from './lead-voice-input.component';

const response: LeadVoiceExtractResponse = {
  transcript: 'Jane Doe, corrected email jane@example.com',
  extracted_fields: {
    first_name: 'Jane',
    last_name: 'Doe',
    email: null,
    phone: '01712345678',
    whatsapp_number: '+8801812345678',
    country: null,
    designation: null,
    company: null,
    city: null,
    state: null,
    company_website: null,
    industry: null,
    company_size: null,
    revenue_amount: null,
    revenue_currency: null,
    revenue_period: null,
    linkedin_url: null,
    facebook_url: null,
    instagram_url: null,
    x_url: null,
    github_url: null,
    service_requested: null,
    notes: null,
  },
  field_errors: [{ field: 'email', message: 'Email is invalid' }],
  review_warnings: ['Confirm the full-name split.'],
};

function clinicDraft(overrides: Partial<ClinicLeadVoiceDraft> = {}): ClinicLeadVoiceDraft {
  return {
    first_name: null,
    last_name: null,
    date_of_birth: null,
    phone: null,
    whatsapp_number: null,
    email: null,
    contact_method: null,
    best_contact_time_id: null,
    preferred_language_id: null,
    okay_voicemail: null,
    okay_sms: null,
    lead_source_id: null,
    received_at: null,
    service_interest_id: null,
    primary_concern_id: null,
    inquiry_summary: null,
    initial_lead_status_id: null,
    assigned_owner_id: null,
    referrer_name: null,
    referrer_role_id: null,
    referrer_organization: null,
    referrer_phone: null,
    patient_referral_consent: null,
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
    ...overrides,
  };
}

function clinicOptions(): ClinicDropdownOptions {
  const options = Object.fromEntries(
    CLINIC_LOOKUP_GROUPS.map((group) => [group, []]),
  ) as unknown as ClinicDropdownOptions;
  options.lead_source = [{ id: 4, code: 'website', label: 'Website inquiry' }];
  options.initial_lead_status = [{ id: 5, code: 'new', label: 'New inquiry' }];
  options.service_interest = [{ id: 20, label: 'TMS consultation' }];
  return options;
}

describe('LeadVoiceInputComponent review', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LeadVoiceInputComponent],
      providers: [
        {
          provide: LeadVoiceService,
          useValue: { extract: vi.fn(), extractClinic: vi.fn() },
        },
        {
          provide: LeadVoiceRecordingService,
          useValue: { isSupported: () => true, cancel: vi.fn() },
        },
      ],
    });
  });

  it('shows backend review feedback and emits corrected nonblank fields only', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      loadReview(value: LeadVoiceExtractResponse): void;
      fieldError(field: 'email'): string;
      requestApply(): void;
      reviewForm: {
        controls: Record<
          string,
          { setValue(value: string): void; markAsDirty(): void; value: string }
        >;
      };
      applyDraft: { subscribe(callback: (value: LeadVoiceFormValues) => void): void };
    };
    let applied: LeadVoiceFormValues | undefined;
    component.applyDraft.subscribe((value) => (applied = value));

    component.loadReview(response);
    expect(component.fieldError('email')).toBe('Email is invalid');
    component.reviewForm.controls['email'].setValue('jane@example.com');
    component.reviewForm.controls['email'].markAsDirty();
    expect(component.fieldError('email')).toBe('');

    component.requestApply();
    expect(applied).toEqual({
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
      phone: '01712345678',
      whatsapp_number: '+8801812345678',
    });
  });

  it('keeps backend name boundaries, missing values, and edited review values intact', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      loadReview(value: LeadVoiceExtractResponse): void;
      requestApply(): void;
      reviewForm: {
        controls: Record<string, { setValue(value: string): void; value: string }>;
      };
      applyDraft: { subscribe(callback: (value: LeadVoiceFormValues) => void): void };
    };
    let applied: LeadVoiceFormValues | undefined;
    component.applyDraft.subscribe((value) => (applied = value));

    component.loadReview({
      transcript: 'First name Abu Sayeed, last name Rahman Parvez',
      extracted_fields: {
        first_name: 'Abu Sayeed',
        last_name: 'Rahman Parvez',
        whatsapp_number: '+880 1712 345 678',
      },
      field_errors: [],
      review_warnings: [],
    });

    expect(component.reviewForm.controls['first_name'].value).toBe('Abu Sayeed');
    expect(component.reviewForm.controls['last_name'].value).toBe('Rahman Parvez');
    component.reviewForm.controls['first_name'].setValue('Abu Sayeed Md');
    component.requestApply();

    expect(applied).toEqual({
      first_name: 'Abu Sayeed Md',
      last_name: 'Rahman Parvez',
      whatsapp_number: '+880 1712 345 678',
    });
  });

  it('omits a null last name from a one-word backend name draft', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      loadReview(value: LeadVoiceExtractResponse): void;
      requestApply(): void;
      applyDraft: { subscribe(callback: (value: LeadVoiceFormValues) => void): void };
    };
    let applied: LeadVoiceFormValues | undefined;
    component.applyDraft.subscribe((value) => (applied = value));

    component.loadReview({
      transcript: 'Name Prince',
      extracted_fields: { first_name: 'Prince', last_name: null },
      field_errors: [],
      review_warnings: [],
    });
    component.requestApply();

    expect(applied).toEqual({ first_name: 'Prince' });
  });

  it('renders clinic labels, keeps typed lookup IDs and requires deliberate protected-field confirmation', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.componentRef.setInput('mode', 'clinic');
    fixture.componentRef.setInput('clinicOptions', clinicOptions());
    fixture.detectChanges();
    const component = fixture.componentInstance as any;
    component.supported.set(true);
    let applied: ClinicVoiceApplyValues | undefined;
    component.applyClinicDraft.subscribe((value: ClinicVoiceApplyValues) => (applied = value));
    const review: ClinicLeadVoiceExtractResponse = {
      mode: 'clinic',
      transcript: 'Website inquiry, SMS declined, status sounded like new.',
      extracted_fields: clinicDraft({
        date_of_birth: '1990-05-10',
        lead_source_id: 4,
        received_at: '2026-11-22T06:30:00.000Z',
      }),
      unresolved_issues: [
        {
          field: 'initial_lead_status_id',
          code: 'ambiguous_lookup',
          message: 'Choose the intended status.',
          candidate: 'new',
        },
      ],
      field_provenance: [
        { field: 'lead_source_id', candidate: 'website', evidence: 'from our website' },
      ],
      confirmation_required: [
        {
          field: 'okay_sms',
          proposed_value: false,
          candidate: false,
          evidence: 'do not text',
          reason: 'Communication consent requires confirmation.',
        },
      ],
      review_warnings: [
        'Review consent carefully.',
        'Spoken follow-up or appointment instructions were not applied; select and confirm Immediate action manually.',
      ],
    };

    component.loadClinicReview(review);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Website inquiry, SMS declined');
    expect(fixture.nativeElement.textContent).toContain('Initial intake status');
    expect(fixture.nativeElement.textContent).toContain('Care-related SMS consent');
    expect(fixture.nativeElement.textContent).toContain(
      'Spoken follow-up or appointment instructions were not applied',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'select and confirm Immediate action manually',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Urgent safety concern');
    expect(fixture.nativeElement.textContent).not.toContain('Follow-up due');
    expect(component.clinicReviewForm.controls['safety_flag_id']).toBeUndefined();
    expect(component.clinicReviewForm.controls['next_action_id']).toBeUndefined();
    expect(component.clinicReviewForm.controls['follow_up_due']).toBeUndefined();
    expect(component.clinicReviewForm.controls['lead_source_id'].value).toBe(4);
    expect(component.clinicReviewForm.controls['initial_lead_status_id'].value).toBeNull();
    const received = new Date('2026-11-22T06:30:00.000Z');
    const expectedLocal = new Date(received.getTime() - received.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    expect(component.clinicReviewForm.controls['received_at'].value).toBe(expectedLocal);
    expect(component.clinicReviewForm.controls['date_of_birth'].value).toBe('1990-05-10');
    expect(component.clinicApplyForm.controls['lead_source_id'].value).toBe(true);
    expect(component.clinicApplyForm.controls['okay_sms'].value).toBe(false);
    expect(component.clinicApplyForm.controls['initial_lead_status_id'].value).toBe(false);

    component.clinicReviewForm.controls['initial_lead_status_id'].setValue(5);
    component.clinicApplyForm.controls['initial_lead_status_id'].setValue(true);
    component.clinicApplyForm.controls['okay_sms'].setValue(true);
    component.requestApply();

    expect(applied).toMatchObject({
      date_of_birth: '1990-05-10',
      lead_source_id: 4,
      initial_lead_status_id: 5,
      okay_sms: false,
    });
    expect(typeof applied?.lead_source_id).toBe('number');
    expect(typeof applied?.okay_sms).toBe('boolean');
    expect(applied?.last_name).toBeUndefined();
  });

  it('does not offer or apply an extracted owner without assignment permission', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.componentRef.setInput('mode', 'clinic');
    fixture.componentRef.setInput('clinicAssignees', [{ id: 'owner-id', label: 'Clinic Owner' }]);
    fixture.componentRef.setInput('canAssignClinicOwner', false);
    fixture.detectChanges();
    const component = fixture.componentInstance as any;
    let applied: ClinicVoiceApplyValues | undefined;
    component.applyClinicDraft.subscribe((value: ClinicVoiceApplyValues) => (applied = value));

    component.loadClinicReview({
      mode: 'clinic',
      transcript: 'Assign to Clinic Owner.',
      extracted_fields: clinicDraft({ assigned_owner_id: 'owner-id' }),
      unresolved_issues: [],
      field_provenance: [],
      confirmation_required: [],
      review_warnings: [],
    });
    component.clinicApplyForm.controls['assigned_owner_id'].setValue(true);
    component.requestApply();

    expect(applied).toEqual({});
    expect(
      component.clinicFieldOptions({
        name: 'assigned_owner_id',
        label: 'Assigned owner',
        kind: 'select',
      }),
    ).toEqual([]);
  });

  it('keeps clinic mobile and WhatsApp separate, shows same-as-mobile provenance, and omits absent WhatsApp', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.componentRef.setInput('mode', 'clinic');
    fixture.detectChanges();
    const component = fixture.componentInstance as any;
    component.supported.set(true);
    let applied: ClinicVoiceApplyValues | undefined;
    component.applyClinicDraft.subscribe((value: ClinicVoiceApplyValues) => (applied = value));

    component.loadClinicReview({
      mode: 'clinic',
      transcript: 'Mobile is +14155552671 and WhatsApp is the same as mobile.',
      extracted_fields: clinicDraft({
        phone: '+14155552671',
        whatsapp_number: '+14155552671',
      }),
      unresolved_issues: [],
      field_provenance: [
        {
          field: 'whatsapp_number',
          candidate: '+14155552671',
          evidence: 'WhatsApp is the same as mobile',
        },
      ],
      confirmation_required: [],
      review_warnings: [],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('WhatsApp number');
    expect(fixture.nativeElement.textContent).toContain('WhatsApp is the same as mobile');
    component.requestApply();
    expect(applied).toMatchObject({
      phone: '+14155552671',
      whatsapp_number: '+14155552671',
    });
    expect(applied).not.toHaveProperty('contact_method');

    component.loadClinicReview({
      mode: 'clinic',
      transcript: 'Mobile is +442079460018.',
      extracted_fields: clinicDraft({ phone: '+442079460018' }),
      unresolved_issues: [],
      field_provenance: [],
      confirmation_required: [],
      review_warnings: [],
    });
    component.requestApply();
    expect(applied).toEqual({ phone: '+442079460018' });
  });

  it('reviews and applies an explicit WhatsApp preferred contact method', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.componentRef.setInput('mode', 'clinic');
    fixture.detectChanges();
    const component = fixture.componentInstance as any;
    let applied: ClinicVoiceApplyValues | undefined;
    component.applyClinicDraft.subscribe((value: ClinicVoiceApplyValues) => (applied = value));

    component.loadClinicReview({
      mode: 'clinic',
      transcript: 'Please contact me by WhatsApp at +442079460018.',
      extracted_fields: clinicDraft({
        whatsapp_number: '+442079460018',
        contact_method: 'whatsapp',
      }),
      unresolved_issues: [],
      field_provenance: [],
      confirmation_required: [],
      review_warnings: [],
    });

    expect(
      component
        .clinicFieldOptions({
          name: 'contact_method',
          label: 'Preferred contact method',
          kind: 'select',
        })
        .map((option: { value: string }) => option.value),
    ).toEqual(['phone_call', 'text_message', 'email', 'whatsapp']);
    component.requestApply();
    expect(applied).toEqual({
      whatsapp_number: '+442079460018',
      contact_method: 'whatsapp',
    });
  });

  it('renders a field-specific clinic WhatsApp extraction issue without blocking other fields', () => {
    const fixture = TestBed.createComponent(LeadVoiceInputComponent);
    fixture.componentRef.setInput('mode', 'clinic');
    fixture.detectChanges();
    const component = fixture.componentInstance as any;
    component.supported.set(true);

    component.loadClinicReview({
      mode: 'clinic',
      transcript: 'Mobile is +14155552671, WhatsApp is 01712345678.',
      extracted_fields: clinicDraft({ phone: '+14155552671' }),
      unresolved_issues: [
        {
          field: 'whatsapp_number',
          code: 'invalid_or_ambiguous_whatsapp_number',
          message: 'Enter a valid full international number beginning with +.',
          candidate: '01712345678',
        },
      ],
      field_provenance: [],
      confirmation_required: [],
      review_warnings: [],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('WhatsApp number');
    expect(fixture.nativeElement.textContent).toContain('valid full international number');
    expect(component.clinicApplyForm.controls['whatsapp_number'].value).toBe(false);
    expect(component.clinicApplyForm.controls['phone'].value).toBe(true);
  });
});
