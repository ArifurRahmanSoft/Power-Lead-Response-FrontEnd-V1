import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnChanges,
  OnInit,
  SimpleChanges,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, switchMap, tap } from 'rxjs';

import { PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import { apiProblemCode } from '../../../../core/utils/api-problem';
import { ZonedDateTimeOccurrence, zonedDateTimeToIso } from '../../../../core/utils/timezone';
import {
  ClinicContactMethod,
  ClinicDropdownOptions,
  ClinicFollowUpPriority,
  ClinicImmediateAction,
  ClinicImmediateActionSummary,
  ClinicLead,
  ClinicLeadCreateRequest,
  ClinicLeadCreateResponse,
  ClinicLeadFields,
  ClinicLeadUpdateFields,
  ClinicLookupGroup,
  ClinicLookupOption,
  ClinicLookupSelection,
  ClinicServiceOption,
  EligibleAssignee,
} from '../../models/clinic-intake.models';
import { PendingTaskDisposition } from '../../models/lead.models';
import { ClinicVoiceApplyValues, ClinicVoiceFieldName } from '../../models/lead-voice.models';
import { ClinicIntakeService } from '../../services/clinic-intake.service';
import { leadErrorDetails } from '../../services/lead-errors';
import { LeadVoiceInputComponent } from '../lead-voice-input/lead-voice-input.component';

const REFERRAL_SOURCE_CODES = new Set([
  'provider_referral',
  'therapist_referral',
  'facility_hospital',
]);

const LOOKUP_FIELD_MAP: Record<ClinicLookupGroup, keyof ClinicLead['intake']> = {
  best_contact_time: 'best_contact_time',
  preferred_language: 'preferred_language',
  lead_source: 'lead_source',
  primary_concern: 'primary_concern',
  initial_lead_status: 'initial_lead_status',
  referrer_role: 'referrer_role',
  diagnosis_status: 'diagnosis_status',
  current_provider_status: 'current_provider_status',
  medication_trial_status: 'medication_trial_status',
  psychotherapy_status: 'psychotherapy_status',
  previous_tms: 'previous_tms',
  insurance_status: 'insurance_status',
  implant_flag: 'implant_flag',
  neurological_flag: 'neurological_flag',
  safety_flag: 'safety_flag',
  next_action: 'next_action',
};

const VOICE_LOOKUP_GROUPS: Partial<Record<ClinicVoiceFieldName, ClinicLookupGroup>> = {
  best_contact_time_id: 'best_contact_time',
  preferred_language_id: 'preferred_language',
  lead_source_id: 'lead_source',
  primary_concern_id: 'primary_concern',
  initial_lead_status_id: 'initial_lead_status',
  referrer_role_id: 'referrer_role',
  diagnosis_status_id: 'diagnosis_status',
  current_provider_status_id: 'current_provider_status',
  medication_trial_status_id: 'medication_trial_status',
  psychotherapy_status_id: 'psychotherapy_status',
  previous_tms_id: 'previous_tms',
  insurance_status_id: 'insurance_status',
  implant_flag_id: 'implant_flag',
  neurological_flag_id: 'neurological_flag',
};

const VOICE_FIELD_LABELS: Record<ClinicVoiceFieldName, string> = {
  first_name: 'Legal first name',
  last_name: 'Legal last name',
  date_of_birth: 'Date of birth',
  phone: 'Mobile phone',
  whatsapp_number: 'WhatsApp number',
  email: 'Email',
  contact_method: 'Preferred contact method',
  best_contact_time_id: 'Best time to contact',
  preferred_language_id: 'Preferred language',
  okay_voicemail: 'Voicemail permission',
  okay_sms: 'Care-related SMS consent',
  lead_source_id: 'Lead source',
  received_at: 'Received on',
  service_interest_id: 'Service interest',
  primary_concern_id: 'Primary concern',
  inquiry_summary: 'What the patient is hoping for',
  initial_lead_status_id: 'Initial intake status',
  assigned_owner_id: 'Assigned owner',
  referrer_name: 'Referrer name',
  referrer_role_id: 'Referrer role',
  referrer_organization: 'Referrer organization',
  referrer_phone: 'Referrer phone',
  patient_referral_consent: 'Patient referral consent',
  diagnosis_status_id: 'Diagnosis status',
  current_provider_status_id: 'Current mental health provider',
  medication_trial_status_id: 'Prior medication trials',
  psychotherapy_status_id: 'Prior psychotherapy',
  previous_tms_id: 'Previous TMS',
  insurance_status_id: 'Insurance status',
  implant_flag_id: 'Metal or implanted device concern',
  neurological_flag_id: 'Seizure / neurological history',
  clinical_handoff_note: 'Clinical handoff note',
  internal_note: 'Internal routing note',
};

const REFERRAL_VOICE_FIELDS = new Set<ClinicVoiceFieldName>([
  'referrer_name',
  'referrer_role_id',
  'referrer_organization',
  'referrer_phone',
  'patient_referral_consent',
]);

const CLINICAL_REVIEW_VOICE_FIELDS = new Set<ClinicVoiceFieldName>([
  'implant_flag_id',
  'neurological_flag_id',
  'clinical_handoff_note',
]);

interface ClinicVoiceConflict {
  field: ClinicVoiceFieldName;
  label: string;
  current: string;
  proposed: string;
  note: string;
}

interface FrozenClinicSubmission {
  key: string;
  payload: ClinicLeadCreateRequest;
}

interface ClinicCreateSuccess {
  lead: ClinicLead;
  action: ClinicImmediateActionSummary;
  idempotentReplay: boolean;
  message: string;
}

function localDateTimeValue(value: string | Date = new Date()): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function awareDateTime(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

function normalizedIso(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

function localDateValue(value: Date = new Date()): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateNotFuture(control: AbstractControl): { futureDate: true } | null {
  const value = control.value;
  return typeof value === 'string' && value && value > localDateValue()
    ? { futureDate: true }
    : null;
}

@Component({
  selector: 'app-clinic-lead-form',
  imports: [ReactiveFormsModule, RouterLink, LeadVoiceInputComponent],
  templateUrl: './clinic-lead-form.component.html',
  styleUrl: './clinic-lead-form.component.css',
})
export class ClinicLeadFormComponent implements OnInit, OnChanges {
  readonly clinicLead = input<ClinicLead | null>(null);
  readonly saved = output<ClinicLead>();
  readonly cancelled = output<void>();

  private readonly clinic = inject(ClinicIntakeService);
  private readonly auth = inject(AuthService);
  protected readonly workspaceTimezone = inject(WorkspaceTimezoneService);
  private readonly destroyRef = inject(DestroyRef);
  private baseline: ClinicLeadFields | null = null;
  private frozenSubmission: FrozenClinicSubmission | null = null;
  private voiceBaseline: Partial<Record<ClinicVoiceFieldName, unknown>> = {};
  private pendingVoiceCurrentValues: Partial<Record<ClinicVoiceFieldName, unknown>> = {};
  private readonly clinicalReviewFlags =
    viewChild<ElementRef<HTMLDetailsElement>>('clinicalReviewFlags');

  protected readonly loadingOptions = signal(true);
  protected readonly optionsError = signal('');
  protected readonly options = signal<ClinicDropdownOptions | null>(null);
  protected readonly loadingAssignees = signal(false);
  protected readonly assigneeError = signal('');
  protected readonly assignees = signal<EligibleAssignee[]>([]);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected readonly stale = signal(false);
  protected readonly conflictReview = signal('');
  protected readonly reviewingConflict = signal(false);
  protected readonly serverFieldErrors = signal<Record<string, string>>({});
  protected readonly duplicateLead = signal<{ id: string; tracking_id: string } | null>(null);
  protected readonly savedRecordId = signal<string | null>(null);
  protected readonly uncertainSubmission = signal(false);
  protected readonly createSuccess = signal<ClinicCreateSuccess | null>(null);
  protected readonly clinicVoiceConflicts = signal<ClinicVoiceConflict[]>([]);
  protected readonly pendingClinicVoicePatch = signal<ClinicVoiceApplyValues | null>(null);
  protected readonly clinicVoiceNotice = signal('');
  protected readonly timezoneLabel =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'local browser time';
  protected readonly configuredSchedulingTimezone = computed(
    () => this.workspaceTimezone.timezone() || '',
  );
  protected readonly schedulingOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly selectedSchedulingOffset = signal<string | null>(null);
  protected readonly schedulingTimeError = signal('');
  protected readonly timezoneReviewRequired = signal(false);
  private draftTimezone = '';
  protected readonly maxDate = localDateValue();
  protected readonly editing = computed(() => Boolean(this.clinicLead()));
  protected readonly missingRequiredOptions = computed(() => {
    const options = this.options();
    if (!options) return [] as string[];
    const required: Array<[ClinicLookupGroup, string]> = [
      ['lead_source', 'lead sources'],
      ['primary_concern', 'primary concerns'],
      ['initial_lead_status', 'initial intake statuses'],
    ];
    return required
      .filter(([group]) => !this.lookupOptions(group).length)
      .map(([, label]) => label);
  });
  protected readonly configurationReady = computed(
    () =>
      Boolean(this.options()) &&
      this.missingRequiredOptions().length === 0 &&
      this.serviceOptions().length > 0 &&
      (!this.canAssign() || this.assignees().length > 0 || Boolean(this.clinicLead())),
  );

  protected readonly form = new FormGroup({
    first_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    last_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(80)],
    }),
    whatsapp_number: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(32)],
    }),
    date_of_birth: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, dateNotFuture],
    }),
    contact_method: new FormControl<ClinicContactMethod>('phone_call', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    best_contact_time_id: new FormControl<number | null>(null),
    preferred_language_id: new FormControl<number | null>(null),
    okay_voicemail: new FormControl(false, { nonNullable: true }),
    okay_sms: new FormControl(false, { nonNullable: true }),
    lead_source_id: new FormControl<number | null>(null, { validators: [Validators.required] }),
    received_at: new FormControl(localDateTimeValue(), {
      nonNullable: true,
      validators: [Validators.required],
    }),
    service_interest_id: new FormControl<number | null>(null, {
      validators: [Validators.required],
    }),
    primary_concern_id: new FormControl<number | null>(null, { validators: [Validators.required] }),
    inquiry_summary: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10000)],
    }),
    initial_lead_status_id: new FormControl<number | null>(null, {
      validators: [Validators.required],
    }),
    assigned_owner_id: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    assignment_reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
    pending_task_disposition: new FormControl<PendingTaskDisposition>('transfer', {
      nonNullable: true,
    }),
    referrer_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(200)],
    }),
    referrer_role_id: new FormControl<number | null>(null),
    referrer_organization: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(200)],
    }),
    referrer_phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(80)],
    }),
    patient_referral_consent: new FormControl(false, { nonNullable: true }),
    diagnosis_status_id: new FormControl<number | null>(null),
    current_provider_status_id: new FormControl<number | null>(null),
    medication_trial_status_id: new FormControl<number | null>(null),
    psychotherapy_status_id: new FormControl<number | null>(null),
    previous_tms_id: new FormControl<number | null>(null),
    insurance_status_id: new FormControl<number | null>(null),
    implant_flag_id: new FormControl<number | null>(null),
    neurological_flag_id: new FormControl<number | null>(null),
    clinical_handoff_note: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10000)],
    }),
    internal_note: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10000)],
    }),
    immediate_action_type: new FormControl<'none' | 'follow_up' | 'appointment'>('none', {
      nonNullable: true,
    }),
    scheduling_timezone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(100)],
    }),
    follow_up_date: new FormControl('', { nonNullable: true }),
    follow_up_time: new FormControl('', { nonNullable: true }),
    follow_up_assigned_user_id: new FormControl('', { nonNullable: true }),
    follow_up_contact_method: new FormControl<ClinicContactMethod>('phone_call', {
      nonNullable: true,
    }),
    follow_up_purpose: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(200)],
    }),
    follow_up_remarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10000)],
    }),
    follow_up_priority: new FormControl<ClinicFollowUpPriority>('normal', {
      nonNullable: true,
    }),
    appointment_date: new FormControl('', { nonNullable: true }),
    appointment_time: new FormControl('', { nonNullable: true }),
    appointment_duration_minutes: new FormControl<number | null>(null, [
      Validators.min(5),
      Validators.max(1440),
    ]),
    appointment_service_id: new FormControl<number | null>(null),
    appointment_responsible_user_id: new FormControl('', { nonNullable: true }),
    appointment_remarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10000)],
    }),
  });

  constructor() {
    effect(() => {
      this.workspaceTimezone.revision();
      const timezone = this.workspaceTimezone.timezone() || '';
      const actionType = this.form.controls.immediate_action_type.value;
      if (actionType !== 'none' && this.draftTimezone && timezone !== this.draftTimezone) {
        this.timezoneReviewRequired.set(true);
      }
      this.form.controls.scheduling_timezone.setValue(timezone, { emitEvent: false });
    });
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.clearServerFieldErrors();
      this.conflictReview.set('');
      this.duplicateLead.set(null);
    });
    this.form.controls.contact_method.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncConditionalValidators());
    this.form.controls.lead_source_id.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (!this.isReferralSource()) this.clearReferralFields();
        this.syncConditionalValidators();
      });
    this.form.controls.assigned_owner_id.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncConditionalValidators());
    this.form.controls.immediate_action_type.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.draftTimezone = this.workspaceTimezone.timezone() || '';
        this.timezoneReviewRequired.set(false);
        this.clearSchedulingDisambiguation();
        this.prefillImmediateActionBranch();
        this.syncImmediateActionValidators();
      });
    const schedulingControls = [
      this.form.controls.follow_up_date,
      this.form.controls.follow_up_time,
      this.form.controls.appointment_date,
      this.form.controls.appointment_time,
    ];
    for (const control of schedulingControls) {
      control.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.clearSchedulingDisambiguation());
    }
  }

  ngOnInit(): void {
    this.loadContext();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clinicLead']) this.populate(this.clinicLead());
  }

  protected loadContext(): void {
    if (!this.editing() && !this.canCreateClinicLead()) {
      this.loadingOptions.set(false);
      this.optionsError.set(
        'Creating a clinic lead requires both create and assignment permission.',
      );
      return;
    }
    this.loadingOptions.set(true);
    this.optionsError.set('');
    this.clinic
      .getDropdownOptions()
      .pipe(
        finalize(() => this.loadingOptions.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.options.set(data);
          this.syncConditionalValidators();
        },
        error: (error: unknown) => {
          const details = leadErrorDetails(
            error,
            'Clinic form options could not be loaded. Nothing has been changed.',
          );
          this.optionsError.set(details.message);
        },
      });
    if (this.canAssign()) this.loadAssignees();
    else {
      this.assignees.set([]);
      this.syncOwnerControl();
    }
  }

  protected loadAssignees(): void {
    if (!this.canAssign() || this.loadingAssignees()) return;
    this.loadingAssignees.set(true);
    this.assigneeError.set('');
    this.clinic
      .getEligibleAssignees()
      .pipe(
        finalize(() => this.loadingAssignees.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.assignees.set(data);
          this.prefillLeadOwner();
          this.prefillImmediateActionBranch();
          this.syncOwnerControl();
        },
        error: (error: unknown) => {
          this.assigneeError.set(
            leadErrorDetails(error, 'Eligible owners could not be loaded.').message,
          );
        },
      });
  }

  protected submit(): void {
    if (
      this.saving() ||
      this.savedRecordId() ||
      this.uncertainSubmission() ||
      !this.configurationReady()
    ) {
      return;
    }
    this.syncConditionalValidators();
    this.syncImmediateActionValidators();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.message.set('Review the highlighted fields before saving.');
      return;
    }
    const fields = this.leadFieldsPayload();
    const current = this.clinicLead();
    if (current) {
      const changes = this.changedFields(fields);
      if (!Object.keys(changes).length) {
        this.message.set('No clinic intake changes to save.');
        return;
      }
      this.submitUpdate(current, changes);
      return;
    }
    if (this.form.controls.immediate_action_type.value !== 'none' && !this.canCreateAction()) {
      this.message.set('Creating an immediate action requires leads.update permission.');
      return;
    }
    if (
      this.form.controls.immediate_action_type.value !== 'none' &&
      !this.workspaceTimezone.configured()
    ) {
      this.message.set(
        this.workspaceTimezone.status() === 'error'
          ? 'The clinic timezone could not be verified. Your entries are preserved; retry after it loads.'
          : 'A clinic timezone must be configured before creating a follow-up or appointment. You can still save this Lead with no immediate action.',
      );
      return;
    }
    if (this.timezoneReviewRequired()) {
      this.message.set(
        'The clinic timezone changed while this draft was open. Review the date and time in the new timezone, then confirm the review.',
      );
      return;
    }
    const immediateAction = this.immediateActionPayload();
    if (!immediateAction) {
      this.form.markAllAsTouched();
      this.message.set('Review the highlighted immediate action fields before saving.');
      return;
    }
    const payload = { ...fields, immediate_action: immediateAction };
    const frozenPayload = Object.freeze(
      JSON.parse(JSON.stringify(payload)) as ClinicLeadCreateRequest,
    );
    this.frozenSubmission = { key: this.newIdempotencyKey(), payload: frozenPayload };
    this.runCreateSubmission(this.frozenSubmission);
  }

  protected retrySameSubmission(): void {
    if (!this.uncertainSubmission() || !this.frozenSubmission || this.saving()) return;
    this.runCreateSubmission(this.frozenSubmission);
  }

  protected resetAfterSuccess(): void {
    if (!this.createSuccess()) return;
    this.createSuccess.set(null);
    this.savedRecordId.set(null);
    this.message.set('');
    this.populate(null);
    this.unlockForm();
    this.prefillLeadOwner();
  }

  protected requestCancel(): void {
    if (
      this.uncertainSubmission() &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'This submission has an unresolved outcome. Leaving will discard the retry option, but it will not cancel any Lead the server may have created. Leave anyway?',
      )
    ) {
      return;
    }
    this.cancelled.emit();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnresolvedDiscard(event: BeforeUnloadEvent): void {
    if (!this.uncertainSubmission() && !this.saving()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  @HostListener('document:click', ['$event'])
  protected warnBeforeUnresolvedLink(event: MouseEvent): void {
    if (!this.uncertainSubmission() && !this.saving()) return;
    const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!target || typeof window === 'undefined') return;
    if (
      !window.confirm(
        'This Lead submission has not been resolved. Leaving may discard the safe retry option. Leave anyway?',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  protected canCreateAction(): boolean {
    return this.auth.hasPermission(PERMISSIONS.leadsUpdate);
  }

  protected canViewLeads(): boolean {
    return this.auth.hasPermission(PERMISSIONS.leadsView);
  }

  protected canManageTimezone(): boolean {
    return this.auth.hasPermission(PERMISSIONS.tenantSettingsManage);
  }

  protected confirmTimezoneReview(): void {
    this.draftTimezone = this.workspaceTimezone.timezone() || '';
    this.form.controls.scheduling_timezone.setValue(this.draftTimezone, { emitEvent: false });
    this.timezoneReviewRequired.set(false);
    this.clearSchedulingDisambiguation();
    this.message.set('');
  }

  protected chooseSchedulingOffset(offset: string): void {
    this.selectedSchedulingOffset.set(offset);
    this.schedulingTimeError.set('');
  }

  protected formatActionTime(value: string | null): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const timezone = this.form.controls.scheduling_timezone.value || undefined;
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        ...(timezone ? { timeZone: timezone } : {}),
      }).format(date);
    } catch {
      return date.toLocaleString();
    }
  }

  protected appointmentEndPreview(): string {
    const value = this.form.getRawValue();
    if (
      value.immediate_action_type !== 'appointment' ||
      !value.scheduling_timezone ||
      !value.appointment_duration_minutes
    ) {
      return '';
    }
    const conversion = zonedDateTimeToIso(
      value.appointment_date,
      value.appointment_time,
      value.scheduling_timezone,
      this.selectedSchedulingOffset(),
    );
    if (!conversion.iso || conversion.error) return '';
    return this.formatActionTime(
      new Date(
        new Date(conversion.iso).getTime() + value.appointment_duration_minutes * 60_000,
      ).toISOString(),
    );
  }

  private submitUpdate(current: ClinicLead, changes: ClinicLeadUpdateFields): void {
    this.saving.set(true);
    this.message.set('');
    this.stale.set(false);
    let committedId: string | null = null;
    this.clinic
      .update(current.id, { row_version: current.row_version, ...changes })
      .pipe(
        tap(({ data }) => {
          committedId = data.id;
          this.savedRecordId.set(data.id);
        }),
        switchMap(({ data }) => this.clinic.get(data.id)),
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => this.saved.emit(data),
        error: (error: unknown) => {
          if (committedId) {
            this.message.set(
              'The lead was saved, but the persisted record could not be reloaded. Do not submit again; open the saved lead to verify it.',
            );
            return;
          }
          this.handleError(error);
        },
      });
  }

  protected reviewConflict(): void {
    const current = this.clinicLead();
    if (!current || this.reviewingConflict()) return;
    this.reviewingConflict.set(true);
    this.clinic
      .get(current.id)
      .pipe(
        finalize(() => this.reviewingConflict.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.baseline = this.payloadFromRecord(data);
          Object.assign(current, data);
          this.stale.set(false);
          this.conflictReview.set(
            `Latest version ${data.row_version} loaded for comparison. Your unsaved entries are unchanged; review them before saving again.`,
          );
        },
        error: (error: unknown) =>
          this.message.set(
            leadErrorDetails(error, 'Unable to load the latest clinic intake.').message,
          ),
      });
  }

  protected canAssign(): boolean {
    return this.auth.hasPermission(PERMISSIONS.leadsAssign);
  }

  protected canCreateClinicLead(): boolean {
    return (
      this.auth.hasPermission(PERMISSIONS.leadsCreate) &&
      this.auth.hasPermission(PERMISSIONS.leadsAssign)
    );
  }

  protected canUseClinicVoice(): boolean {
    return !this.editing() && this.auth.hasPermission(PERMISSIONS.leadsCreate);
  }

  protected captureClinicVoiceBaseline(): void {
    const raw = this.form.getRawValue();
    this.voiceBaseline = {};
    for (const field of Object.keys(VOICE_FIELD_LABELS) as ClinicVoiceFieldName[]) {
      this.voiceBaseline[field] = raw[field as keyof typeof raw];
    }
    this.pendingClinicVoicePatch.set(null);
    this.clinicVoiceConflicts.set([]);
    this.clinicVoiceNotice.set('');
  }

  protected requestClinicVoiceApply(patch: ClinicVoiceApplyValues): void {
    const permittedPatch = { ...patch };
    if (!this.canAssign()) delete permittedPatch.assigned_owner_id;
    const conflicts: ClinicVoiceConflict[] = [];
    for (const [field, proposed] of Object.entries(permittedPatch) as Array<
      [ClinicVoiceFieldName, string | number | boolean]
    >) {
      const control = this.form.get(field);
      if (!control) continue;
      const current = control.value;
      const changedWhileProcessing =
        Object.prototype.hasOwnProperty.call(this.voiceBaseline, field) &&
        this.voiceBaseline[field] !== current;
      const overwritesExisting = !this.isVoiceBlank(current, control) && current !== proposed;
      let consequence = '';
      if (
        field === 'lead_source_id' &&
        typeof proposed === 'number' &&
        !this.isReferralSourceId(proposed) &&
        this.hasReferralData()
      ) {
        consequence =
          'Applying this non-referral source will clear the existing referral fields and referral consent.';
      }
      if (changedWhileProcessing || overwritesExisting || consequence) {
        conflicts.push({
          field,
          label: VOICE_FIELD_LABELS[field],
          current: this.voiceValueLabel(field, current),
          proposed: this.voiceValueLabel(field, proposed),
          note:
            consequence ||
            (changedWhileProcessing
              ? 'This field changed after recording started.'
              : 'This field already contains a different value.'),
        });
      }
    }
    if (conflicts.length) {
      this.pendingVoiceCurrentValues = {};
      for (const field of Object.keys(permittedPatch) as ClinicVoiceFieldName[]) {
        this.pendingVoiceCurrentValues[field] = this.form.get(field)?.value;
      }
      this.pendingClinicVoicePatch.set(permittedPatch);
      this.clinicVoiceConflicts.set(conflicts);
      this.clinicVoiceNotice.set('');
      return;
    }
    this.commitClinicVoicePatch(permittedPatch);
  }

  protected cancelClinicVoiceApply(): void {
    this.pendingVoiceCurrentValues = {};
    this.pendingClinicVoicePatch.set(null);
    this.clinicVoiceConflicts.set([]);
  }

  protected applyNonConflictingClinicVoiceFields(): void {
    const patch = this.pendingClinicVoicePatch();
    if (!patch) return;
    const conflicts = new Set(this.clinicVoiceConflicts().map((item) => item.field));
    const safePatch: ClinicVoiceApplyValues = {};
    for (const [field, value] of Object.entries(patch) as Array<
      [ClinicVoiceFieldName, string | number | boolean]
    >) {
      const current = this.form.get(field)?.value;
      if (!conflicts.has(field) && current === this.pendingVoiceCurrentValues[field]) {
        Object.assign(safePatch, { [field]: value });
      }
    }
    this.commitClinicVoicePatch(safePatch);
  }

  protected confirmClinicVoiceOverwrite(): void {
    const patch = this.pendingClinicVoicePatch();
    if (!patch) return;
    const changedSincePrompt = (
      Object.entries(patch) as Array<[ClinicVoiceFieldName, string | number | boolean]>
    ).some(
      ([field, proposed]) =>
        this.form.get(field)?.value !== this.pendingVoiceCurrentValues[field] &&
        this.form.get(field)?.value !== proposed,
    );
    if (changedSincePrompt) {
      this.requestClinicVoiceApply(patch);
      return;
    }
    this.commitClinicVoicePatch(patch);
  }

  protected isReferralSource(): boolean {
    const selected = this.form.controls.lead_source_id.value;
    const active = this.options()?.lead_source.find((option) => option.id === selected);
    const historical = this.clinicLead()?.intake.lead_source;
    const code = active?.code || (historical?.id === selected ? historical.code : undefined);
    return Boolean(code && REFERRAL_SOURCE_CODES.has(code));
  }

  protected assignmentChanged(): boolean {
    const current = this.clinicLead();
    return Boolean(
      current && this.form.controls.assigned_owner_id.value !== current.assigned_owner_id,
    );
  }

  protected lookupOptions(
    group: ClinicLookupGroup,
  ): Array<ClinicLookupOption & { historical?: boolean }> {
    const available: Array<ClinicLookupOption & { historical?: boolean }> = [
      ...(this.options()?.[group] || []),
    ];
    const historical = this.historicalLookup(group);
    if (historical && !historical.is_active) {
      const existingIndex = available.findIndex((item) => item.id === historical.id);
      if (existingIndex >= 0) available.splice(existingIndex, 1);
      available.unshift({
        id: historical.id,
        code: historical.code,
        label: `${historical.label} (inactive)`,
        historical: true,
      });
    }
    return available;
  }

  protected serviceOptions(): Array<ClinicServiceOption & { historical?: boolean }> {
    const available: Array<ClinicServiceOption & { historical?: boolean }> = [
      ...(this.options()?.service_interest || []),
    ];
    const historical = this.clinicLead()?.intake.service_interest;
    if (historical && !historical.is_active) {
      const existingIndex = available.findIndex((item) => item.id === historical.id);
      if (existingIndex >= 0) available.splice(existingIndex, 1);
      available.unshift({
        id: historical.id,
        label: `${historical.label} (inactive)`,
        historical: true,
      });
    }
    return available;
  }

  protected ownerLabel(ownerId: string): string {
    return this.assignees().find((assignee) => assignee.id === ownerId)?.label || ownerId;
  }

  protected enteredByLabel(): string {
    return this.clinicLead()?.intake.entered_by_user_id || 'Set by the server when created';
  }

  protected historicalSelectionLabel(selection: ClinicLookupSelection | null): string {
    return selection?.label || 'Not recorded';
  }

  protected hasAssignee(ownerId: string): boolean {
    return this.assignees().some((assignee) => assignee.id === ownerId);
  }

  protected fieldError(name: keyof typeof this.form.controls): string {
    const control = this.form.controls[name];
    const server = this.serverFieldErrors()[name];
    if (server) return server;
    if (!(control.touched || control.dirty) || !control.errors) return '';
    const label = String(name).replace(/_id$/, '').replace(/_/g, ' ');
    if (control.hasError('required')) return `${label} is required.`;
    if (control.hasError('email')) return 'Enter a valid email address.';
    if (control.hasError('futureDate')) return 'Date of birth cannot be in the future.';
    if (control.hasError('maxlength')) return `${label} is too long.`;
    if (control.hasError('timezone')) return String(control.getError('timezone'));
    return 'Check this value.';
  }

  private populate(record: ClinicLead | null): void {
    if (!record) {
      this.baseline = null;
      this.form.reset(
        {
          contact_method: 'phone_call',
          received_at: localDateTimeValue(),
          okay_voicemail: false,
          okay_sms: false,
          patient_referral_consent: false,
          pending_task_disposition: 'transfer',
          immediate_action_type: 'none',
          scheduling_timezone: this.configuredSchedulingTimezone(),
          follow_up_contact_method: 'phone_call',
          follow_up_priority: 'normal',
        },
        { emitEvent: false },
      );
      this.frozenSubmission = null;
      this.uncertainSubmission.set(false);
      this.createSuccess.set(null);
      this.syncConditionalValidators();
      this.syncImmediateActionValidators();
      return;
    }
    const intake = record.intake;
    this.form.reset(
      {
        first_name: record.first_name,
        last_name: record.last_name,
        email: record.email || '',
        phone: record.phone,
        whatsapp_number: record.whatsapp_number || '',
        date_of_birth: intake.date_of_birth,
        contact_method: intake.contact_method,
        best_contact_time_id: intake.best_contact_time?.id || null,
        preferred_language_id: intake.preferred_language?.id || null,
        okay_voicemail: intake.okay_voicemail,
        okay_sms: intake.okay_sms,
        lead_source_id: intake.lead_source.id,
        received_at: localDateTimeValue(intake.received_at),
        service_interest_id: intake.service_interest.id,
        primary_concern_id: intake.primary_concern.id,
        inquiry_summary: intake.inquiry_summary || '',
        initial_lead_status_id: intake.initial_lead_status.id,
        assigned_owner_id: record.assigned_owner_id,
        assignment_reason: '',
        pending_task_disposition: 'transfer',
        referrer_name: intake.referrer_name || '',
        referrer_role_id: intake.referrer_role?.id || null,
        referrer_organization: intake.referrer_organization || '',
        referrer_phone: intake.referrer_phone || '',
        patient_referral_consent: intake.patient_referral_consent,
        diagnosis_status_id: intake.diagnosis_status?.id || null,
        current_provider_status_id: intake.current_provider_status?.id || null,
        medication_trial_status_id: intake.medication_trial_status?.id || null,
        psychotherapy_status_id: intake.psychotherapy_status?.id || null,
        previous_tms_id: intake.previous_tms?.id || null,
        insurance_status_id: intake.insurance_status?.id || null,
        implant_flag_id: intake.implant_flag?.id || null,
        neurological_flag_id: intake.neurological_flag?.id || null,
        clinical_handoff_note: intake.clinical_handoff_note || '',
        internal_note: intake.internal_note || '',
        immediate_action_type: 'none',
        scheduling_timezone: this.configuredSchedulingTimezone(),
        follow_up_contact_method: 'phone_call',
        follow_up_priority: 'normal',
      },
      { emitEvent: false },
    );
    this.baseline = this.payloadFromRecord(record);
    this.syncConditionalValidators();
    this.syncImmediateActionValidators();
    this.syncOwnerControl();
  }

  private syncOwnerControl(): void {
    const owner = this.form.controls.assigned_owner_id;
    if (this.editing() && !this.canAssign()) owner.disable({ emitEvent: false });
    else owner.enable({ emitEvent: false });
  }

  private syncConditionalValidators(): void {
    const whatsapp = this.form.controls.whatsapp_number;
    whatsapp.setValidators([
      ...(this.form.controls.contact_method.value === 'whatsapp' ? [Validators.required] : []),
      Validators.maxLength(32),
    ]);
    whatsapp.updateValueAndValidity({ emitEvent: false });
    const email = this.form.controls.email;
    email.setValidators([
      ...(this.form.controls.contact_method.value === 'email' ? [Validators.required] : []),
      Validators.email,
    ]);
    email.updateValueAndValidity({ emitEvent: false });
    const referrer = this.form.controls.referrer_name;
    referrer.setValidators([
      ...(this.isReferralSource() ? [Validators.required] : []),
      Validators.maxLength(200),
    ]);
    referrer.updateValueAndValidity({ emitEvent: false });
    const reason = this.form.controls.assignment_reason;
    reason.setValidators([
      ...(this.assignmentChanged() ? [Validators.required] : []),
      Validators.maxLength(1000),
    ]);
    reason.updateValueAndValidity({ emitEvent: false });
    this.form.controls.pending_task_disposition.setValidators(
      this.assignmentChanged() ? [Validators.required] : [],
    );
    this.form.controls.pending_task_disposition.updateValueAndValidity({ emitEvent: false });
  }

  private syncImmediateActionValidators(): void {
    const type = this.editing() ? 'none' : this.form.controls.immediate_action_type.value;
    const required = [Validators.required];
    const timezone = this.form.controls.scheduling_timezone;
    timezone.setValidators([Validators.maxLength(100)]);
    timezone.updateValueAndValidity({ emitEvent: false });

    const followUpControls = [
      this.form.controls.follow_up_date,
      this.form.controls.follow_up_time,
      this.form.controls.follow_up_assigned_user_id,
      this.form.controls.follow_up_contact_method,
      this.form.controls.follow_up_priority,
    ];
    for (const control of followUpControls) {
      control.setValidators(type === 'follow_up' ? required : []);
      control.updateValueAndValidity({ emitEvent: false });
    }
    this.form.controls.follow_up_purpose.setValidators([
      ...(type === 'follow_up' ? required : []),
      Validators.maxLength(200),
    ]);
    this.form.controls.follow_up_purpose.updateValueAndValidity({ emitEvent: false });
    this.form.controls.follow_up_remarks.setValidators([Validators.maxLength(10000)]);
    this.form.controls.follow_up_remarks.updateValueAndValidity({ emitEvent: false });

    const appointmentControls = [
      this.form.controls.appointment_date,
      this.form.controls.appointment_time,
      this.form.controls.appointment_service_id,
      this.form.controls.appointment_responsible_user_id,
    ];
    for (const control of appointmentControls) {
      control.setValidators(type === 'appointment' ? required : []);
      control.updateValueAndValidity({ emitEvent: false });
    }
    this.form.controls.appointment_duration_minutes.setValidators([
      ...(type === 'appointment' ? required : []),
      Validators.min(5),
      Validators.max(1440),
    ]);
    this.form.controls.appointment_duration_minutes.updateValueAndValidity({ emitEvent: false });
    this.form.controls.appointment_remarks.setValidators([Validators.maxLength(10000)]);
    this.form.controls.appointment_remarks.updateValueAndValidity({ emitEvent: false });
  }

  private prefillLeadOwner(): void {
    if (this.editing() || this.form.controls.assigned_owner_id.value) return;
    const currentUserId = this.auth.getCurrentUser?.()?.id;
    if (currentUserId && this.hasAssignee(currentUserId)) {
      this.form.controls.assigned_owner_id.setValue(currentUserId, { emitEvent: false });
    }
  }

  private prefillImmediateActionBranch(): void {
    if (this.editing()) return;
    const type = this.form.controls.immediate_action_type.value;
    const ownerId = this.form.controls.assigned_owner_id.value;
    if (type === 'follow_up' && !this.form.controls.follow_up_assigned_user_id.value) {
      if (ownerId && this.hasAssignee(ownerId)) {
        this.form.controls.follow_up_assigned_user_id.setValue(ownerId, { emitEvent: false });
      }
    }
    if (type === 'appointment') {
      if (!this.form.controls.appointment_responsible_user_id.value) {
        if (ownerId && this.hasAssignee(ownerId)) {
          this.form.controls.appointment_responsible_user_id.setValue(ownerId, {
            emitEvent: false,
          });
        }
      }
      if (this.form.controls.appointment_service_id.value === null) {
        const serviceId = this.form.controls.service_interest_id.value;
        if (serviceId && this.serviceOptions().some((service) => service.id === serviceId)) {
          this.form.controls.appointment_service_id.setValue(serviceId, { emitEvent: false });
        }
      }
    }
  }

  private clearReferralFields(): void {
    const textControls = [
      this.form.controls.referrer_name,
      this.form.controls.referrer_organization,
      this.form.controls.referrer_phone,
    ];
    for (const control of textControls) {
      if (!control.value) continue;
      control.setValue('', { emitEvent: false });
      control.markAsDirty();
    }
    if (this.form.controls.referrer_role_id.value !== null) {
      this.form.controls.referrer_role_id.setValue(null, { emitEvent: false });
      this.form.controls.referrer_role_id.markAsDirty();
    }
    if (this.form.controls.patient_referral_consent.value) {
      this.form.controls.patient_referral_consent.setValue(false, { emitEvent: false });
      this.form.controls.patient_referral_consent.markAsDirty();
    }
  }

  private commitClinicVoicePatch(patch: ClinicVoiceApplyValues): void {
    const entries = Object.entries(patch) as Array<
      [ClinicVoiceFieldName, string | number | boolean]
    >;
    const source = entries.find(([field]) => field === 'lead_source_id');
    const ordered = source
      ? [source, ...entries.filter(([field]) => field !== 'lead_source_id')]
      : entries;
    let applied = 0;
    let skippedReferral = false;
    for (const [field, value] of ordered) {
      if (field === 'assigned_owner_id' && !this.canAssign()) continue;
      if (REFERRAL_VOICE_FIELDS.has(field) && !this.isReferralSource()) {
        skippedReferral = true;
        continue;
      }
      const control = this.form.get(field);
      if (!control || control.value === value) continue;
      control.setValue(value);
      control.markAsDirty();
      control.updateValueAndValidity();
      applied += 1;
    }
    if (entries.some(([field]) => CLINICAL_REVIEW_VOICE_FIELDS.has(field))) {
      const details = this.clinicalReviewFlags()?.nativeElement;
      if (details) details.open = true;
    }
    this.syncConditionalValidators();
    this.pendingClinicVoicePatch.set(null);
    this.clinicVoiceConflicts.set([]);
    this.pendingVoiceCurrentValues = {};
    this.clinicVoiceNotice.set(
      `${applied} voice field${applied === 1 ? '' : 's'} applied to the form. Review the form and use Create Lead when ready.${
        skippedReferral
          ? ' Referral details were not applied because the selected source is not a referral.'
          : ''
      }`,
    );
  }

  private isVoiceBlank(value: unknown, control: AbstractControl): boolean {
    return value === null || value === '' || (value === false && !control.dirty);
  }

  private hasReferralData(): boolean {
    const value = this.form.getRawValue();
    return Boolean(
      value.referrer_name ||
      value.referrer_role_id !== null ||
      value.referrer_organization ||
      value.referrer_phone ||
      value.patient_referral_consent,
    );
  }

  private isReferralSourceId(sourceId: number): boolean {
    const code = this.options()?.lead_source.find((option) => option.id === sourceId)?.code;
    return Boolean(code && REFERRAL_SOURCE_CODES.has(code));
  }

  private voiceValueLabel(field: ClinicVoiceFieldName, value: unknown): string {
    if (value === null || value === '') return 'Not provided';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (field === 'contact_method') {
      return (
        {
          phone_call: 'Phone call',
          text_message: 'Text message',
          email: 'Email',
          whatsapp: 'WhatsApp',
        }[String(value)] ||
        String(value)
      );
    }
    if (field === 'service_interest_id' && typeof value === 'number') {
      return this.serviceOptions().find((option) => option.id === value)?.label || String(value);
    }
    if (field === 'assigned_owner_id' && typeof value === 'string') return this.ownerLabel(value);
    const group = VOICE_LOOKUP_GROUPS[field];
    if (group && typeof value === 'number') {
      return (
        this.lookupOptions(group).find((option) => option.id === value)?.label || String(value)
      );
    }
    return String(value);
  }

  private leadFieldsPayload(): ClinicLeadFields {
    const value = this.form.getRawValue();
    const optional = (input: string): string | null => input.trim() || null;
    return {
      first_name: value.first_name.trim().replace(/\s+/g, ' '),
      last_name: value.last_name.trim().replace(/\s+/g, ' '),
      email: optional(value.email)?.toLowerCase() || null,
      phone: value.phone.trim().replace(/\s+/g, ' '),
      whatsapp_number: optional(value.whatsapp_number),
      date_of_birth: value.date_of_birth,
      contact_method: value.contact_method,
      best_contact_time_id: value.best_contact_time_id,
      preferred_language_id: value.preferred_language_id,
      okay_voicemail: value.okay_voicemail,
      okay_sms: value.okay_sms,
      lead_source_id: value.lead_source_id!,
      received_at: awareDateTime(value.received_at),
      service_interest_id: value.service_interest_id!,
      primary_concern_id: value.primary_concern_id!,
      inquiry_summary: optional(value.inquiry_summary),
      initial_lead_status_id: value.initial_lead_status_id!,
      assigned_owner_id: value.assigned_owner_id,
      referrer_name: optional(value.referrer_name),
      referrer_role_id: value.referrer_role_id,
      referrer_organization: optional(value.referrer_organization),
      referrer_phone: optional(value.referrer_phone),
      patient_referral_consent: value.patient_referral_consent,
      diagnosis_status_id: value.diagnosis_status_id,
      current_provider_status_id: value.current_provider_status_id,
      medication_trial_status_id: value.medication_trial_status_id,
      psychotherapy_status_id: value.psychotherapy_status_id,
      previous_tms_id: value.previous_tms_id,
      insurance_status_id: value.insurance_status_id,
      implant_flag_id: value.implant_flag_id,
      neurological_flag_id: value.neurological_flag_id,
      clinical_handoff_note: optional(value.clinical_handoff_note),
      internal_note: optional(value.internal_note),
    };
  }

  private immediateActionPayload(): ClinicImmediateAction | null {
    const value = this.form.getRawValue();
    const optional = (input: string): string | null => input.trim() || null;
    if (value.immediate_action_type === 'none') return { type: 'none' };
    const local =
      value.immediate_action_type === 'follow_up'
        ? zonedDateTimeToIso(
            value.follow_up_date,
            value.follow_up_time,
            value.scheduling_timezone,
            this.selectedSchedulingOffset(),
          )
        : zonedDateTimeToIso(
            value.appointment_date,
            value.appointment_time,
            value.scheduling_timezone,
            this.selectedSchedulingOffset(),
          );
    if (local.error || !local.iso) {
      this.schedulingOccurrences.set(local.occurrences || []);
      this.schedulingTimeError.set(local.error || 'Enter a valid scheduling time.');
      return null;
    }
    if (value.immediate_action_type === 'follow_up') {
      return {
        type: 'follow_up',
        due_at: local.iso,
        assigned_user_id: value.follow_up_assigned_user_id,
        contact_method: value.follow_up_contact_method,
        purpose: value.follow_up_purpose.trim().replace(/\s+/g, ' '),
        remarks: optional(value.follow_up_remarks),
        priority: value.follow_up_priority,
      };
    }
    return {
      type: 'appointment',
      scheduled_at: local.iso,
      duration_minutes: value.appointment_duration_minutes!,
      service_id: value.appointment_service_id!,
      responsible_user_id: value.appointment_responsible_user_id,
      remarks: optional(value.appointment_remarks),
    };
  }

  private changedFields(current: ClinicLeadFields): ClinicLeadUpdateFields {
    const baseline = this.baseline;
    if (!baseline) return current;
    const changes: ClinicLeadUpdateFields = {};
    for (const key of Object.keys(current) as Array<keyof ClinicLeadFields>) {
      if (current[key] !== baseline[key]) Object.assign(changes, { [key]: current[key] });
    }
    if (this.assignmentChanged()) {
      changes.assignment_reason = this.form.controls.assignment_reason.value.trim();
      changes.pending_task_disposition = this.form.controls.pending_task_disposition.value;
    }
    return changes;
  }

  private payloadFromRecord(record: ClinicLead): ClinicLeadFields {
    const intake = record.intake;
    return {
      first_name: record.first_name,
      last_name: record.last_name,
      email: record.email,
      phone: record.phone,
      whatsapp_number: record.whatsapp_number,
      date_of_birth: intake.date_of_birth,
      contact_method: intake.contact_method,
      best_contact_time_id: intake.best_contact_time?.id || null,
      preferred_language_id: intake.preferred_language?.id || null,
      okay_voicemail: intake.okay_voicemail,
      okay_sms: intake.okay_sms,
      lead_source_id: intake.lead_source.id,
      received_at: normalizedIso(intake.received_at),
      service_interest_id: intake.service_interest.id,
      primary_concern_id: intake.primary_concern.id,
      inquiry_summary: intake.inquiry_summary,
      initial_lead_status_id: intake.initial_lead_status.id,
      assigned_owner_id: record.assigned_owner_id,
      referrer_name: intake.referrer_name,
      referrer_role_id: intake.referrer_role?.id || null,
      referrer_organization: intake.referrer_organization,
      referrer_phone: intake.referrer_phone,
      patient_referral_consent: intake.patient_referral_consent,
      diagnosis_status_id: intake.diagnosis_status?.id || null,
      current_provider_status_id: intake.current_provider_status?.id || null,
      medication_trial_status_id: intake.medication_trial_status?.id || null,
      psychotherapy_status_id: intake.psychotherapy_status?.id || null,
      previous_tms_id: intake.previous_tms?.id || null,
      insurance_status_id: intake.insurance_status?.id || null,
      implant_flag_id: intake.implant_flag?.id || null,
      neurological_flag_id: intake.neurological_flag?.id || null,
      clinical_handoff_note: intake.clinical_handoff_note,
      internal_note: intake.internal_note,
    };
  }

  private runCreateSubmission(submission: FrozenClinicSubmission): void {
    this.saving.set(true);
    this.message.set('');
    this.serverFieldErrors.set({});
    this.lockForm();
    this.clinic
      .create(submission.payload, submission.key)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => this.acceptCreateSuccess(response),
        error: (error: unknown) => {
          if (this.isUncertainCreateError(error)) {
            this.uncertainSubmission.set(true);
            this.message.set(
              'The server did not confirm the outcome. The exact request and idempotency key are held only on this page. Do not create another Lead; use Retry same submission to safely recover the result.',
            );
            return;
          }
          this.frozenSubmission = null;
          this.uncertainSubmission.set(false);
          this.unlockForm();
          this.handleError(error);
        },
      });
  }

  private acceptCreateSuccess(response: ClinicLeadCreateResponse): void {
    this.frozenSubmission = null;
    this.uncertainSubmission.set(false);
    this.savedRecordId.set(response.data.id);
    this.createSuccess.set({
      lead: response.data,
      action: response.immediate_action,
      idempotentReplay: response.idempotent_replay,
      message:
        response.message ||
        (response.idempotent_replay ? 'Clinic Lead recovered.' : 'Clinic Lead created.'),
    });
    this.message.set('');
  }

  private isUncertainCreateError(error: unknown): boolean {
    return (
      error instanceof HttpErrorResponse &&
      (error.status === 0 || error.status === 408 || error.status >= 500)
    );
  }

  private newIdempotencyKey(): string {
    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    return `clinic-lead-${random}`;
  }

  private lockForm(): void {
    this.form.disable({ emitEvent: false });
  }

  private unlockForm(): void {
    this.form.enable({ emitEvent: false });
    this.syncOwnerControl();
    this.syncConditionalValidators();
    this.syncImmediateActionValidators();
  }

  private historicalLookup(group: ClinicLookupGroup): ClinicLookupSelection | null {
    const record = this.clinicLead();
    if (!record) return null;
    const selection = record.intake[LOOKUP_FIELD_MAP[group]];
    return selection && typeof selection === 'object' && 'code' in selection
      ? (selection as ClinicLookupSelection)
      : null;
  }

  private handleError(error: unknown): void {
    const problemCode = apiProblemCode(error);
    if (problemCode === 'clinic_timezone_not_configured') {
      this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
      this.message.set(
        'The clinic timezone is not configured. Your Lead details are preserved; choose no immediate action to save the Lead, or configure the timezone before scheduling.',
      );
      return;
    }
    if (problemCode === 'scheduling_timezone_offset_mismatch') {
      this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
      this.timezoneReviewRequired.set(true);
      this.message.set(
        'The clinic timezone changed or the offset no longer matches. Your entries are preserved; review the scheduling time before submitting again.',
      );
      return;
    }
    const details = leadErrorDetails(
      error,
      `Unable to ${this.editing() ? 'update' : 'create'} the clinic intake.`,
    );
    this.message.set(
      error instanceof HttpErrorResponse && error.status === 0 && !this.editing()
        ? 'The server could not confirm whether the lead was created. Your entries are preserved and the request was not retried. Check the lead list before submitting again.'
        : details.message,
    );
    this.duplicateLead.set(details.duplicate || null);
    this.stale.set(details.stale);
    const fieldErrors: Record<string, string> = {};
    const actionFieldControls: Record<string, keyof typeof this.form.controls> = {
      due_at: 'follow_up_date',
      assigned_user_id: 'follow_up_assigned_user_id',
      purpose: 'follow_up_purpose',
      priority: 'follow_up_priority',
      scheduled_at: 'appointment_date',
      timezone: 'scheduling_timezone',
      service_id: 'appointment_service_id',
      responsible_user_id: 'appointment_responsible_user_id',
      remarks:
        this.form.controls.immediate_action_type.value === 'appointment'
          ? 'appointment_remarks'
          : 'follow_up_remarks',
    };
    for (const [field, message] of Object.entries(details.fieldErrors)) {
      const controlName = actionFieldControls[field] || field;
      const control = this.form.get(controlName) as AbstractControl | null;
      if (!control) continue;
      fieldErrors[controlName] = message;
      control.setErrors({ ...control.errors, server: message });
      control.markAsTouched();
    }
    this.serverFieldErrors.set(fieldErrors);
  }

  private clearServerFieldErrors(): void {
    if (!Object.keys(this.serverFieldErrors()).length) return;
    this.serverFieldErrors.set({});
    for (const control of Object.values(this.form.controls)) {
      if (!control.hasError('server')) continue;
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  private clearSchedulingDisambiguation(): void {
    this.schedulingOccurrences.set([]);
    this.selectedSchedulingOffset.set(null);
    this.schedulingTimeError.set('');
  }
}
