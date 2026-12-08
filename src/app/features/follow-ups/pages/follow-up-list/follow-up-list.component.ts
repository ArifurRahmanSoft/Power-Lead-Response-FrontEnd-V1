import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Subject,
  catchError,
  combineLatest,
  debounce,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  startWith,
  switchMap,
  timer,
} from 'rxjs';

import { PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import {
  ZonedDateTimeOccurrence,
  instantToZonedLocalValue,
  zonedDateTimeToIso,
} from '../../../../core/utils/timezone';
import {
  FOLLOW_UP_CONTACT_METHODS,
  FOLLOW_UP_PRIORITIES,
  FOLLOW_UP_VIEWS,
  EligibleFollowUpLead,
  FollowUpContactMethod,
  FollowUpCreateRequest,
  FollowUpCreateResponse,
  FollowUpOutcomeResponse,
  FollowUpListFilters,
  FollowUpPriority,
  FollowUpTask,
  FollowUpUserSummary,
  FollowUpView,
} from '../../models/follow-up.models';
import { FollowUpOutcomeComponent } from '../../components/follow-up-outcome/follow-up-outcome.component';
import { followUpErrorDetails } from '../../services/follow-up-errors';
import { FollowUpsService } from '../../services/follow-ups.service';

const PAGE_SIZE = 20;

interface FrozenFollowUpSubmission {
  key: string;
  payload: FollowUpCreateRequest;
  workspaceId: string;
}

interface LeadSearchRequest {
  search: string;
  page: number;
  append: boolean;
  workspaceId: string;
}

function tomorrowAtNine(timezone: string): string {
  const today = instantToZonedLocalValue(new Date(), timezone).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return '';
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1))
    .toISOString()
    .slice(0, 10);
}

