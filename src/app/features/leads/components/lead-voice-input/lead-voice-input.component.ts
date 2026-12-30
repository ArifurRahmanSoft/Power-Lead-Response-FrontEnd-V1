import {
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormRecord,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, finalize } from 'rxjs';

import {
  ClinicDropdownOptions,
  ClinicLookupGroup,
  EligibleAssignee,
} from '../../models/clinic-intake.models';
import {
  COMPANY_SIZES,
  CompanySize,
  REVENUE_PERIODS,
  RevenuePeriod,
} from '../../models/lead.models';
import {
  LEAD_VOICE_MAX_DURATION_SECONDS,
  ClinicLeadVoiceExtractResponse,
  ClinicVoiceApplyValues,
  ClinicVoiceConfirmationRequired,
  ClinicVoiceFieldName,
  ClinicVoiceFieldProvenance,
  ClinicVoiceIssue,
  LeadVoiceExtractResponse,
  LeadVoiceFieldError,
  LeadVoiceFieldName,
  LeadVoiceFormValues,
  LeadVoiceRecording,
  LeadVoiceRecordingError,
} from '../../models/lead-voice.models';
import { leadErrorDetails } from '../../services/lead-errors';
import { LeadVoiceRecordingService } from '../../services/lead-voice-recording.service';
import { LeadVoiceService } from '../../services/lead-voice.service';
import { optionalLeadUrlValidator } from '../../validators/lead-url.validator';

type VoiceState = 'idle' | 'starting' | 'recording' | 'processing' | 'review' | 'error';
type ReviewFieldKind = 'text' | 'email' | 'tel' | 'url' | 'decimal' | 'select' | 'textarea';
type ClinicReviewFieldKind =
  'text' | 'email' | 'tel' | 'date' | 'datetime' | 'select' | 'boolean' | 'textarea';
type ClinicReviewValue = string | number | boolean | null;

interface ReviewField {
  name: LeadVoiceFieldName;
  label: string;
  kind: ReviewFieldKind;
  placeholder?: string;
  options?: readonly (CompanySize | RevenuePeriod)[];
}

interface ClinicReviewField {
  name: ClinicVoiceFieldName;
  label: string;
  kind: ClinicReviewFieldKind;
  lookupGroup?: ClinicLookupGroup;
}

interface ClinicReviewOption {
  value: string | number | boolean;
  label: string;
}

const REVIEW_FIELDS: readonly ReviewField[] = [
  { name: 'first_name', label: 'First Name', kind: 'text' },
  { name: 'last_name', label: 'Last Name', kind: 'text' },
  { name: 'email', label: 'Email', kind: 'email' },
  { name: 'phone', label: 'Phone', kind: 'tel' },
  { name: 'whatsapp_number', label: 'WhatsApp Number', kind: 'tel' },
  { name: 'designation', label: 'Designation', kind: 'text' },
  { name: 'company', label: 'Company', kind: 'text' },
  { name: 'country', label: 'Country', kind: 'text' },
  { name: 'city', label: 'City', kind: 'text' },
  { name: 'state', label: 'State / region', kind: 'text' },
  { name: 'company_website', label: 'Company Website', kind: 'url', placeholder: 'example.com' },
  { name: 'industry', label: 'Industry', kind: 'text' },
  { name: 'company_size', label: 'Company Size', kind: 'select', options: COMPANY_SIZES },
  { name: 'revenue_amount', label: 'Revenue Amount', kind: 'decimal' },
  { name: 'revenue_currency', label: 'Revenue Currency', kind: 'text', placeholder: 'USD' },
  { name: 'revenue_period', label: 'Revenue Period', kind: 'select', options: REVENUE_PERIODS },
  { name: 'linkedin_url', label: 'LinkedIn URL', kind: 'url' },
  { name: 'facebook_url', label: 'Facebook URL', kind: 'url' },
  { name: 'instagram_url', label: 'Instagram URL', kind: 'url' },
  { name: 'x_url', label: 'X URL', kind: 'url' },
  { name: 'github_url', label: 'GitHub URL', kind: 'url' },
  { name: 'service_requested', label: 'Service Requested', kind: 'text' },
  { name: 'notes', label: 'Notes', kind: 'textarea' },
] as const;

