import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import {
  Subject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  forkJoin,
  map,
  of,
  startWith,
  switchMap,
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
  BOOKING_VIEWS,
  Booking,
  BookingAction,
  BookingAttendAndConvertRequest,
  BookingAttendAndConvertResult,
  BookingFilters,
  BookingHistoryEvent,
  BookingMutationRequest,
  BookingReference,
  BookingResponse,
  BookingServiceOption,
  BookingStatus,
  BookingView,
  EligibleBookingLead,
} from '../../models/booking.models';
import { bookingErrorDetails } from '../../services/booking-errors';
import { BookingsService } from '../../services/bookings.service';
import {
  CustomerDuplicateResolution,
  PatientListItem,
} from '../../../customers/models/customer.models';
import { CustomersService } from '../../../customers/services/customers.service';
import { LeadsService } from '../../../leads/services/leads.service';

const PAGE_SIZE = 20;
const STATUS_VALUES: readonly BookingStatus[] = [
  'scheduled',
  'confirmed',
  'attended',
  'no_show',
  'cancelled',
  'completed',
];

interface FrozenSubmission {
  kind: 'create' | 'action';
  bookingId: string | null;
  action: BookingAction | null;
  payload: BookingMutationRequest;
  key: string;
  workspaceId: string;
}

interface FrozenPatientConversion {
  bookingId: string;
  payload: Readonly<BookingAttendAndConvertRequest>;
  key: string;
  workspaceId: string;
}

function tomorrow(timezone: string): string {
  const local = instantToZonedLocalValue(new Date(), timezone).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(local);
  if (!match) return '';
  return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3] + 1)).toISOString().slice(0, 10);
}

@Component({
  selector: 'app-booking-list',
  imports: [ReactiveFormsModule, RouterLink, NgTemplateOutlet],
  templateUrl: './booking-list.component.html',
  styleUrl: './booking-list.component.css',
})
export class BookingListComponent {
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(BookingsService);
  private readonly customers = inject(CustomersService);
  private readonly leads = inject(LeadsService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  protected readonly workspaceTimezone = inject(WorkspaceTimezoneService);
  private readonly modalHeading = viewChild<ElementRef<HTMLElement>>('modalHeading');

  protected readonly views = BOOKING_VIEWS;
  protected readonly statuses = STATUS_VALUES;
  protected readonly permissions = PERMISSIONS;
  protected readonly items = signal<Booking[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly errorCode = signal<string | null>(null);
  protected readonly notice = signal('');
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly listTimezone = signal('UTC');
  protected readonly activeView = signal<BookingView>('today');
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly canCreate = computed(() => this.auth.hasPermission(PERMISSIONS.leadsUpdate));
  protected readonly canManageTimezone = computed(() =>
    this.auth.hasPermission(PERMISSIONS.tenantSettingsManage),
  );

  protected readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    serviceId: new FormControl<number | null>(null),
    responsibleUserId: new FormControl('', { nonNullable: true }),
    status: new FormControl<BookingStatus | ''>('', { nonNullable: true }),
    dateFrom: new FormControl('', { nonNullable: true }),
    dateTo: new FormControl('', { nonNullable: true }),
  });
  protected readonly services = signal<BookingServiceOption[]>([]);
  protected readonly assignees = signal<BookingReference[]>([]);
  protected readonly selectorError = signal('');

  protected readonly createOpen = signal(false);
  protected readonly leadSearch = new FormControl('', { nonNullable: true });
  protected readonly eligibleLeads = signal<EligibleBookingLead[]>([]);
  protected readonly eligibleLeadPage = signal(1);
  protected readonly eligibleLeadTotal = signal(0);
  protected readonly eligibleLeadLoading = signal(false);
  protected readonly eligibleLeadError = signal('');
  protected readonly selectedLead = signal<EligibleBookingLead | null>(null);
  protected readonly scheduleOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly selectedScheduleOffset = signal<string | null>(null);

  protected readonly detailOpen = signal(false);
  protected readonly detail = signal<Booking | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly detailError = signal('');
  protected readonly history = signal<BookingHistoryEvent[]>([]);
  protected readonly historyTotal = signal(0);
  protected readonly historyPage = signal(1);
  protected readonly historyPageCount = computed(() =>
    Math.max(1, Math.ceil(this.historyTotal() / PAGE_SIZE)),
  );

  protected readonly action = signal<BookingAction | null>(null);
  protected readonly actionOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly selectedActionOffset = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly mutationError = signal('');
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly uncertainSubmission = signal(false);
  protected readonly timezoneReviewRequired = signal(false);
  protected readonly conversionOpen = signal(false);
  protected readonly conversionLoading = signal(false);
  protected readonly conversionContext = signal<Booking | null>(null);
  protected readonly conversionLeadRowVersion = signal<number | null>(null);
  protected readonly conversionSaving = signal(false);
  protected readonly conversionError = signal('');
  protected readonly conversionFieldErrors = signal<Record<string, string>>({});
  protected readonly conversionUncertain = signal(false);
  protected readonly conversionResult = signal<BookingAttendAndConvertResult | null>(null);
  protected readonly conversionOccurrences = signal<readonly ZonedDateTimeOccurrence[]>([]);
  protected readonly selectedConversionOffset = signal<string | null>(null);
  protected readonly candidateSearch = new FormControl('', { nonNullable: true });
  protected readonly candidates = signal<PatientListItem[]>([]);
  protected readonly candidatePage = signal(1);
  protected readonly candidateTotal = signal(0);
  protected readonly candidateLoading = signal(false);
  protected readonly candidateError = signal('');
  protected readonly selectedPatient = signal<PatientListItem | null>(null);
  protected readonly canSearchPatients = computed(() =>
    this.auth.hasPermission(PERMISSIONS.customersView),
  );
  private readonly reload = new Subject<void>();
  private readonly leadSearchRequest = new Subject<{
    search: string;
    page: number;
    append: boolean;
    workspaceId: string;
  }>();
  private readonly candidateSearchRequest = new Subject<{
    bookingId: string;
    search: string;
    page: number;
    append: boolean;
    workspaceId: string;
  }>();
  private frozenSubmission: FrozenSubmission | null = null;
  private frozenConversion: FrozenPatientConversion | null = null;
  private draftTimezone = '';
  private lastWorkspaceId: string | null = null;
  private requestedBookingId: string | null = null;
  private lastOpenedBookingId: string | null = null;

