import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import {
  ZonedDateTimeOccurrence,
  instantToZonedLocalValue,
  zonedDateTimeToIso,
} from '../../../../core/utils/timezone';
import {
  FOLLOW_UP_CONTACT_METHODS,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_PRIORITIES,
  FollowUpContactMethod,
  FollowUpNextAction,
  FollowUpNextActionType,
  FollowUpOutcomeCode,
  FollowUpOutcomeRequest,
  FollowUpOutcomeResponse,
  FollowUpPriority,
  FollowUpServiceOption,
  FollowUpTask,
  FollowUpUserSummary,
} from '../../models/follow-up.models';
import { followUpErrorDetails } from '../../services/follow-up-errors';
import { FollowUpsService } from '../../services/follow-ups.service';

interface FrozenOutcomeSubmission {
  taskId: string;
  key: string;
  payload: FollowUpOutcomeRequest;
  workspaceId: string;
}

type DateTimeField = 'occurred_at' | 'next_action.due_at' | 'next_action.scheduled_at';

function tomorrowDate(timezone: string): string {
  const today = instantToZonedLocalValue(new Date(), timezone).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return '';
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1))
    .toISOString()
    .slice(0, 10);
}

@Component({
  selector: 'app-follow-up-outcome',
  imports: [ReactiveFormsModule],
  templateUrl: './follow-up-outcome.component.html',
  styleUrl: './follow-up-outcome.component.css',
})
export class FollowUpOutcomeComponent {
  readonly taskId = input.required<string>();
  readonly closed = output<void>();
  readonly saved = output<FollowUpOutcomeResponse>();