const CLINIC_REVIEW_FIELDS: readonly ClinicReviewField[] = [
  { name: 'first_name', label: 'Legal first name', kind: 'text' },
  { name: 'last_name', label: 'Legal last name', kind: 'text' },
  { name: 'date_of_birth', label: 'Date of birth', kind: 'date' },
  { name: 'phone', label: 'Mobile phone', kind: 'tel' },
  { name: 'whatsapp_number', label: 'WhatsApp number', kind: 'tel' },
  { name: 'email', label: 'Email', kind: 'email' },
  { name: 'contact_method', label: 'Preferred contact method', kind: 'select' },
  {
    name: 'best_contact_time_id',
    label: 'Best time to contact',
    kind: 'select',
    lookupGroup: 'best_contact_time',
  },
  {
    name: 'preferred_language_id',
    label: 'Preferred language',
    kind: 'select',
    lookupGroup: 'preferred_language',
  },
  { name: 'okay_voicemail', label: 'Voicemail permission', kind: 'boolean' },
  { name: 'okay_sms', label: 'Care-related SMS consent', kind: 'boolean' },
  { name: 'lead_source_id', label: 'Lead source', kind: 'select', lookupGroup: 'lead_source' },
  { name: 'received_at', label: 'Received on', kind: 'datetime' },
  { name: 'service_interest_id', label: 'Service interest', kind: 'select' },
  {
    name: 'primary_concern_id',
    label: 'Primary concern',
    kind: 'select',
    lookupGroup: 'primary_concern',
  },
  { name: 'inquiry_summary', label: 'What is the patient hoping for?', kind: 'textarea' },
  {
    name: 'initial_lead_status_id',
    label: 'Initial intake status',
    kind: 'select',
    lookupGroup: 'initial_lead_status',
  },
  { name: 'assigned_owner_id', label: 'Assigned owner', kind: 'select' },
  { name: 'referrer_name', label: 'Referrer name', kind: 'text' },
  {
    name: 'referrer_role_id',
    label: 'Referrer role',
    kind: 'select',
    lookupGroup: 'referrer_role',
  },
  { name: 'referrer_organization', label: 'Referrer organization', kind: 'text' },
  { name: 'referrer_phone', label: 'Referrer phone', kind: 'tel' },
  { name: 'patient_referral_consent', label: 'Patient referral consent', kind: 'boolean' },
  {
    name: 'diagnosis_status_id',
    label: 'Diagnosis status',
    kind: 'select',
    lookupGroup: 'diagnosis_status',
  },
  {
    name: 'current_provider_status_id',
    label: 'Current mental health provider',
    kind: 'select',
    lookupGroup: 'current_provider_status',
  },
  {
    name: 'medication_trial_status_id',
    label: 'Prior medication trials',
    kind: 'select',
    lookupGroup: 'medication_trial_status',
  },
  {
    name: 'psychotherapy_status_id',
    label: 'Prior psychotherapy',
    kind: 'select',
    lookupGroup: 'psychotherapy_status',
  },
  {
    name: 'previous_tms_id',
    label: 'Previous TMS',
    kind: 'select',
    lookupGroup: 'previous_tms',
  },
  {
    name: 'insurance_status_id',
    label: 'Insurance status',
    kind: 'select',
    lookupGroup: 'insurance_status',
  },
  {
    name: 'implant_flag_id',
    label: 'Metal or implanted device concern',
    kind: 'select',
    lookupGroup: 'implant_flag',
  },
  {
    name: 'neurological_flag_id',
    label: 'Seizure / neurological history',
    kind: 'select',
    lookupGroup: 'neurological_flag',
  },
  { name: 'clinical_handoff_note', label: 'Clinical handoff note', kind: 'textarea' },
  { name: 'internal_note', label: 'Internal routing note', kind: 'textarea' },
] as const;

const reviewRevenueValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const values = ['revenue_amount', 'revenue_currency', 'revenue_period'].map((field) =>
    String(control.get(field)?.value || '').trim(),
  );
  return values.some(Boolean) && !values.every(Boolean) ? { revenueIncomplete: true } : null;
};