  protected readonly createForm = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    time: new FormControl('09:00', { nonNullable: true, validators: [Validators.required] }),
    duration: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(5),
      Validators.max(1440),
    ]),
    serviceId: new FormControl<number | null>(null, Validators.required),
    responsibleUserId: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    remarks: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(10_000)] }),
  });

  protected readonly actionForm = new FormGroup({
    date: new FormControl('', { nonNullable: true }),
    time: new FormControl('', { nonNullable: true }),
    duration: new FormControl<number | null>(null, [Validators.min(5), Validators.max(1440)]),
    serviceId: new FormControl<number | null>(null),
    responsibleUserId: new FormControl('', { nonNullable: true }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(10_000)] }),
    remarks: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(10_000)] }),
    attendanceConfirmed: new FormControl(false, { nonNullable: true }),
  });

  protected readonly conversionForm = new FormGroup({
    attendanceDate: new FormControl('', { nonNullable: true }),
    attendanceTime: new FormControl('', { nonNullable: true }),
    attendanceRemarks: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(10_000)],
    }),
    combinedConfirmed: new FormControl(false, { nonNullable: true }),
    duplicateResolution: new FormControl<CustomerDuplicateResolution>('create_new', {
      nonNullable: true,
    }),
    pendingTaskDisposition: new FormControl<'cancel' | 'retain'>('cancel', { nonNullable: true }),
    pendingTaskReason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
    conversionReason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
  });

  constructor() {
    combineLatest([this.route.queryParamMap, this.reload.pipe(startWith(undefined))])
      .pipe(
        switchMap(([params]) => {
          this.requestedBookingId = params.get('booking_id');
          const filters = this.filtersFromQuery(params);
          this.syncFilters(filters);
          this.activeView.set(filters.view);
          this.page.set(filters.page);
          this.loading.set(true);
          this.error.set('');
          this.errorCode.set(null);
          const workspaceId = this.workspaceId();
          return this.service.list(filters).pipe(
            map((response) => ({ response, failure: null as unknown, workspaceId })),
            catchError((failure: unknown) => of({ response: null, failure, workspaceId })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, failure, workspaceId }) => {
        if (workspaceId !== this.workspaceId()) return;
        this.loading.set(false);
        if (failure) {
          const details = bookingErrorDetails(failure, 'Unable to load Bookings.');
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
        this.listTimezone.set(data.timezone || 'UTC');
        const bookingId = this.requestedBookingId;
        if (bookingId && bookingId !== this.lastOpenedBookingId) {
          this.lastOpenedBookingId = bookingId;
          queueMicrotask(() => this.openDetail(bookingId));
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { booking_id: null },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        }
      });

    this.filters.controls.search.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());

    this.leadSearch.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => this.requestEligibleLeads(search, 1, false));

    this.candidateSearch.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => this.requestPatientCandidates(search, 1, false));

    this.leadSearchRequest
      .pipe(
        switchMap((request) => {
          this.eligibleLeadLoading.set(true);
          this.eligibleLeadError.set('');
          return this.service.eligibleLeads(request.search, request.page, PAGE_SIZE).pipe(
            map((response) => ({ response, failure: null as unknown, request })),
            catchError((failure: unknown) => of({ response: null, failure, request })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, failure, request }) => {
        if (request.workspaceId !== this.workspaceId()) return;
        this.eligibleLeadLoading.set(false);
        if (failure) {
          this.eligibleLeadError.set(
            bookingErrorDetails(failure, 'Unable to search eligible Leads.').message,
          );
          return;
        }
        const data = response!.data;
        const merged = request.append ? [...this.eligibleLeads(), ...data.items] : data.items;
        this.eligibleLeads.set(
          merged.filter(
            (item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index,
          ),
        );
        this.eligibleLeadPage.set(data.page);
        this.eligibleLeadTotal.set(data.total);
      });

    this.candidateSearchRequest
      .pipe(
        switchMap((request) => {
          this.candidateLoading.set(true);
          this.candidateError.set('');
          return this.customers
            .patientCandidates(request.bookingId, request.page, PAGE_SIZE, request.search)
            .pipe(
              map((response) => ({ response, failure: null as unknown, request })),
              catchError((failure: unknown) => of({ response: null, failure, request })),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, failure, request }) => {
        if (
          request.workspaceId !== this.workspaceId() ||
          request.bookingId !== this.conversionContext()?.id
        )
          return;
        this.candidateLoading.set(false);
        if (failure) {
          this.candidateError.set(
            bookingErrorDetails(failure, 'Unable to search existing Patients.').message,
          );
          return;
        }
        const data = response!.data;
        const merged = request.append ? [...this.candidates(), ...data.items] : data.items;
        this.candidates.set(
          merged.filter(
            (item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index,
          ),
        );
        this.candidatePage.set(data.page);
        this.candidateTotal.set(data.total);
      });

    for (const control of [this.createForm.controls.date, this.createForm.controls.time]) {
      control.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.clearScheduleChoice());
    }
    for (const control of [this.actionForm.controls.date, this.actionForm.controls.time]) {
      control.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.clearActionScheduleChoice());
    }

    effect(() => {
      const workspaceId = this.auth.selectedWorkspace()?.id || null;
      if (workspaceId === this.lastWorkspaceId) return;
      this.lastWorkspaceId = workspaceId;
      this.closeAll(true);
      this.items.set([]);
      this.history.set([]);
      this.services.set([]);
      this.assignees.set([]);
      if (workspaceId) {
        this.loadSelectors();
        this.reload.next();
      }
    });

    effect(() => {
      this.workspaceTimezone.revision();
      const timezone = this.workspaceTimezone.timezone() || '';
      if (
        (this.createOpen() || this.action() === 'reschedule' || this.action() === 'rebook') &&
        this.draftTimezone &&
        timezone !== this.draftTimezone
      ) {
        this.timezoneReviewRequired.set(true);
        this.clearScheduleChoice();
        this.clearActionScheduleChoice();
      }
    });
  }

  protected selectView(view: BookingView): void {
    const status = this.filters.controls.status.value;
    if (status && !this.isStatusAllowed(view, status)) {
      this.filters.controls.status.setValue('', { emitEvent: false });
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        view,
        page: 1,
        status: status && this.isStatusAllowed(view, status) ? status : null,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected applyFilters(): void {
    const value = this.filters.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        search: value.search.trim() || null,
        service_id: value.serviceId || null,
        responsible_user_id: value.responsibleUserId || null,
        status: value.status || null,
        date_from: value.dateFrom || null,
        date_to: value.dateTo || null,
        page: 1,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected clearFilters(): void {
    this.filters.reset(
      { search: '', serviceId: null, responsibleUserId: '', status: '', dateFrom: '', dateTo: '' },
      { emitEvent: false },
    );
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        search: null,
        service_id: null,
        responsible_user_id: null,
        status: null,
        date_from: null,
        date_to: null,
        page: 1,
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

  protected openCreate(): void {
    if (!this.canCreate()) return;
    const timezone = this.workspaceTimezone.timezone() || '';
    this.createOpen.set(true);
    this.detailOpen.set(false);
    this.selectedLead.set(null);
    this.leadSearch.setValue('', { emitEvent: false });
    this.createForm.reset({
      date: timezone ? tomorrow(timezone) : '',
      time: '09:00',
      duration: null,
      serviceId: null,
      responsibleUserId: this.defaultAssignee(),
      remarks: '',
    });
    this.resetMutationState();
    this.draftTimezone = timezone;
    this.requestEligibleLeads('', 1, false);
    this.focusModal();
  }

  protected selectLead(lead: EligibleBookingLead): void {
    this.selectedLead.set(lead);
    if (
      lead.service_interest_id &&
      this.services().some((item) => item.id === lead.service_interest_id)
    ) {
      this.createForm.controls.serviceId.setValue(lead.service_interest_id);
    }
  }

  protected loadMoreLeads(): void {
    if (this.eligibleLeads().length >= this.eligibleLeadTotal() || this.eligibleLeadLoading())
      return;
    this.requestEligibleLeads(this.leadSearch.value, this.eligibleLeadPage() + 1, true);
  }

  protected submitCreate(): void {
    if (this.saving() || this.uncertainSubmission()) return;
    if (!this.workspaceTimezone.configured() || !this.workspaceTimezone.timezone()) {
      this.mutationError.set('Configure the clinic timezone before scheduling a booking.');
      return;
    }
    if (this.timezoneReviewRequired()) {
      this.mutationError.set(
        'The clinic timezone changed. Review the scheduling time before saving.',
      );
      return;
    }
    if (this.createForm.invalid || !this.selectedLead()) {
      this.createForm.markAllAsTouched();
      this.mutationError.set(
        this.selectedLead() ? 'Review the highlighted booking fields.' : 'Select an eligible Lead.',
      );
      return;
    }
    const value = this.createForm.getRawValue();
    const scheduledAt = this.convertSchedule(
      value.date,
      value.time,
      this.workspaceTimezone.timezone()!,
      'create',
    );
    if (!scheduledAt || value.duration === null || value.serviceId === null) return;
    this.freezeAndRun({
      kind: 'create',
      bookingId: null,
      action: null,
      payload: {
        lead_id: this.selectedLead()!.id,
        scheduled_at: scheduledAt,
        duration_minutes: value.duration,
        responsible_user_id: value.responsibleUserId,
        service_id: value.serviceId,
        timezone: this.workspaceTimezone.timezone()!,
        remarks: value.remarks.trim() || null,
      },
    });
  }

  protected openDetail(bookingId: string): void {
    this.createOpen.set(false);
    this.detailOpen.set(true);
    this.action.set(null);
    this.detail.set(null);
    this.history.set([]);
    this.detailLoading.set(true);
    this.detailError.set('');
    const workspaceId = this.workspaceId();
    forkJoin({
      detail: this.service.detail(bookingId),
      history: this.service.history(bookingId, 1, PAGE_SIZE),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (workspaceId !== this.workspaceId()) return;
          this.detailLoading.set(false);
          this.detail.set(result.detail.data.booking);
          this.history.set(result.history.data.items);
          this.historyTotal.set(result.history.data.total);
          this.historyPage.set(result.history.data.page);
          this.focusModal();
        },
        error: (failure: unknown) => {
          if (workspaceId !== this.workspaceId()) return;
          this.detailLoading.set(false);
          this.detailError.set(
            bookingErrorDetails(failure, 'Unable to load booking details and history.').message,
          );
        },
      });
  }

  protected loadHistoryPage(page: number): void {
    const bookingId = this.detail()?.id;
    if (!bookingId || page < 1 || page > this.historyPageCount() || page === this.historyPage()) {
      return;
    }
    const workspaceId = this.workspaceId();
    this.detailLoading.set(true);
    this.service
      .history(bookingId, page, PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (workspaceId !== this.workspaceId()) return;
          this.detailLoading.set(false);
          this.history.set(response.data.items);
          this.historyTotal.set(response.data.total);
          this.historyPage.set(response.data.page);
        },
        error: (failure: unknown) => {
          if (workspaceId !== this.workspaceId()) return;
          this.detailLoading.set(false);
          this.detailError.set(
            bookingErrorDetails(failure, 'Unable to load booking history.').message,
          );
        },
      });
  }

  protected openPatientConversion(bookingId: string): void {
    if (this.conversionSaving() || this.conversionUncertain()) return;
    this.createOpen.set(false);
    this.detailOpen.set(true);
    this.action.set(null);
    this.conversionOpen.set(true);
    this.conversionLoading.set(true);
    this.conversionContext.set(null);
    this.conversionLeadRowVersion.set(null);
    this.conversionError.set('');
    this.conversionFieldErrors.set({});
    this.conversionResult.set(null);
    this.notice.set('');
    this.candidates.set([]);
    this.candidateTotal.set(0);
    this.selectedPatient.set(null);
    this.candidateSearch.setValue('', { emitEvent: false });
    this.conversionOccurrences.set([]);
    this.selectedConversionOffset.set(null);
    this.conversionForm.reset({
      attendanceDate: '',
      attendanceTime: '',
      attendanceRemarks: '',
      combinedConfirmed: false,
      duplicateResolution: 'create_new',
      pendingTaskDisposition: 'cancel',
      pendingTaskReason: '',
      conversionReason: '',
    });
    const workspaceId = this.workspaceId();
    this.service
      .detail(bookingId)
      .pipe(
        switchMap((response) =>
          this.leads
            .get(response.data.booking.lead.id)
            .pipe(map((leadResponse) => ({ bookingResponse: response, leadResponse }))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ bookingResponse, leadResponse }) => {
          if (workspaceId !== this.workspaceId()) return;
          this.conversionLoading.set(false);
          this.conversionContext.set(bookingResponse.data.booking);
          this.conversionLeadRowVersion.set(leadResponse.data.row_version);
          this.detail.set(bookingResponse.data.booking);
          if (this.requiresNewAttendance(bookingResponse.data.booking)) {
            const localNow = instantToZonedLocalValue(
              new Date(),
              this.bookingZone(bookingResponse.data.booking),
            );
            this.conversionForm.patchValue({
              attendanceDate: localNow.slice(0, 10),
              attendanceTime: localNow.slice(11, 16),
            });
          }
          if (!this.canUseCombinedConversion(bookingResponse.data.booking)) {
            this.conversionError.set(
              this.patientConversionBlockingMessage(bookingResponse.data.booking),
            );
          }
          this.focusModal();
        },
        error: (failure: unknown) => {
          if (workspaceId !== this.workspaceId()) return;
          this.conversionLoading.set(false);
          this.conversionError.set(
            bookingErrorDetails(failure, 'Unable to load fresh conversion context.').message,
          );
        },
      });
  }

  protected choosePatientResolution(resolution: CustomerDuplicateResolution): void {
    if (this.conversionSaving() || this.conversionUncertain()) return;
    if (this.conversionContext()?.patient_conversion_completed) return;
    if (resolution === 'link_existing' && !this.canSearchPatients()) return;
    this.conversionForm.controls.duplicateResolution.setValue(resolution);
    this.selectedPatient.set(null);
    this.conversionError.set('');
    if (resolution === 'link_existing') this.requestPatientCandidates('', 1, false);
  }

  protected selectPatient(patient: PatientListItem): void {
    this.selectedPatient.set(patient);
    this.conversionFieldErrors.update((errors) => ({ ...errors, existing_patient_id: '' }));
  }

  protected loadMoreCandidates(): void {
    if (this.candidateLoading() || this.candidates().length >= this.candidateTotal()) return;
    this.requestPatientCandidates(this.candidateSearch.value, this.candidatePage() + 1, true);
  }

  protected submitPatientConversion(): void {
    const context = this.conversionContext();
    if (
      !context ||
      this.conversionLeadRowVersion() === null ||
      !this.canUseCombinedConversion(context) ||
      this.conversionSaving() ||
      this.conversionUncertain()
    )
      return;
    const value = this.conversionForm.getRawValue();
    const attendanceRequired = this.requiresNewAttendance(context);
    const alreadyConverted = context.patient_conversion_completed;
    if (attendanceRequired && !value.combinedConfirmed) {
      this.conversionFieldErrors.set({
        combinedConfirmed: 'Confirm the combined attendance and Patient operation.',
      });
      return;
    }
    let attendedAt: string | null = null;
    if (attendanceRequired) {
      attendedAt = this.convertSchedule(
        value.attendanceDate,
        value.attendanceTime,
        this.bookingZone(context),
        'conversion',
      );
      if (!attendedAt) return;
    }
    if (
      !alreadyConverted &&
      value.duplicateResolution === 'link_existing' &&
      !this.selectedPatient()
    ) {
      this.conversionFieldErrors.set({
        existing_patient_id: 'Select the existing Patient to link.',
      });
      return;
    }
    if (this.conversionForm.invalid) {
      this.conversionForm.markAllAsTouched();
      this.conversionError.set('Review the conversion fields.');
      return;
    }
    const payload: BookingAttendAndConvertRequest = {
      lead_row_version: this.conversionLeadRowVersion()!,
      booking_row_version: context.row_version,
      ...(attendanceRequired
        ? {
            attended_at: attendedAt!,
            attendance_remarks: value.attendanceRemarks.trim() || null,
          }
        : {}),
      ...(!alreadyConverted
        ? {
            duplicate_resolution: value.duplicateResolution,
            existing_patient_id:
              value.duplicateResolution === 'link_existing' ? this.selectedPatient()!.id : null,
            pending_acquisition_task_disposition: value.pendingTaskDisposition,
            pending_task_reason: value.pendingTaskReason.trim() || null,
            conversion_reason: value.conversionReason.trim() || null,
          }
        : {}),
    };
    this.frozenConversion = {
      bookingId: context.id,
      payload: Object.freeze(JSON.parse(JSON.stringify(payload)) as BookingAttendAndConvertRequest),
      key: this.newConversionKey(),
      workspaceId: this.workspaceId(),
    };
    this.runPatientConversion(this.frozenConversion);
  }

  protected retrySamePatientConversion(): void {
    if (!this.frozenConversion || !this.conversionUncertain() || this.conversionSaving()) return;
    this.runPatientConversion(this.frozenConversion);
  }

  protected closePatientConversion(): void {
    if (this.conversionSaving() || this.conversionUncertain()) return;
    this.resetPatientConversion();
  }

  protected conversionFieldError(field: string): string {
    return this.conversionFieldErrors()[field] || '';
  }

  protected chooseConversionOffset(offset: string): void {
    this.selectedConversionOffset.set(offset);
    this.conversionFieldErrors.update((errors) => ({ ...errors, attended_at: '' }));
  }

  protected canUseCombinedConversion(booking: Booking): boolean {
    return (
      booking.capabilities.can_mark_attended_and_convert === true ||
      booking.capabilities.can_convert_attended_booking === true
    );
  }

  protected shouldExplainCombinedBlock(booking: Booking): boolean {
    if (!['scheduled', 'confirmed', 'attended'].includes(booking.status)) return false;
    if (this.canUseCombinedConversion(booking)) return false;
    return (
      booking.capabilities.attend_and_convert_blocking_reason !== 'already_attended_and_converted'
    );
  }

  protected requiresNewAttendance(booking: Booking): boolean {
    return booking.status !== 'attended' && booking.capabilities.can_mark_attended_and_convert;
  }

  protected combinedActionLabel(booking: Booking): string {
    return booking.status === 'scheduled' || booking.status === 'confirmed'
      ? 'Mark Attended & Convert to Patient'
      : 'Convert to Patient';
  }

  protected bookingDisplayLabel(booking: Booking): string {
    return booking.patient_display_label || this.label(booking.status);
  }

  protected bookingDisplayState(booking: Booking): string {
    return booking.patient_display_state || booking.status;
  }

  protected patientConversionBlockingMessage(booking: Booking): string {
    const reason = booking.capabilities.attend_and_convert_blocking_reason;
    const messages: Record<string, string> = {
      already_attended_and_converted:
        'Attendance and Patient conversion are already recorded for this Booking.',
      clinic_intake_not_enabled:
        'Attendance-based Patient conversion is not enabled for this workspace.',
      missing_attendance_evidence: 'The Booking does not contain complete attendance evidence.',
      lead_archived: 'The source Lead is archived.',
      lead_disqualified: 'The source Lead is disqualified.',
      booking_update_not_authorized: 'The backend has not authorized you to update this Booking.',
      conversion_not_authorized: 'The backend has not authorized you to convert this record.',
      booking_concluded:
        'This concluded Booking cannot use the combined attendance and Patient operation.',
      invalid_booking_transition:
        'This Booking is not in a state supported by the combined operation.',
    };
    if (reason) {
      return (
        messages[reason] || `Attendance and Patient conversion are blocked: ${this.label(reason)}.`
      );
    }
    if (
      typeof booking.capabilities.can_mark_attended_and_convert !== 'boolean' ||
      typeof booking.capabilities.can_convert_attended_booking !== 'boolean'
    ) {
      return 'The backend response did not include the combined attendance and Patient capabilities. Refresh after the matching backend version is available.';
    }
    return 'The backend did not authorize the combined attendance and Patient operation and did not provide a blocking reason.';
  }

  protected startAction(action: BookingAction): void {
    const booking = this.detail();
    if (!booking || !this.actionAllowed(booking, action)) return;
    const zone =
      action === 'attend' ? this.bookingZone(booking) : this.workspaceTimezone.timezone() || '';
    const schedule =
      action === 'reschedule' || action === 'rebook'
        ? instantToZonedLocalValue(booking.scheduled_at, zone || this.bookingZone(booking))
        : action === 'attend'
          ? instantToZonedLocalValue(new Date(), zone)
          : '';
    this.action.set(action);
    this.actionForm.reset({
      date: schedule.slice(0, 10),
      time: schedule.slice(11, 16),
      duration: action === 'reschedule' || action === 'rebook' ? booking.duration_minutes : null,
      serviceId: action === 'rebook' ? Number(booking.service?.id) || null : null,
      responsibleUserId: action === 'rebook' ? String(booking.responsible_user.id) : '',
      reason: '',
      remarks: '',
      attendanceConfirmed: false,
    });
    this.resetMutationState();
    this.draftTimezone = this.workspaceTimezone.timezone() || '';
    this.focusModal();
  }

  protected closeAction(): void {
    if (this.saving()) return;
    this.action.set(null);
    this.resetMutationState();
  }

  protected submitAction(): void {
    const booking = this.detail();
    const action = this.action();
    if (!booking || !action || this.saving() || this.uncertainSubmission()) return;
    const value = this.actionForm.getRawValue();
    let payload: Exclude<BookingMutationRequest, { lead_id: string }>;
    if (action === 'confirm') {
      payload = { row_version: booking.row_version, remarks: value.remarks.trim() || null };
    } else if (action === 'cancel' || action === 'no-show') {
      if (!value.reason.trim()) {
        this.fieldErrors.set({ reason: 'A reason is required.' });
        return;
      }
      payload = { row_version: booking.row_version, reason: value.reason.trim() };
    } else if (action === 'attend') {
      if (!value.attendanceConfirmed) {
        this.fieldErrors.set({
          attendanceConfirmed: 'Confirm that attendance should be recorded.',
        });
        return;
      }
      const attendedAt = this.convertSchedule(
        value.date,
        value.time,
        this.bookingZone(booking),
        'action',
      );
      if (!attendedAt) return;
      payload = {
        row_version: booking.row_version,
        attended_at: attendedAt,
        remarks: value.remarks.trim() || null,
      };
    } else {
      if (!this.workspaceTimezone.configured() || !this.workspaceTimezone.timezone()) {
        this.mutationError.set('Configure the clinic timezone before scheduling a booking.');
        return;
      }
      if (this.timezoneReviewRequired()) {
        this.mutationError.set(
          'The clinic timezone changed. Review the scheduling time before saving.',
        );
        return;
      }
      if (
        !value.reason.trim() ||
        value.duration === null ||
        value.duration < 5 ||
        value.duration > 1440
      ) {
        this.fieldErrors.set({
          reason: !value.reason.trim() ? 'A reason is required.' : '',
          duration_minutes: 'Enter a duration from 5 to 1440 minutes.',
        });
        return;
      }
      const scheduledAt = this.convertSchedule(
        value.date,
        value.time,
        this.workspaceTimezone.timezone()!,
        'action',
      );
      if (!scheduledAt) return;
      if (action === 'reschedule') {
        payload = {
          row_version: booking.row_version,
          scheduled_at: scheduledAt,
          duration_minutes: value.duration,
          reason: value.reason.trim(),
          timezone: this.workspaceTimezone.timezone()!,
        };
      } else {
        if (!value.responsibleUserId || value.serviceId === null) {
          this.fieldErrors.set({ rebook: 'Service and responsible staff are required.' });
          return;
        }
        payload = {
          row_version: booking.row_version,
          scheduled_at: scheduledAt,
          duration_minutes: value.duration,
          reason: value.reason.trim(),
          timezone: this.workspaceTimezone.timezone()!,
          responsible_user_id: value.responsibleUserId,
          service_id: value.serviceId,
          remarks: value.remarks.trim() || null,
        };
      }
    }
    this.freezeAndRun({
      kind: 'action',
      bookingId: booking.id,
      action,
      payload: payload as BookingMutationRequest,
    });
  }

  protected retrySameSubmission(): void {
    if (!this.frozenSubmission || !this.uncertainSubmission() || this.saving()) return;
    this.runSubmission(this.frozenSubmission);
  }

  protected confirmTimezoneReview(): void {
    this.draftTimezone = this.workspaceTimezone.timezone() || '';
    this.timezoneReviewRequired.set(false);
    this.mutationError.set('');
    this.clearScheduleChoice();
    this.clearActionScheduleChoice();
  }

  protected chooseOffset(kind: 'create' | 'action', offset: string): void {
    if (kind === 'create') this.selectedScheduleOffset.set(offset);
    else this.selectedActionOffset.set(offset);
    this.fieldErrors.update((errors) => ({ ...errors, scheduled_at: '' }));
  }

  protected closeAll(force = false): void {
    if (!force && (this.saving() || this.conversionSaving() || this.conversionUncertain())) return;
    this.createOpen.set(false);
    this.detailOpen.set(false);
    this.action.set(null);
    this.detail.set(null);
    this.selectedLead.set(null);
    this.resetMutationState();
    this.resetPatientConversion();
  }

  protected actionAllowed(booking: Booking, action: BookingAction): boolean {
    const capabilities = booking.capabilities;
    return action === 'confirm'
      ? capabilities.can_confirm
      : action === 'reschedule'
        ? capabilities.can_reschedule
        : action === 'cancel'
          ? capabilities.can_cancel
          : action === 'attend'
            ? capabilities.can_mark_attended
            : action === 'no-show'
              ? capabilities.can_mark_no_show
              : capabilities.can_rebook;
  }

  protected hasRowMenuActions(booking: Booking): boolean {
    return (
      booking.capabilities.can_confirm ||
      booking.capabilities.can_mark_attended ||
      this.canUseCombinedConversion(booking) ||
      this.shouldExplainCombinedBlock(booking) ||
      (booking.capabilities.can_view_patient && Boolean(booking.capabilities.existing_patient_id))
    );
  }

  protected hasDetailMenuActions(booking: Booking): boolean {
    return (
      booking.capabilities.can_confirm ||
      booking.capabilities.can_mark_attended ||
      booking.capabilities.can_mark_no_show ||
      booking.capabilities.can_reschedule ||
      booking.capabilities.can_cancel ||
      booking.capabilities.can_rebook ||
      this.canUseCombinedConversion(booking) ||
      this.shouldExplainCombinedBlock(booking)
    );
  }

  @HostListener('document:click', ['$event'])
  protected handleActionMenuClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    const clickedMenu = target?.closest?.(
      'details.booking-action-menu',
    ) as HTMLDetailsElement | null;
    const selectedAction = target?.closest?.(
      '.booking-action-menu-panel button, .booking-action-menu-panel a',
    );

    this.closeActionMenus(selectedAction ? null : clickedMenu);
  }

  @HostListener('document:keydown.escape')
  protected closeActionMenus(except: HTMLDetailsElement | null = null): void {
    for (const menu of this.hostElement.nativeElement.querySelectorAll<HTMLDetailsElement>(
      'details.booking-action-menu[open]',
    )) {
      if (menu !== except) menu.open = false;
    }
  }

  protected bookingZone(booking: Booking): string {
    return booking.timezone || this.listTimezone() || 'UTC';
  }

  protected timezoneLabel(booking: Booking): string {
    return booking.timezone
      ? `${booking.timezone} (scheduling snapshot)`
      : `${this.bookingZone(booking)} (legacy display fallback)`;
  }

  protected formatInstant(value: string | null, timezone: string): string {
    if (!value) return 'Not recorded';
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

  protected durationLabel(value: number | null): string {
    return value === null ? 'Not recorded' : `${value} minutes`;
  }

  protected label(value: string | null): string {
    if (!value) return 'Not recorded';
    return value
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  protected viewLabel(view: BookingView): string {
    return view === 'past_unresolved' ? 'Past — attendance not recorded' : this.label(view);
  }

  protected statusOptions(): readonly BookingStatus[] {
    const view = this.activeView();
    if (view === 'upcoming' || view === 'past_unresolved') return ['scheduled', 'confirmed'];
    if (view === 'attended') return ['attended'];
    if (view === 'no_show') return ['no_show'];
    if (view === 'cancelled') return ['cancelled'];
    return STATUS_VALUES;
  }

  protected endPreview(kind: 'create' | 'action'): string {
    const form = kind === 'create' ? this.createForm : this.actionForm;
    const value = form.getRawValue();
    const timezone = this.workspaceTimezone.timezone() || '';
    if (!timezone || !value.date || !value.time || !value.duration) return '';
    const result = zonedDateTimeToIso(
      value.date,
      value.time,
      timezone,
      kind === 'create' ? this.selectedScheduleOffset() : this.selectedActionOffset(),
    );
    if (!result.iso || result.error) return '';
    return this.formatInstant(
      new Date(new Date(result.iso).getTime() + value.duration * 60_000).toISOString(),
      timezone,
    );
  }

  protected fieldError(field: string): string {
    return this.fieldErrors()[field] || '';
  }

  private filtersFromQuery(params: ParamMap): BookingFilters {
    const requestedView = params.get('view');
    const view = BOOKING_VIEWS.includes(requestedView as BookingView)
      ? (requestedView as BookingView)
      : 'today';
    const requestedStatus = params.get('status');
    const candidateStatus = STATUS_VALUES.includes(requestedStatus as BookingStatus)
      ? (requestedStatus as BookingStatus)
      : '';
    const status =
      candidateStatus && this.isStatusAllowed(view, candidateStatus) ? candidateStatus : '';
    const service = Number(params.get('service_id'));
    const page = Math.max(1, Number(params.get('page')) || 1);
    return {
      view,
      search: params.get('search')?.trim() || '',
      service_id: service > 0 ? service : null,
      responsible_user_id: params.get('responsible_user_id') || '',
      status,
      date_from: params.get('date_from') || '',
      date_to: params.get('date_to') || '',
      page,
      size: PAGE_SIZE,
    };
  }

  private syncFilters(filters: BookingFilters): void {
    this.filters.setValue(
      {
        search: filters.search,
        serviceId: filters.service_id,
        responsibleUserId: filters.responsible_user_id,
        status: filters.status,
        dateFrom: filters.date_from,
        dateTo: filters.date_to,
      },
      { emitEvent: false },
    );
  }

  private isStatusAllowed(view: BookingView, status: BookingStatus): boolean {
    if (view === 'upcoming' || view === 'past_unresolved') {
      return status === 'scheduled' || status === 'confirmed';
    }
    if (view === 'attended') return status === 'attended';
    if (view === 'no_show') return status === 'no_show';
    if (view === 'cancelled') return status === 'cancelled';
    return true;
  }

  private loadSelectors(): void {
    this.selectorError.set('');
    this.service
      .services()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => this.services.set(response.data.service_interest),
        error: (failure: unknown) =>
          this.selectorError.set(
            bookingErrorDetails(failure, 'Unable to load active services.').message,
          ),
      });
    if (this.canCreate()) {
      this.service
        .eligibleAssignees()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response) => this.assignees.set(response.data),
          error: (failure: unknown) =>
            this.selectorError.set(
              bookingErrorDetails(failure, 'Unable to load eligible responsible staff.').message,
            ),
        });
    }
  }

  private requestEligibleLeads(search: string, page: number, append: boolean): void {
    this.leadSearchRequest.next({ search, page, append, workspaceId: this.workspaceId() });
  }

  private requestPatientCandidates(search: string, page: number, append: boolean): void {
    const context = this.conversionContext();
    if (
      !context ||
      context.patient_conversion_completed ||
      !this.canSearchPatients() ||
      this.conversionForm.controls.duplicateResolution.value !== 'link_existing'
    )
      return;
    this.candidateSearchRequest.next({
      bookingId: context.id,
      search,
      page,
      append,
      workspaceId: this.workspaceId(),
    });
  }

  private runPatientConversion(submission: FrozenPatientConversion): void {
    this.conversionSaving.set(true);
    this.conversionError.set('');
    this.conversionFieldErrors.set({});
    this.service
      .attendAndConvert(
        submission.bookingId,
        submission.payload as BookingAttendAndConvertRequest,
        submission.key,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data, message }) => {
          if (submission.workspaceId !== this.workspaceId()) return;
          this.conversionSaving.set(false);
          this.conversionUncertain.set(false);
          this.frozenConversion = null;
          this.conversionResult.set(data);
          this.conversionContext.set(data.booking);
          this.detail.set(data.booking);
          this.conversionLeadRowVersion.set(data.patient_conversion.lead_row_version);
          this.notice.set(
            data.idempotent_replay
              ? `${message}. The original atomic result was recovered safely; no second attendance or Patient conversion was created.`
              : `${message}. The Booking remains attended and its Lead history is preserved.`,
          );
          this.leads.notifyExternalMutation();
          this.customers.notifyExternalMutation();
          this.reload.next();
          this.refreshConversionAuthority(submission.bookingId);
        },
        error: (failure: unknown) => {
          if (submission.workspaceId !== this.workspaceId()) return;
          this.conversionSaving.set(false);
          if (this.isUncertain(failure)) {
            this.conversionUncertain.set(true);
            this.conversionError.set(
              'The server did not confirm the atomic attendance and Patient result. Retry only the exact same frozen request and Idempotency-Key.',
            );
            return;
          }
          this.frozenConversion = null;
          const details = bookingErrorDetails(
            failure,
            'Unable to confirm attendance and Patient conversion. Nothing is shown as completed until the backend confirms the atomic result.',
          );
          this.conversionError.set(details.message);
          this.conversionFieldErrors.set(details.fieldErrors);
          if (
            details.status === 409 ||
            details.status === 403 ||
            details.status === 404 ||
            details.status === 422
          ) {
            this.refreshConversionAuthority(submission.bookingId);
          }
        },
      });
  }

  private refreshConversionAuthority(bookingId: string): void {
    const leadId = this.conversionContext()?.lead.id;
    if (!leadId) return;
    const workspaceId = this.workspaceId();
    forkJoin({
      booking: this.service.detail(bookingId),
      lead: this.leads.get(leadId),
      history: this.service.history(bookingId, 1, PAGE_SIZE),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ booking, lead, history }) => {
          if (workspaceId !== this.workspaceId()) return;
          this.conversionContext.set(booking.data.booking);
          this.detail.set(booking.data.booking);
          this.conversionLeadRowVersion.set(lead.data.row_version);
          this.history.set(history.data.items);
          this.historyTotal.set(history.data.total);
          this.historyPage.set(history.data.page);
        },
        error: () => undefined,
      });
  }

  private resetPatientConversion(): void {
    this.conversionOpen.set(false);
    this.conversionLoading.set(false);
    this.conversionContext.set(null);
    this.conversionLeadRowVersion.set(null);
    this.conversionSaving.set(false);
    this.conversionError.set('');
    this.conversionFieldErrors.set({});
    this.conversionUncertain.set(false);
    this.conversionResult.set(null);
    this.conversionOccurrences.set([]);
    this.selectedConversionOffset.set(null);
    this.candidates.set([]);
    this.candidatePage.set(1);
    this.candidateTotal.set(0);
    this.candidateLoading.set(false);
    this.candidateError.set('');
    this.selectedPatient.set(null);
    this.candidateSearch.setValue('', { emitEvent: false });
    this.frozenConversion = null;
  }

  private defaultAssignee(): string {
    const current = this.assignees().find((item) => String(item.id) === this.auth.user()?.id);
    return current
      ? String(current.id)
      : this.assignees().length === 1
        ? String(this.assignees()[0].id)
        : '';
  }

  private convertSchedule(
    date: string,
    time: string,
    timezone: string,
    kind: 'create' | 'action' | 'conversion',
  ): string | null {
    const selectedOffset =
      kind === 'create'
        ? this.selectedScheduleOffset()
        : kind === 'action'
          ? this.selectedActionOffset()
          : this.selectedConversionOffset();
    const result = zonedDateTimeToIso(date, time, timezone, selectedOffset);
    if (kind === 'create') this.scheduleOccurrences.set(result.occurrences || []);
    else if (kind === 'action') this.actionOccurrences.set(result.occurrences || []);
    else this.conversionOccurrences.set(result.occurrences || []);
    if (result.error || !result.iso) {
      if (kind === 'conversion') {
        this.conversionFieldErrors.update((errors) => ({
          ...errors,
          attended_at: result.error || 'Enter a valid attendance date and time.',
        }));
      } else {
        this.fieldErrors.update((errors) => ({
          ...errors,
          scheduled_at: result.error || 'Enter a valid date and time.',
        }));
      }
      return null;
    }
    return result.iso;
  }

  private freezeAndRun(input: Omit<FrozenSubmission, 'key' | 'workspaceId'>): void {
    this.fieldErrors.set({});
    this.mutationError.set('');
    this.frozenSubmission = {
      ...input,
      key: this.newKey(),
      workspaceId: this.workspaceId(),
      payload: Object.freeze(JSON.parse(JSON.stringify(input.payload)) as BookingMutationRequest),
    };
    this.runSubmission(this.frozenSubmission);
  }

  private runSubmission(submission: FrozenSubmission): void {
    this.saving.set(true);
    this.mutationError.set('');
    const request =
      submission.kind === 'create'
        ? this.service.create(submission.payload as never, submission.key)
        : this.service.mutate(
            submission.bookingId!,
            submission.action!,
            submission.payload as never,
            submission.key,
          );
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response: BookingResponse) => {
        if (submission.workspaceId !== this.workspaceId()) return;
        this.saving.set(false);
        this.uncertainSubmission.set(false);
        this.frozenSubmission = null;
        this.notice.set(
          response.data.idempotent_replay
            ? `${response.message}. The original result was recovered safely.`
            : response.message,
        );
        if (submission.kind === 'create') {
          this.createOpen.set(false);
          this.openDetail(response.data.booking.id);
        } else {
          this.detail.set(response.data.booking);
          this.action.set(null);
          this.openDetail(response.data.booking.id);
        }
        this.reload.next();
      },
      error: (failure: unknown) => {
        if (submission.workspaceId !== this.workspaceId()) return;
        this.saving.set(false);
        if (this.isUncertain(failure)) {
          this.uncertainSubmission.set(true);
          this.mutationError.set(
            'The server did not confirm the result. Check / retry the exact same frozen request and Idempotency-Key.',
          );
          return;
        }
        this.frozenSubmission = null;
        const details = bookingErrorDetails(failure, 'Unable to save the booking action.');
        this.mutationError.set(details.message);
        this.fieldErrors.set(details.fieldErrors);
        if (
          [
            'stale_booking_version',
            'booking_concluded',
            'invalid_booking_transition',
            'booking_not_concluded',
          ].includes(details.code || '') ||
          details.status === 403
        ) {
          const bookingId = submission.bookingId || this.detail()?.id;
          if (bookingId) this.openDetail(bookingId);
        }
        if (
          ['clinic_timezone_not_configured', 'scheduling_timezone_offset_mismatch'].includes(
            details.code || '',
          )
        ) {
          this.workspaceTimezone.refresh().subscribe({ error: () => undefined });
          this.timezoneReviewRequired.set(true);
        }
        if (['invalid_reference', 'invalid_responsible_user'].includes(details.code || ''))
          this.loadSelectors();
      },
    });
  }

  private resetMutationState(): void {
    this.saving.set(false);
    this.mutationError.set('');
    this.fieldErrors.set({});
    this.uncertainSubmission.set(false);
    this.frozenSubmission = null;
    this.timezoneReviewRequired.set(false);
    this.clearScheduleChoice();
    this.clearActionScheduleChoice();
  }

  private clearScheduleChoice(): void {
    this.scheduleOccurrences.set([]);
    this.selectedScheduleOffset.set(null);
  }

  private clearActionScheduleChoice(): void {
    this.actionOccurrences.set([]);
    this.selectedActionOffset.set(null);
  }

  private isUncertain(failure: unknown): boolean {
    return (
      failure instanceof HttpErrorResponse &&
      (failure.status === 0 || failure.status === 408 || failure.status >= 500)
    );
  }

  private newKey(): string {
    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    return `booking-${random}`;
  }

  private newConversionKey(): string {
    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    return `patient-conversion-${random}`;
  }

  private workspaceId(): string {
    return this.auth.selectedWorkspace()?.id || '';
  }

  private focusModal(): void {
    queueMicrotask(() => this.modalHeading()?.nativeElement.focus());
  }
}