  private readonly service = inject(FollowUpsService);
  private readonly auth = inject(AuthService);
  protected readonly workspaceTimezone = inject(WorkspaceTimezoneService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly outcomeInput = viewChild<ElementRef<HTMLSelectElement>>('outcomeInput');

  protected readonly contactMethods = FOLLOW_UP_CONTACT_METHODS;
  protected readonly priorities = FOLLOW_UP_PRIORITIES;
  protected readonly outcomes = FOLLOW_UP_OUTCOMES;
  protected readonly task = signal<FollowUpTask | null>(null);
  protected readonly loading = signal(true);
  protected readonly detailError = signal('');
  protected readonly saving = signal(false);
  protected readonly submitError = signal('');
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly uncertainSubmission = signal(false);
  protected readonly success = signal<FollowUpOutcomeResponse | null>(null);
  protected readonly assignees = signal<FollowUpUserSummary[]>([]);
  protected readonly services = signal<FollowUpServiceOption[]>([]);
  protected readonly supportingError = signal('');
  protected readonly leadRowVersion = signal<number | null>(null);
  protected readonly entryTimezone = signal('UTC');
  protected readonly entryTimezoneLabel = signal('UTC fallback (clinic timezone unavailable)');
  protected readonly scheduleTimezoneReviewRequired = signal(false);
  protected readonly occurredOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly followUpOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly bookingOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly occurredOffset = signal<string | null>(null);
  protected readonly followUpOffset = signal<string | null>(null);
  protected readonly bookingOffset = signal<string | null>(null);

  private frozenSubmission: FrozenOutcomeSubmission | null = null;
  private draftClinicTimezone = '';
  private bookingServiceExplicit = false;
  private serviceInterestExplicit = false;

  protected readonly form = new FormGroup({
    occurredDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    occurredTime: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    contactMethod: new FormControl<FollowUpContactMethod>('phone_call', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    outcomeCode: new FormControl<FollowUpOutcomeCode | ''>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    remarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10_000)],
    }),
    updateServiceInterest: new FormControl(false, { nonNullable: true }),
    serviceInterestId: new FormControl<number | null>(null),
    nextAction: new FormControl<FollowUpNextActionType>('none', { nonNullable: true }),
    followUpDate: new FormControl('', { nonNullable: true }),
    followUpTime: new FormControl('09:00', { nonNullable: true }),
    followUpAssigneeId: new FormControl('', { nonNullable: true }),
    followUpContactMethod: new FormControl<FollowUpContactMethod>('phone_call', {
      nonNullable: true,
    }),
    followUpPurpose: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(200)],
    }),
    followUpRemarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10_000)],
    }),
    followUpPriority: new FormControl<FollowUpPriority>('normal', { nonNullable: true }),
    bookingDate: new FormControl('', { nonNullable: true }),
    bookingTime: new FormControl('09:00', { nonNullable: true }),
    bookingDurationMinutes: new FormControl<number | null>(null, [
      Validators.min(5),
      Validators.max(1440),
    ]),
    bookingServiceId: new FormControl<number | null>(null),
    bookingResponsibleUserId: new FormControl('', { nonNullable: true }),
    bookingRemarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10_000)],
    }),
  });

  constructor() {
    effect(() => {
      const taskId = this.taskId();
      const workspaceId = this.auth.selectedWorkspace()?.id || '';
      untracked(() => this.loadDetail(taskId, workspaceId, true));
    });

    effect(() => {
      this.workspaceTimezone.revision();
      const current = this.workspaceTimezone.timezone() || '';
      if (
        this.task() &&
        this.form.controls.nextAction.value !== 'none' &&
        current !== this.draftClinicTimezone
      ) {
        this.scheduleTimezoneReviewRequired.set(true);
      }
    });

    this.form.controls.occurredDate.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDateTimeError('occurred_at'));
    this.form.controls.occurredTime.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDateTimeError('occurred_at'));
    this.form.controls.followUpDate.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDateTimeError('next_action.due_at'));
    this.form.controls.followUpTime.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDateTimeError('next_action.due_at'));
    this.form.controls.bookingDate.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDateTimeError('next_action.scheduled_at'));
    this.form.controls.bookingTime.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDateTimeError('next_action.scheduled_at'));
  }

  protected close(): void {
    if (this.saving()) return;
    if (this.uncertainSubmission() && typeof window !== 'undefined') {
      const leave = window.confirm(
        'The outcome submission is still uncertain. Closing removes the exact safe-retry request from this page. Close anyway?',
      );
      if (!leave) return;
    }
    this.closed.emit();
  }

  protected retryDetail(): void {
    this.loadDetail(this.taskId(), this.auth.selectedWorkspace()?.id || '', true);
  }

  protected nextActionChanged(): void {
    this.submitError.set('');
    const action = this.form.controls.nextAction.value;
    if (action === 'booking') this.prefillBookingService();
    if (
      action !== 'none' &&
      (this.workspaceTimezone.timezone() || '') !== this.draftClinicTimezone
    ) {
      this.scheduleTimezoneReviewRequired.set(true);
    }
    if (action !== 'none' && !this.workspaceTimezone.configured()) {
      this.submitError.set(
        'A configured clinic timezone is required for the selected scheduling action. You can still record the outcome with no further action.',
      );
    }
  }

  protected bookingServiceChanged(): void {
    this.bookingServiceExplicit = true;
  }

  protected serviceUpdateChanged(): void {
    if (
      this.form.controls.updateServiceInterest.value &&
      !this.form.controls.serviceInterestId.value
    ) {
      this.form.controls.serviceInterestId.setValue(this.task()?.lead.service_interest_id || null);
    }
  }

  protected serviceInterestChanged(): void {
    this.serviceInterestExplicit = true;
  }

  protected requiresOutcomeRemarks(): boolean {
    return ['invalid_contact', 'not_interested', 'other'].includes(
      this.form.controls.outcomeCode.value,
    );
  }

  protected confirmTimezoneReview(): void {
    this.draftClinicTimezone = this.workspaceTimezone.timezone() || '';
    this.scheduleTimezoneReviewRequired.set(false);
    this.followUpOffset.set(null);
    this.bookingOffset.set(null);
    this.submitError.set('');
  }

  protected chooseOffset(field: DateTimeField, offset: string): void {
    if (field === 'occurred_at') this.occurredOffset.set(offset);
    if (field === 'next_action.due_at') this.followUpOffset.set(offset);
    if (field === 'next_action.scheduled_at') this.bookingOffset.set(offset);
    this.fieldErrors.update((errors) => ({ ...errors, [field]: '' }));
  }

  protected submit(): void {
    if (this.saving() || this.uncertainSubmission() || this.success()) return;
    const task = this.task();
    if (!task || !task.capabilities.can_record_outcome) {
      this.submitError.set('This Follow-up can no longer record an outcome.');
      return;
    }
    this.submitError.set('');
    this.fieldErrors.set({});
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.submitError.set('Review the highlighted outcome fields.');
      return;
    }
    const value = this.form.getRawValue();
    if (this.requiresOutcomeRemarks() && !value.remarks.trim()) {
      this.fieldErrors.set({
        remarks: `Remarks are required for ${this.label(value.outcomeCode)}.`,
      });
      return;
    }
    const occurredAt = this.convertDateTime(
      value.occurredDate,
      value.occurredTime,
      this.entryTimezone(),
      this.occurredOffset(),
      'occurred_at',
    );
    if (!occurredAt) return;
    if (new Date(occurredAt).getTime() > Date.now() + 5 * 60_000) {
      this.fieldErrors.set({ occurred_at: 'The actual attempt time cannot be in the future.' });
      return;
    }
    const nextAction = this.buildNextAction(value.nextAction);
    if (!nextAction) return;
    const payload: FollowUpOutcomeRequest = {
      row_version: task.row_version,
      occurred_at: occurredAt,
      contact_method: value.contactMethod,
      outcome_code: value.outcomeCode as FollowUpOutcomeCode,
      remarks: value.remarks.trim() || null,
      next_action: nextAction,
    };
    if (value.updateServiceInterest) {
      if (!task.capabilities.can_update_service_interest) {
        this.submitError.set('Service-interest update is no longer authorized.');
        return;
      }
      if (!value.serviceInterestId || !this.leadRowVersion()) {
        this.fieldErrors.set({
          service_interest_id: 'Select an active service and reload if needed.',
        });
        return;
      }
      payload.service_interest_id = value.serviceInterestId;
      payload.lead_row_version = this.leadRowVersion()!;
    }
    this.frozenSubmission = {
      taskId: task.id,
      key: this.newIdempotencyKey(),
      payload: Object.freeze(JSON.parse(JSON.stringify(payload)) as FollowUpOutcomeRequest),
      workspaceId: this.auth.selectedWorkspace()?.id || '',
    };
    this.runSubmission(this.frozenSubmission);
  }

  protected retrySameSubmission(): void {
    if (!this.uncertainSubmission() || !this.frozenSubmission || this.saving()) return;
    this.runSubmission(this.frozenSubmission);
  }

  protected label(value: string | null): string {
    if (!value) return 'Not selected';
    return value
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  protected outcomeLabel(value: string): string {
    return value === 'not_reached' ? 'Not reached / No answer' : this.label(value);
  }

  protected formatInstant(value: string, timezone: string): string {
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: timezone,
      }).format(new Date(value));
    } catch {
      return value;
    }
  }

  protected scheduledTimezone(task: FollowUpTask): string {
    return task.timezone || this.workspaceTimezone.timezone() || 'UTC';
  }

  protected scheduledTimezoneLabel(task: FollowUpTask): string {
    if (task.timezone) return `${task.timezone} (scheduling snapshot)`;
    if (this.workspaceTimezone.timezone()) {
      return `${this.workspaceTimezone.timezone()} (current clinic display zone; original unavailable)`;
    }
    return 'UTC fallback (clinic and historical timezone unavailable)';
  }

  protected fieldError(field: string): string {
    const backend = this.fieldErrors()[field];
    if (backend) return backend;
    const controls = {
      outcome_code: this.form.controls.outcomeCode,
      remarks: this.form.controls.remarks,
      service_interest_id: this.form.controls.serviceInterestId,
    } as const;
    const control = controls[field as keyof typeof controls];
    if (!control || !(control.touched || control.dirty)) return '';
    if (control.hasError('required')) return 'This field is required.';
    if (control.hasError('maxlength')) return 'This value is too long.';
    return '';
  }

  private loadDetail(taskId: string, workspaceId: string, initializeForm: boolean): void {
    this.loading.set(true);
    this.detailError.set('');
    this.service
      .detail(taskId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.loading.set(false);
          this.task.set(data);
          if (initializeForm) this.initialize(data);
          this.loadSupportingData(data, workspaceId);
        },
        error: (failure: unknown) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.loading.set(false);
          this.detailError.set(
            followUpErrorDetails(failure, 'Unable to load the current Follow-up.').message,
          );
        },
      });
  }

  private initialize(task: FollowUpTask): void {
    const clinicZone = this.workspaceTimezone.timezone() || '';
    const entryZone = clinicZone || task.timezone || 'UTC';
    this.entryTimezone.set(entryZone);
    this.entryTimezoneLabel.set(
      clinicZone
        ? `${entryZone} (clinic timezone captured when opened)`
        : task.timezone
          ? `${entryZone} (Follow-up scheduling snapshot; clinic timezone unavailable)`
          : 'UTC fallback (clinic and historical timezone unavailable)',
    );
    this.draftClinicTimezone = clinicZone;
    const actual = instantToZonedLocalValue(new Date(), entryZone);
    const tomorrow = clinicZone ? tomorrowDate(clinicZone) : '';
    this.form.enable({ emitEvent: false });
    this.form.reset(
      {
        occurredDate: actual.slice(0, 10),
        occurredTime: actual.slice(11, 16),
        contactMethod: task.contact_method || 'phone_call',
        outcomeCode: '',
        remarks: '',
        updateServiceInterest: false,
        serviceInterestId: task.lead.service_interest_id,
        nextAction: 'none',
        followUpDate: tomorrow,
        followUpTime: '09:00',
        followUpAssigneeId: '',
        followUpContactMethod: task.contact_method || 'phone_call',
        followUpPurpose: '',
        followUpRemarks: '',
        followUpPriority: 'normal',
        bookingDate: tomorrow,
        bookingTime: '09:00',
        bookingDurationMinutes: null,
        bookingServiceId: null,
        bookingResponsibleUserId: '',
        bookingRemarks: '',
      },
      { emitEvent: false },
    );
    this.bookingServiceExplicit = false;
    this.serviceInterestExplicit = false;
    this.scheduleTimezoneReviewRequired.set(false);
    this.clearAllDateTimeErrors();
    queueMicrotask(() => this.outcomeInput()?.nativeElement.focus());
  }

  private loadSupportingData(task: FollowUpTask, workspaceId: string): void {
    this.supportingError.set('');
    if (task.capabilities.can_create_next_follow_up || task.capabilities.can_create_booking) {
      this.service
        .eligibleAssignees()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ data }) => {
            if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
            this.assignees.set(data);
            this.prefillAssignees(task, data);
          },
          error: (failure: unknown) => {
            if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
            this.supportingError.set(
              followUpErrorDetails(failure, 'Unable to load eligible staff.').message,
            );
          },
        });
    }
    if (task.capabilities.can_create_booking || task.capabilities.can_update_service_interest) {
      this.reloadServices(workspaceId, task);
    }
    if (task.capabilities.can_update_service_interest) {
      this.reloadLeadVersion(workspaceId, task.lead.id);
    }
  }

  private reloadServices(workspaceId: string, task = this.task()): void {
    this.service
      .dropdownOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.services.set(data.service_interest);
          if (
            !this.serviceInterestExplicit &&
            !data.service_interest.some(
              (service) => service.id === this.form.controls.serviceInterestId.value,
            )
          ) {
            this.form.controls.serviceInterestId.setValue(null, { emitEvent: false });
          }
          if (task) this.prefillBookingService();
        },
        error: (failure: unknown) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.supportingError.set(
            followUpErrorDetails(failure, 'Unable to load active services.').message,
          );
        },
      });
  }

  private reloadLeadVersion(workspaceId: string, leadId: string): void {
    this.service
      .leadVersion(leadId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.leadRowVersion.set(data.row_version);
        },
        error: (failure: unknown) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.supportingError.set(
            followUpErrorDetails(failure, 'Unable to load the current Lead version.').message,
          );
        },
      });
  }

  private prefillAssignees(task: FollowUpTask, options: FollowUpUserSummary[]): void {
    const current = options.find((item) => item.id === this.auth.user()?.id);
    const original = options.find((item) => item.id === task.assigned_user.id);
    const selected = current || original || (options.length === 1 ? options[0] : null);
    if (!selected) return;
    if (!this.form.controls.followUpAssigneeId.value) {
      this.form.controls.followUpAssigneeId.setValue(original?.id || selected.id, {
        emitEvent: false,
      });
    }
    if (!this.form.controls.bookingResponsibleUserId.value) {
      this.form.controls.bookingResponsibleUserId.setValue(selected.id, { emitEvent: false });
    }
  }

  private prefillBookingService(): void {
    if (this.bookingServiceExplicit || this.form.controls.bookingServiceId.value) return;
    const currentService = this.task()?.lead.service_interest_id;
    if (currentService && this.services().some((service) => service.id === currentService)) {
      this.form.controls.bookingServiceId.setValue(currentService, { emitEvent: false });
    }
  }

  private buildNextAction(type: FollowUpNextActionType): FollowUpNextAction | null {
    const task = this.task()!;
    const value = this.form.getRawValue();
    if (type === 'none') return { type: 'none' };
    if (!this.workspaceTimezone.configured() || !this.workspaceTimezone.timezone()) {
      this.submitError.set(
        'Configure the clinic timezone before creating the selected next action, or choose No further action now.',
      );
      return null;
    }
    if (this.scheduleTimezoneReviewRequired()) {
      this.submitError.set(
        'The clinic timezone changed. Review the scheduling time before saving.',
      );
      return null;
    }
    const zone = this.workspaceTimezone.timezone()!;
    if (type === 'follow_up') {
      if (!task.capabilities.can_create_next_follow_up) {
        this.submitError.set('Another Follow-up is not authorized for this task.');
        return null;
      }
      if (!value.followUpAssigneeId || !value.followUpPurpose.trim()) {
        this.fieldErrors.set({
          'next_action.follow_up': 'Date, time, assigned staff and purpose are required.',
        });
        return null;
      }
      const dueAt = this.convertDateTime(
        value.followUpDate,
        value.followUpTime,
        zone,
        this.followUpOffset(),
        'next_action.due_at',
      );
      if (!dueAt) return null;
      return {
        type: 'follow_up',
        due_at: dueAt,
        assigned_user_id: value.followUpAssigneeId,
        contact_method: value.followUpContactMethod,
        purpose: value.followUpPurpose.trim().replace(/\s+/g, ' '),
        remarks: value.followUpRemarks.trim() || null,
        priority: value.followUpPriority,
      };
    }
    if (!task.capabilities.can_create_booking) {
      this.submitError.set('Booking creation is not authorized for this task.');
      return null;
    }
    if (
      !value.bookingServiceId ||
      !value.bookingResponsibleUserId ||
      value.bookingDurationMinutes === null ||
      value.bookingDurationMinutes < 5 ||
      value.bookingDurationMinutes > 1440
    ) {
      this.fieldErrors.set({
        'next_action.booking':
          'Appointment date, time, duration (5–1440 minutes), service and responsible staff are required.',
      });
      return null;
    }
    const scheduledAt = this.convertDateTime(
      value.bookingDate,
      value.bookingTime,
      zone,
      this.bookingOffset(),
      'next_action.scheduled_at',
    );
    if (!scheduledAt) return null;
    return {
      type: 'booking',
      scheduled_at: scheduledAt,
      duration_minutes: value.bookingDurationMinutes,
      service_id: value.bookingServiceId,
      responsible_user_id: value.bookingResponsibleUserId,
      remarks: value.bookingRemarks.trim() || null,
    };
  }

  private convertDateTime(
    date: string,
    time: string,
    zone: string,
    offset: string | null,
    field: DateTimeField,
  ): string | null {
    const conversion = zonedDateTimeToIso(date, time, zone, offset);
    if (conversion.error || !conversion.iso) {
      if (field === 'occurred_at') this.occurredOccurrences.set(conversion.occurrences || []);
      if (field === 'next_action.due_at') {
        this.followUpOccurrences.set(conversion.occurrences || []);
      }
      if (field === 'next_action.scheduled_at') {
        this.bookingOccurrences.set(conversion.occurrences || []);
      }
      this.fieldErrors.update((errors) => ({
        ...errors,
        [field]: conversion.error || 'Enter a valid date and time.',
      }));
      return null;
    }
    return conversion.iso;
  }

  private runSubmission(submission: FrozenOutcomeSubmission): void {
    this.saving.set(true);
    this.submitError.set('');
    this.fieldErrors.set({});
    this.form.disable({ emitEvent: false });
    this.service
      .recordOutcome(submission.taskId, submission.payload, submission.key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (submission.workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.saving.set(false);
          this.uncertainSubmission.set(false);
          this.frozenSubmission = null;
          this.task.set(response.data.follow_up);
          this.success.set(response);
          this.saved.emit(response);
        },
        error: (failure: unknown) => {
          if (submission.workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.saving.set(false);
          if (this.isUncertainFailure(failure)) {
            this.uncertainSubmission.set(true);
            this.submitError.set(
              'The server did not confirm the result. Check / retry the same submission to recover it safely with the frozen payload and Idempotency-Key.',
            );
            return;
          }
          this.frozenSubmission = null;
          this.uncertainSubmission.set(false);
          this.form.enable({ emitEvent: false });
          this.handleSubmissionError(failure);
        },
      });
  }

  private handleSubmissionError(failure: unknown): void {
    const details = followUpErrorDetails(failure, 'Unable to save the Follow-up outcome.');
    this.fieldErrors.set(details.fieldErrors);
    this.submitError.set(details.message);
    const workspaceId = this.auth.selectedWorkspace()?.id || '';
    if (
      ['task_not_open', 'outcome_already_recorded', 'stale_task_version'].includes(
        details.code || '',
      )
    ) {
      this.loadDetail(this.taskId(), workspaceId, false);
    }
    if (details.code === 'stale_lead_version' && this.task()) {
      this.reloadLeadVersion(workspaceId, this.task()!.lead.id);
    }
    if (details.code === 'invalid_assignee' && this.task()) {
      this.loadSupportingData(this.task()!, workspaceId);
    }
    if (['invalid_service_interest', 'invalid_reference'].includes(details.code || '')) {
      this.reloadServices(workspaceId);
    }
    if (
      ['clinic_timezone_not_configured', 'scheduling_timezone_offset_mismatch'].includes(
        details.code || '',
      )
    ) {
      this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
      this.scheduleTimezoneReviewRequired.set(true);
    }
    if (
      ['lead_archived', 'lead_ineligible_for_acquisition_scheduling'].includes(
        details.code || '',
      ) ||
      details.status === 403
    ) {
      this.loadDetail(this.taskId(), workspaceId, false);
    }
    if (details.code === 'idempotency_conflict') {
      this.submitError.set(
        'The Idempotency-Key conflicts with a different operation. The draft is preserved, but this request was not retried automatically.',
      );
    }
  }

  private isUncertainFailure(failure: unknown): boolean {
    return (
      failure instanceof HttpErrorResponse &&
      (failure.status === 0 || failure.status === 408 || failure.status >= 500)
    );
  }

  private newIdempotencyKey(): string {
    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    return `follow-up-outcome-${random}`;
  }

  private clearDateTimeError(field: DateTimeField): void {
    if (field === 'occurred_at') {
      this.occurredOccurrences.set([]);
      this.occurredOffset.set(null);
    }
    if (field === 'next_action.due_at') {
      this.followUpOccurrences.set([]);
      this.followUpOffset.set(null);
    }
    if (field === 'next_action.scheduled_at') {
      this.bookingOccurrences.set([]);
      this.bookingOffset.set(null);
    }
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      delete next[field];
      return next;
    });
  }

  private clearAllDateTimeErrors(): void {
    this.clearDateTimeError('occurred_at');
    this.clearDateTimeError('next_action.due_at');
    this.clearDateTimeError('next_action.scheduled_at');
  }
}