@Component({
  selector: 'app-lead-voice-input',
  imports: [ReactiveFormsModule],
  providers: [LeadVoiceRecordingService],
  templateUrl: './lead-voice-input.component.html',
  styleUrl: './lead-voice-input.component.css',
})
export class LeadVoiceInputComponent implements OnInit, OnDestroy {
  readonly mode = input<'general' | 'clinic'>('general');
  readonly clinicOptions = input<ClinicDropdownOptions | null>(null);
  readonly clinicAssignees = input<EligibleAssignee[]>([]);
  readonly canAssignClinicOwner = input(false);
  readonly applyDraft = output<LeadVoiceFormValues>();
  readonly applyClinicDraft = output<ClinicVoiceApplyValues>();
  readonly clinicExtractionStarted = output<void>();

  private readonly voice = inject(LeadVoiceService);
  private readonly recorder = inject(LeadVoiceRecordingService);
  private readonly destroyRef = inject(DestroyRef);
  private requestSubscription: Subscription | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private recordingStartedAt = 0;
  private operationId = 0;
  private recordedAudio: LeadVoiceRecording | null = null;

  protected readonly state = signal<VoiceState>('idle');
  protected readonly supported = signal(true);
  protected readonly elapsedSeconds = signal(0);
  protected readonly errorMessage = signal('');
  protected readonly transcript = signal('');
  protected readonly fieldErrors = signal<LeadVoiceFieldError[]>([]);
  protected readonly reviewWarnings = signal<string[]>([]);
  protected readonly clinicIssues = signal<ClinicVoiceIssue[]>([]);
  protected readonly clinicProvenance = signal<ClinicVoiceFieldProvenance[]>([]);
  protected readonly clinicConfirmations = signal<ClinicVoiceConfirmationRequired[]>([]);
  protected readonly activeClinicFields = signal<ClinicReviewField[]>([]);
  protected readonly reviewFields = REVIEW_FIELDS;
  protected readonly maxDuration = LEAD_VOICE_MAX_DURATION_SECONDS;
  protected readonly formattedTime = computed(
    () => `${this.formatSeconds(this.elapsedSeconds())} / ${this.formatSeconds(this.maxDuration)}`,
  );
  protected readonly reviewForm = new FormRecord<FormControl<string>>(
    {},
    { validators: reviewRevenueValidator },
  );
  protected readonly clinicReviewForm = new FormRecord<FormControl<ClinicReviewValue>>({});
  protected readonly clinicApplyForm = new FormRecord<FormControl<boolean>>({});

  constructor() {
    for (const field of REVIEW_FIELDS) {
      this.reviewForm.addControl(
        field.name,
        new FormControl('', {
          nonNullable: true,
          validators: this.validatorsFor(field.name),
        }),
      );
    }
    for (const field of CLINIC_REVIEW_FIELDS) {
      this.clinicReviewForm.addControl(
        field.name,
        new FormControl<ClinicReviewValue>(null, {
          validators: this.clinicValidatorsFor(field),
        }),
      );
      this.clinicApplyForm.addControl(field.name, new FormControl(false, { nonNullable: true }));
    }
  }

  ngOnInit(): void {
    this.supported.set(this.recorder.isSupported());
  }

  ngOnDestroy(): void {
    this.operationId += 1;
    this.stopTimer();
    this.requestSubscription?.unsubscribe();
    this.recorder.cancel();
  }

  protected async startRecording(): Promise<void> {
    const operationId = ++this.operationId;
    if (this.mode() === 'clinic') this.clinicExtractionStarted.emit();
    this.requestSubscription?.unsubscribe();
    this.recordedAudio = null;
    this.clearResult();
    this.errorMessage.set('');
    this.state.set('starting');
    try {
      await this.recorder.start();
      if (operationId !== this.operationId) {
        this.recorder.cancel();
        return;
      }
      this.recordingStartedAt = Date.now();
      this.elapsedSeconds.set(0);
      this.state.set('recording');
      this.timerId = setInterval(() => this.updateTimer(), 250);
    } catch (error: unknown) {
      if (operationId !== this.operationId) return;
      this.state.set('error');
      this.errorMessage.set(
        error instanceof LeadVoiceRecordingError
          ? error.message
          : 'The recording could not be started. Please try again.',
      );
    }
  }