@Component({
  selector: 'app-follow-up-list',
  imports: [ReactiveFormsModule, RouterLink, FollowUpOutcomeComponent],
  templateUrl: './follow-up-list.component.html',
  styleUrl: './follow-up-list.component.css',
})
export class FollowUpListComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(FollowUpsService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  protected readonly workspaceTimezone = inject(WorkspaceTimezoneService);
  private readonly leadSearchInput = viewChild<ElementRef<HTMLInputElement>>('leadSearchInput');

  protected readonly permissions = PERMISSIONS;
  protected readonly views = FOLLOW_UP_VIEWS;
  protected readonly contactMethods = FOLLOW_UP_CONTACT_METHODS;
  protected readonly priorities = FOLLOW_UP_PRIORITIES;
  protected readonly items = signal<FollowUpTask[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly errorCode = signal<string | null>(null);
  protected readonly notice = signal('');
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly activeView = signal<FollowUpView>('all_pending');
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly canCreate = computed(() => this.auth.hasPermission(PERMISSIONS.leadsUpdate));
  protected readonly canAssignOthers = computed(() =>
    this.auth.hasPermission(PERMISSIONS.leadsAssign),
  );
  protected readonly canManageTimezone = computed(() =>
    this.auth.hasPermission(PERMISSIONS.tenantSettingsManage),
  );
  protected readonly canOpenLead = computed(() => this.auth.hasPermission(PERMISSIONS.leadsAssign));

  protected readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    assigneeId: new FormControl('', { nonNullable: true }),
    contactMethod: new FormControl<FollowUpContactMethod | ''>('', { nonNullable: true }),
    priority: new FormControl<FollowUpPriority | ''>('', { nonNullable: true }),
  });

  protected readonly assignees = signal<FollowUpUserSummary[]>([]);
  protected readonly assigneesLoading = signal(false);
  protected readonly assigneeError = signal('');

  protected readonly modalOpen = signal(false);
  protected readonly selectedLead = signal<EligibleFollowUpLead | null>(null);
  protected readonly leadSearch = new FormControl('', { nonNullable: true });
  protected readonly leadOptions = signal<EligibleFollowUpLead[]>([]);
  protected readonly leadOptionsLoading = signal(false);
  protected readonly leadOptionsError = signal('');
  protected readonly leadPage = signal(1);
  protected readonly leadTotal = signal(0);
  protected readonly saving = signal(false);
  protected readonly createError = signal('');
  protected readonly createFieldErrors = signal<Record<string, string>>({});
  protected readonly uncertainSubmission = signal(false);
  protected readonly createSuccess = signal<FollowUpCreateResponse | null>(null);
  protected readonly outcomeTaskId = signal<string | null>(null);
  protected readonly dueOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly selectedDueOffset = signal<string | null>(null);
  protected readonly timezoneReviewRequired = signal(false);
  private readonly reloadList = new Subject<void>();
  private readonly leadSearchRequests = new Subject<LeadSearchRequest>();
  private frozenSubmission: FrozenFollowUpSubmission | null = null;
  private draftTimezone = '';
  private assigneeExplicit = false;
  private lastWorkspaceId: string | null = null;
  private workspaceObserved = false;

  protected readonly createForm = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    time: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    assignedUserId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    contactMethod: new FormControl<FollowUpContactMethod>('phone_call', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    purpose: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200)],
    }),
    remarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10_000)],
    }),
    priority: new FormControl<FollowUpPriority>('normal', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  constructor() {
    combineLatest([this.route.queryParamMap, this.reloadList.pipe(startWith(undefined))])
      .pipe(
        switchMap(([params]) => {
          const filters = this.filtersFromQuery(params);
          this.activeView.set(filters.view);
          this.page.set(filters.page);
          this.syncFilterForm(filters);
          this.loading.set(true);
          this.error.set('');
          this.errorCode.set(null);
          const workspaceId = this.auth.selectedWorkspace()?.id || '';
          return this.service.list(filters).pipe(
            map((response) => ({ response, workspaceId, failure: null as unknown })),
            catchError((failure: unknown) => of({ response: null, workspaceId, failure })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, workspaceId, failure }) => {
        if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
        this.loading.set(false);
        if (failure) {
          const details = followUpErrorDetails(failure, 'Unable to load Follow-ups.');
          this.items.set([]);
          this.total.set(0);
          this.error.set(details.message);
          this.errorCode.set(details.code);
          return;
        }
        const data = response!.data;
        const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (data.page > lastPage) {
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { page: lastPage },
            queryParamsHandling: 'merge',
          });
          return;
        }
        this.items.set(data.items);
        this.page.set(data.page);
        this.total.set(data.total);
      });

    this.filters.controls.search.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());

    this.leadSearch.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => this.requestLeadOptions(search, 1, false));

    this.leadSearchRequests
      .pipe(
        debounce((request) => timer(request.append ? 0 : 250)),
        switchMap((request) => {
          this.leadOptionsLoading.set(true);
          this.leadOptionsError.set('');
          return this.service.eligibleLeads(request.search, request.page, PAGE_SIZE).pipe(
            map((response) => ({ response, request, failure: null as unknown })),
            catchError((failure: unknown) => of({ response: null, request, failure })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, request, failure }) => {
        if (request.workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
        this.leadOptionsLoading.set(false);
        if (failure) {
          this.leadOptionsError.set(
            followUpErrorDetails(failure, 'Unable to search eligible Leads.').message,
          );
          return;
        }
        const data = response!.data;
        const candidates = request.append ? [...this.leadOptions(), ...data.items] : data.items;
        this.leadOptions.set(
          candidates.filter(
            (candidate, index, all) => all.findIndex((item) => item.id === candidate.id) === index,
          ),
        );
        this.leadPage.set(data.page);
        this.leadTotal.set(data.total);
      });

    this.createForm.controls.date.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDueDisambiguation());
    this.createForm.controls.time.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearDueDisambiguation());

    effect(() => {
      this.workspaceTimezone.revision();
      const timezone = this.workspaceTimezone.timezone() || '';
      if (
        this.modalOpen() &&
        this.selectedLead() &&
        this.draftTimezone &&
        timezone !== this.draftTimezone
      ) {
        this.timezoneReviewRequired.set(true);
      }
    });

    effect(() => {
      const workspaceId = this.auth.selectedWorkspace()?.id || null;
      if (this.workspaceObserved && workspaceId === this.lastWorkspaceId) return;
      const initialWorkspace = !this.workspaceObserved;
      this.workspaceObserved = true;
      this.lastWorkspaceId = workspaceId;
      untracked(() => {
        this.resetWorkspaceState();
        if (workspaceId) {
          if (!initialWorkspace) this.reloadList.next();
          if (this.canCreate()) this.loadAssignees();
        }
      });
    });
  }

  protected setView(view: FollowUpView): void {
    if (view === this.activeView()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: view === 'all_pending' ? null : view, page: 1 },
      queryParamsHandling: 'merge',
    });
  }

  protected applyFilters(): void {
    const value = this.filters.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: 1,
        search: value.search.trim() || null,
        assignee_id: value.assigneeId || null,
        contact_method: value.contactMethod || null,
        priority: value.priority || null,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected clearFilters(): void {
    this.filters.reset({}, { emitEvent: false });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: 1,
        search: null,
        assignee_id: null,
        contact_method: null,
        priority: null,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected goToPage(page: number): void {
    if (page < 1 || page > this.pageCount() || page === this.page()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  protected retryList(): void {
    if (this.errorCode() === 'clinic_timezone_not_configured') {
      this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
    }
    this.reloadList.next();
  }

  protected openCreate(): void {
    if (!this.canCreate()) return;
    this.createForm.enable({ emitEvent: false });
    this.modalOpen.set(true);
    this.selectedLead.set(null);
    this.createSuccess.set(null);
    this.createError.set('');
    this.createFieldErrors.set({});
    this.uncertainSubmission.set(false);
    this.frozenSubmission = null;
    this.assigneeExplicit = false;
    this.draftTimezone = this.workspaceTimezone.timezone() || '';
    this.timezoneReviewRequired.set(false);
    this.leadSearch.setValue('', { emitEvent: false });
    this.leadOptions.set([]);
    this.createForm.reset(
      {
        date: this.draftTimezone ? tomorrowAtNine(this.draftTimezone) : '',
        time: '09:00',
        assignedUserId: '',
        contactMethod: 'phone_call',
        purpose: '',
        remarks: '',
        priority: 'normal',
      },
      { emitEvent: false },
    );
    this.clearDueDisambiguation();
    this.prefillAssignee();
    this.requestLeadOptions('', 1, false);
    if (!this.assignees().length && !this.assigneesLoading()) this.loadAssignees();
    queueMicrotask(() => this.leadSearchInput()?.nativeElement.focus());
  }

  protected closeCreate(): void {
    if (this.saving()) return;
    if (this.uncertainSubmission() && typeof window !== 'undefined') {
      const leave = window.confirm(
        'This Follow-up submission has an uncertain outcome. Closing removes the exact safe-retry request from this page. Close anyway?',
      );
      if (!leave) return;
    }
    this.modalOpen.set(false);
    this.frozenSubmission = null;
    this.uncertainSubmission.set(false);
  }

  protected chooseLead(lead: EligibleFollowUpLead): void {
    this.selectedLead.set(lead);
    this.createError.set('');
    this.prefillAssignee();
  }

  protected changeLead(): void {
    if (this.saving() || this.uncertainSubmission()) return;
    this.selectedLead.set(null);
    this.createError.set('');
    this.requestLeadOptions(this.leadSearch.value, 1, false);
    queueMicrotask(() => this.leadSearchInput()?.nativeElement.focus());
  }

  protected loadMoreLeads(): void {
    if (this.leadOptionsLoading() || this.leadOptions().length >= this.leadTotal()) return;
    this.requestLeadOptions(this.leadSearch.value, this.leadPage() + 1, true);
  }

  protected assigneeChanged(): void {
    this.assigneeExplicit = true;
  }

  protected submitCreate(): void {
    if (this.saving() || this.uncertainSubmission() || this.createSuccess()) return;
    const lead = this.selectedLead();
    if (!lead) {
      this.createError.set('Select an eligible Lead before creating the Follow-up.');
      return;
    }
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.createError.set('Review the highlighted Follow-up fields.');
      return;
    }
    if (!this.workspaceTimezone.configured()) {
      this.createError.set(
        'The clinic timezone must be configured before a new Follow-up can be scheduled.',
      );
      return;
    }
    if (this.timezoneReviewRequired()) {
      this.createError.set(
        'The clinic timezone changed while this draft was open. Review and confirm the date and time before submitting.',
      );
      return;
    }
    const value = this.createForm.getRawValue();
    const conversion = zonedDateTimeToIso(
      value.date,
      value.time,
      this.workspaceTimezone.timezone() || '',
      this.selectedDueOffset(),
    );
    if (conversion.error || !conversion.iso) {
      this.dueOccurrences.set(conversion.occurrences || []);
      this.createFieldErrors.set({ due_at: conversion.error || 'Enter a valid due time.' });
      return;
    }
    const payload: FollowUpCreateRequest = {
      lead_id: lead.id,
      due_at: conversion.iso,
      assigned_user_id: value.assignedUserId,
      contact_method: value.contactMethod,
      purpose: value.purpose.trim().replace(/\s+/g, ' '),
      remarks: value.remarks.trim() || null,
      priority: value.priority,
    };
    this.frozenSubmission = {
      key: this.newIdempotencyKey(),
      payload: Object.freeze(JSON.parse(JSON.stringify(payload)) as FollowUpCreateRequest),
      workspaceId: this.auth.selectedWorkspace()?.id || '',
    };
    this.runCreate(this.frozenSubmission);
  }

  protected retrySameSubmission(): void {
    if (!this.uncertainSubmission() || !this.frozenSubmission || this.saving()) return;
    this.runCreate(this.frozenSubmission);
  }

  protected confirmTimezoneReview(): void {
    this.draftTimezone = this.workspaceTimezone.timezone() || '';
    this.timezoneReviewRequired.set(false);
    this.clearDueDisambiguation();
    this.createError.set('');
  }

  protected chooseDueOffset(offset: string): void {
    this.selectedDueOffset.set(offset);
    this.createFieldErrors.update((errors) => ({ ...errors, due_at: '' }));
  }

  protected fieldError(field: string): string {
    const backend = this.createFieldErrors()[field];
    if (backend) return backend;
    const controls = {
      assigned_user_id: this.createForm.controls.assignedUserId,
      contact_method: this.createForm.controls.contactMethod,
      purpose: this.createForm.controls.purpose,
      remarks: this.createForm.controls.remarks,
      priority: this.createForm.controls.priority,
      due_at: this.createForm.controls.date,
    } as const;
    const control = controls[field as keyof typeof controls];
    if (!control || !(control.touched || control.dirty)) return '';
    if (control.hasError('required')) return 'This field is required.';
    if (control.hasError('maxlength')) return 'This value is too long.';
    return '';
  }

  protected viewLabel(view: FollowUpView): string {
    return {
      all_pending: 'All Pending',
      today: 'Today',
      overdue: 'Overdue',
      upcoming: 'Upcoming',
      completed: 'Completed',
      cancelled: 'Cancelled',
    }[view];
  }

  protected label(value: string | null): string {
    if (!value) return 'Not recorded';
    return value
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  protected displayTimezone(task: FollowUpTask): string {
    return task.timezone || this.workspaceTimezone.timezone() || 'UTC';
  }

  protected displayTimezoneLabel(task: FollowUpTask): string {
    if (task.timezone) return `${task.timezone} (scheduling snapshot)`;
    if (this.workspaceTimezone.timezone()) {
      return `${this.workspaceTimezone.timezone()} (current clinic display zone; original unavailable)`;
    }
    return 'UTC (display zone; original unavailable)';
  }

  protected formatDue(task: FollowUpTask): string {
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: this.displayTimezone(task),
      }).format(new Date(task.due_at));
    } catch {
      return task.due_at;
    }
  }

  protected formatOutcomeTime(task: FollowUpTask): string {
    if (!task.outcome) return '';
    return this.formatInTimezone(task.outcome.occurred_at, this.outcomeTimezone(task));
  }

  protected outcomeTimezoneLabel(task: FollowUpTask): string {
    if (this.workspaceTimezone.timezone())
      return `${this.workspaceTimezone.timezone()} (current clinic display zone)`;
    if (task.timezone) return `${task.timezone} (Follow-up scheduling snapshot fallback)`;
    return 'UTC fallback (clinic and historical timezone unavailable)';
  }

  protected openOutcome(task: FollowUpTask): void {
    if (
      !task.capabilities.can_record_outcome ||
      !['pending', 'in_progress'].includes(task.status)
    ) {
      return;
    }
    this.outcomeTaskId.set(task.id);
  }

  protected closeOutcome(): void {
    this.outcomeTaskId.set(null);
  }

  protected outcomeSaved(response: FollowUpOutcomeResponse): void {
    this.notice.set(
      response.data.idempotent_replay
        ? 'Follow-up outcome recovered successfully.'
        : response.message || 'Follow-up outcome recorded.',
    );
    this.reloadList.next();
  }

  protected hasActiveFilters(): boolean {
    const value = this.filters.getRawValue();
    return Boolean(value.search || value.assigneeId || value.contactMethod || value.priority);
  }

  private filtersFromQuery(params: import('@angular/router').ParamMap): FollowUpListFilters {
    const requestedView = params.get('view');
    const view = FOLLOW_UP_VIEWS.includes(requestedView as FollowUpView)
      ? (requestedView as FollowUpView)
      : 'all_pending';
    const requestedContact = params.get('contact_method');
    const contactMethod = FOLLOW_UP_CONTACT_METHODS.includes(
      requestedContact as FollowUpContactMethod,
    )
      ? (requestedContact as FollowUpContactMethod)
      : undefined;
    const requestedPriority = params.get('priority');
    const priority = FOLLOW_UP_PRIORITIES.includes(requestedPriority as FollowUpPriority)
      ? (requestedPriority as FollowUpPriority)
      : undefined;
    const page = Math.max(1, Number(params.get('page')) || 1);
    return {
      view,
      page,
      size: PAGE_SIZE,
      search: params.get('search')?.trim() || undefined,
      assignee_id: params.get('assignee_id') || undefined,
      contact_method: contactMethod,
      priority,
    };
  }

  private syncFilterForm(filters: FollowUpListFilters): void {
    this.filters.setValue(
      {
        search: filters.search || '',
        assigneeId: filters.assignee_id || '',
        contactMethod: filters.contact_method || '',
        priority: filters.priority || '',
      },
      { emitEvent: false },
    );
  }

  private requestLeadOptions(search: string, page: number, append: boolean): void {
    const workspaceId = this.auth.selectedWorkspace()?.id;
    if (!workspaceId || !this.modalOpen()) return;
    this.leadSearchRequests.next({ search: search.trim(), page, append, workspaceId });
  }

  private loadAssignees(): void {
    if (!this.canCreate()) return;
    const workspaceId = this.auth.selectedWorkspace()?.id || '';
    this.assigneesLoading.set(true);
    this.assigneeError.set('');
    this.service
      .eligibleAssignees()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.assigneesLoading.set(false);
          this.assignees.set(data);
          this.prefillAssignee();
        },
        error: (failure: unknown) => {
          if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.assigneesLoading.set(false);
          this.assigneeError.set(
            followUpErrorDetails(failure, 'Unable to load eligible assignees.').message,
          );
        },
      });
  }

  private prefillAssignee(): void {
    if (this.assigneeExplicit || this.createForm.controls.assignedUserId.value) return;
    const options = this.assignees();
    const currentUser = options.find((candidate) => candidate.id === this.auth.user()?.id);
    const candidate = currentUser || (options.length === 1 ? options[0] : null);
    if (candidate) {
      this.createForm.controls.assignedUserId.setValue(candidate.id, { emitEvent: false });
    }
  }

  private runCreate(submission: FrozenFollowUpSubmission): void {
    this.saving.set(true);
    this.createError.set('');
    this.createFieldErrors.set({});
    this.createForm.disable({ emitEvent: false });
    this.service
      .create(submission.payload, submission.key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (submission.workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.saving.set(false);
          this.frozenSubmission = null;
          this.uncertainSubmission.set(false);
          this.createSuccess.set(response);
          this.notice.set(
            response.data.idempotent_replay
              ? 'Follow-up submission recovered successfully.'
              : response.message || 'Follow-up created.',
          );
          this.reloadList.next();
        },
        error: (failure: unknown) => {
          if (submission.workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
          this.saving.set(false);
          if (this.isUncertainFailure(failure)) {
            this.uncertainSubmission.set(true);
            this.createError.set(
              'The server did not confirm the outcome. The exact request and Idempotency-Key are frozen on this page; use Retry same submission to recover it safely.',
            );
            return;
          }
          this.frozenSubmission = null;
          this.uncertainSubmission.set(false);
          this.createForm.enable({ emitEvent: false });
          this.handleCreateError(failure);
        },
      });
  }

  private handleCreateError(failure: unknown): void {
    const details = followUpErrorDetails(failure, 'Unable to create the Follow-up.');
    this.createFieldErrors.set(details.fieldErrors);
    if (details.code === 'clinic_timezone_not_configured') {
      this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
      this.createError.set(
        'The clinic timezone is not configured. Your Follow-up draft is preserved.',
      );
      return;
    }
    if (details.code === 'scheduling_timezone_offset_mismatch') {
      this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
      this.timezoneReviewRequired.set(true);
      this.createError.set(
        'The clinic timezone or offset changed. Your draft is preserved; review the date and time before submitting again.',
      );
      return;
    }
    if (['lead_converted', 'lead_disqualified', 'lead_archived'].includes(details.code || '')) {
      this.createError.set(
        `${details.message} Choose another eligible Lead; the other Follow-up fields are preserved.`,
      );
      return;
    }
    if (details.code === 'invalid_assignee') {
      this.createError.set(`${details.message}. Review the assignee and try again.`);
      this.assignees.set([]);
      this.createForm.controls.assignedUserId.setValue('', { emitEvent: false });
      this.assigneeExplicit = false;
      this.loadAssignees();
      return;
    }
    if (details.code === 'idempotency_conflict') {
      this.createError.set(
        'The submission key conflicts with a different request. Nothing was retried automatically; review the draft before making a new submission.',
      );
      return;
    }
    this.createError.set(details.message);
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
    return `follow-up-${random}`;
  }

  private clearDueDisambiguation(): void {
    this.dueOccurrences.set([]);
    this.selectedDueOffset.set(null);
    this.createFieldErrors.update((errors) => {
      const { due_at: _dueAt, ...rest } = errors;
      return rest;
    });
  }

  private resetWorkspaceState(): void {
    this.saving.set(false);
    this.createForm.enable({ emitEvent: false });
    this.items.set([]);
    this.total.set(0);
    this.error.set('');
    this.notice.set('');
    this.assignees.set([]);
    this.assigneeError.set('');
    this.leadOptions.set([]);
    this.leadTotal.set(0);
    this.selectedLead.set(null);
    this.modalOpen.set(false);
    this.frozenSubmission = null;
    this.uncertainSubmission.set(false);
    this.createSuccess.set(null);
    this.outcomeTaskId.set(null);
  }

  private outcomeTimezone(task: FollowUpTask): string {
    return this.workspaceTimezone.timezone() || task.timezone || 'UTC';
  }

  private formatInTimezone(value: string, timezone: string): string {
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
}