  protected async stopRecording(): Promise<void> {
    if (this.state() !== 'recording') return;
    const operationId = this.operationId;
    this.stopTimer();
    this.state.set('processing');
    try {
      const recording = await this.recorder.stop();
      if (operationId !== this.operationId || this.state() !== 'processing') return;
      this.recordedAudio = recording;
      this.extract(recording);
    } catch (error: unknown) {
      if (operationId !== this.operationId) return;
      this.state.set('error');
      this.errorMessage.set(
        error instanceof LeadVoiceRecordingError
          ? error.message
          : 'The recording could not be completed. Please try again.',
      );
    }
  }

  protected cancel(): void {
    this.operationId += 1;
    this.stopTimer();
    this.requestSubscription?.unsubscribe();
    this.requestSubscription = null;
    this.recorder.cancel();
    if (this.state() === 'processing' && this.recordedAudio) {
      this.state.set('error');
      this.errorMessage.set('Processing was cancelled. Retry only when you are ready.');
      return;
    }
    this.recordedAudio = null;
    this.clearResult();
    this.errorMessage.set('');
    this.state.set('idle');
  }

  protected retryExtraction(): void {
    if (!this.recordedAudio || this.state() === 'processing') return;
    this.errorMessage.set('');
    this.state.set('processing');
    this.extract(this.recordedAudio);
  }

  protected canRetryExtraction(): boolean {
    return Boolean(this.recordedAudio);
  }

  protected reset(): void {
    this.cancel();
  }

  protected requestApply(): void {
    if (this.mode() === 'clinic') {
      this.requestClinicApply();
      return;
    }
    if (this.reviewForm.invalid) {
      this.reviewForm.markAllAsTouched();
      return;
    }
    const draft: LeadVoiceFormValues = {};
    for (const field of REVIEW_FIELDS) {
      const value = this.reviewForm.controls[field.name].value.trim();
      if (value) draft[field.name] = value;
    }
    this.applyDraft.emit(draft);
  }

  protected clinicFieldOptions(field: ClinicReviewField): ClinicReviewOption[] {
    if (field.kind === 'boolean') {
      return [
        { value: true, label: 'Yes' },
        { value: false, label: 'No' },
      ];
    }
    if (field.name === 'contact_method') {
      return [
        { value: 'phone_call', label: 'Phone call' },
        { value: 'text_message', label: 'Text message' },
        { value: 'email', label: 'Email' },
        { value: 'whatsapp', label: 'WhatsApp' },
      ];
    }
    if (field.name === 'service_interest_id') {
      return (this.clinicOptions()?.service_interest || []).map((option) => ({
        value: option.id,
        label: option.label,
      }));
    }
    if (field.name === 'assigned_owner_id') {
      return this.canAssignClinicOwner()
        ? this.clinicAssignees().map((option) => ({ value: option.id, label: option.label }))
        : [];
    }
    return field.lookupGroup
      ? (this.clinicOptions()?.[field.lookupGroup] || []).map((option) => ({
          value: option.id,
          label: option.label,
        }))
      : [];
  }

  protected clinicFieldError(field: ClinicReviewField): string {
    const control = this.clinicReviewForm.controls[field.name];
    if (!(control.dirty || control.touched) || !control.errors) return '';
    if (control.hasError('requiredForApply')) return 'Choose or enter a value before applying.';
    if (control.hasError('email')) return 'Enter a valid email address.';
    if (control.hasError('maxlength')) return 'This value is too long.';
    if (control.hasError('futureDate')) return 'Date of birth cannot be in the future.';
    return 'Check this value.';
  }

  protected clinicIssue(field: ClinicVoiceFieldName): ClinicVoiceIssue | undefined {
    return this.clinicIssues().find((issue) => issue.field === field);
  }

  protected clinicProvenanceFor(
    field: ClinicVoiceFieldName,
  ): ClinicVoiceFieldProvenance | undefined {
    return this.clinicProvenance().find((item) => item.field === field);
  }

  protected clinicConfirmation(
    field: ClinicVoiceFieldName,
  ): ClinicVoiceConfirmationRequired | undefined {
    return this.clinicConfirmations().find((item) => item.field === field);
  }

  protected clinicSelectionDisabled(field: ClinicReviewField): boolean {
    return field.name === 'assigned_owner_id' && !this.canAssignClinicOwner();
  }

  protected fieldError(field: LeadVoiceFieldName): string {
    const control = this.reviewForm.controls[field];
    const backendError = this.fieldErrors().find((error) => error.field === field)?.message;
    if (backendError && !control.dirty) return backendError;
    if (!(control.dirty || control.touched) || !control.errors) return '';
    if (control.hasError('email')) return 'Enter a valid email address.';
    if (control.hasError('url')) return 'Enter a valid domain or HTTP/HTTPS URL.';
    if (control.hasError('maxlength')) return 'This value is too long.';
    if (control.hasError('pattern')) {
      return field === 'revenue_currency'
        ? 'Use a three-letter ISO currency code.'
        : 'Use up to 16 digits and no more than 2 decimal places.';
    }
    return 'Check this value.';
  }

  protected labelValue(value: string): string {
    return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  protected errorFieldLabel(field: string): string {
    return (
      CLINIC_REVIEW_FIELDS.find((candidate) => candidate.name === field)?.label ||
      REVIEW_FIELDS.find((candidate) => candidate.name === field)?.label ||
      this.labelValue(field)
    );
  }

  private extract(recording: LeadVoiceRecording): void {
    this.requestSubscription?.unsubscribe();
    const request: Observable<LeadVoiceExtractResponse | ClinicLeadVoiceExtractResponse> =
      this.mode() === 'clinic'
        ? this.voice.extractClinic(recording, {
            referenceTimestamp: new Date().toISOString(),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
          })
        : this.voice.extract(recording);
    this.requestSubscription = request
      .pipe(
        finalize(() => (this.requestSubscription = null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          if ('mode' in response && response.mode === 'clinic') this.loadClinicReview(response);
          else this.loadReview(response as LeadVoiceExtractResponse);
        },
        error: (error: unknown) => {
          this.state.set('error');
          this.errorMessage.set(
            leadErrorDetails(
              error,
              `Unable to extract ${this.mode() === 'clinic' ? 'clinic ' : ''}lead details from this recording.`,
            ).message,
          );
        },
      });
  }

  private loadReview(response: LeadVoiceExtractResponse): void {
    const values: Record<string, string> = {};
    for (const field of REVIEW_FIELDS) {
      const value = response.extracted_fields[field.name];
      values[field.name] = value === null || value === undefined ? '' : String(value);
    }
    this.reviewForm.reset(values);
    this.reviewForm.markAsPristine();
    this.transcript.set(response.transcript);
    this.fieldErrors.set(response.field_errors);
    this.reviewWarnings.set(response.review_warnings);
    this.errorMessage.set('');
    this.state.set('review');
  }

  private loadClinicReview(response: ClinicLeadVoiceExtractResponse): void {
    const active: ClinicReviewField[] = [];
    const confirmations = new Map(response.confirmation_required.map((item) => [item.field, item]));
    const issues = new Map(response.unresolved_issues.map((item) => [item.field, item]));
    for (const field of CLINIC_REVIEW_FIELDS) {
      const extracted = response.extracted_fields[field.name];
      const confirmation = confirmations.get(field.name);
      const issue = issues.get(field.name);
      if (extracted === null && !confirmation && !issue) continue;
      active.push(field);
      let value: ClinicReviewValue = confirmation?.proposed_value ?? extracted;
      if (field.kind === 'datetime' && typeof value === 'string') {
        value = this.localDateTimeValue(value);
      }
      this.clinicReviewForm.controls[field.name].reset(value, { emitEvent: false });
      this.clinicReviewForm.controls[field.name].markAsPristine();
      this.clinicApplyForm.controls[field.name].reset(Boolean(extracted !== null && !issue), {
        emitEvent: false,
      });
      if (confirmation || issue || this.clinicSelectionDisabled(field)) {
        this.clinicApplyForm.controls[field.name].setValue(false, { emitEvent: false });
      }
    }
    this.activeClinicFields.set(active);
    this.transcript.set(response.transcript);
    this.clinicIssues.set(response.unresolved_issues);
    this.clinicProvenance.set(response.field_provenance);
    this.clinicConfirmations.set(response.confirmation_required);
    this.reviewWarnings.set(response.review_warnings);
    this.errorMessage.set('');
    this.state.set('review');
  }

  private clearResult(): void {
    this.transcript.set('');
    this.fieldErrors.set([]);
    this.reviewWarnings.set([]);
    this.clinicIssues.set([]);
    this.clinicProvenance.set([]);
    this.clinicConfirmations.set([]);
    this.activeClinicFields.set([]);
    this.reviewForm.reset();
    this.clinicReviewForm.reset();
    this.clinicApplyForm.reset();
  }

  private requestClinicApply(): void {
    const draft: ClinicVoiceApplyValues = {};
    let invalid = false;
    for (const field of this.activeClinicFields()) {
      if (!this.clinicApplyForm.controls[field.name].value) continue;
      if (this.clinicSelectionDisabled(field)) continue;
      const control = this.clinicReviewForm.controls[field.name];
      const currentErrors = { ...(control.errors || {}) };
      delete currentErrors['requiredForApply'];
      control.setErrors(Object.keys(currentErrors).length ? currentErrors : null);
      const value = control.value;
      if (value === null || (typeof value === 'string' && !value.trim())) {
        control.setErrors({ ...(control.errors || {}), requiredForApply: true });
        control.markAsTouched();
        invalid = true;
        continue;
      }
      control.updateValueAndValidity({ emitEvent: false });
      if (control.invalid) {
        control.markAsTouched();
        invalid = true;
        continue;
      }
      Object.assign(draft, {
        [field.name]: typeof value === 'string' ? value.trim() : value,
      });
    }
    if (invalid) return;
    this.applyClinicDraft.emit(draft);
  }

  private updateTimer(): void {
    if (this.state() !== 'recording') return;
    const elapsedMilliseconds = Date.now() - this.recordingStartedAt;
    this.elapsedSeconds.set(Math.min(this.maxDuration, Math.floor(elapsedMilliseconds / 1_000)));
    if (elapsedMilliseconds >= this.maxDuration * 1_000) void this.stopRecording();
  }

  private stopTimer(): void {
    if (this.timerId !== null) clearInterval(this.timerId);
    this.timerId = null;
  }

  private formatSeconds(value: number): string {
    const minutes = Math.floor(value / 60);
    const seconds = String(value % 60).padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  private validatorsFor(field: LeadVoiceFieldName): ValidatorFn[] {
    const maxLengths: Partial<Record<LeadVoiceFieldName, number>> = {
      first_name: 120,
      last_name: 120,
      designation: 160,
      company: 200,
      phone: 80,
      whatsapp_number: 32,
      city: 120,
      state: 120,
      industry: 160,
      service_requested: 200,
      notes: 10_000,
      company_website: 2_048,
      linkedin_url: 2_048,
      facebook_url: 2_048,
      instagram_url: 2_048,
      x_url: 2_048,
      github_url: 2_048,
    };
    const validators: ValidatorFn[] = [];
    const maxLength = maxLengths[field];
    if (maxLength) validators.push(Validators.maxLength(maxLength));
    if (field === 'email') validators.push(Validators.email);
    if (field.endsWith('_url') || field === 'company_website') {
      validators.push(optionalLeadUrlValidator);
    }
    if (field === 'revenue_amount') {
      validators.push(Validators.pattern(/^\d{1,16}(\.\d{1,2})?$/));
    }
    if (field === 'revenue_currency') validators.push(Validators.pattern(/^[A-Za-z]{3}$/));
    return validators;
  }

  private clinicValidatorsFor(field: ClinicReviewField): ValidatorFn[] {
    const maxLengths: Partial<Record<ClinicVoiceFieldName, number>> = {
      first_name: 120,
      last_name: 120,
      phone: 80,
      whatsapp_number: 32,
      inquiry_summary: 10_000,
      referrer_name: 200,
      referrer_organization: 200,
      referrer_phone: 80,
      clinical_handoff_note: 10_000,
      internal_note: 10_000,
    };
    const validators: ValidatorFn[] = [];
    const maxLength = maxLengths[field.name];
    if (maxLength) validators.push(Validators.maxLength(maxLength));
    if (field.name === 'email') validators.push(Validators.email);
    if (field.name === 'date_of_birth') {
      validators.push((control: AbstractControl): ValidationErrors | null => {
        const value = control.value;
        return typeof value === 'string' && value > this.localDateValue()
          ? { futureDate: true }
          : null;
      });
    }
    return validators;
  }

  private localDateTimeValue(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }

  private localDateValue(value: Date = new Date()): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
