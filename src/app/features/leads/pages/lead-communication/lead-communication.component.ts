import {
  ElementRef,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink, UrlTree } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';

import { PERMISSIONS } from '../../../../core/models/auth.models';
import { AuthService } from '../../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../../core/services/workspace-timezone.service';
import { safeInternalReturnUrl } from '../../../../core/utils/return-url';
import { EligibleAssignee } from '../../models/clinic-intake.models';
import { LeadsSectionNavComponent } from '../../components/leads-section-nav/leads-section-nav.component';
import {
  CommunicationFilterOptions,
  CommunicationHistoryItem,
  CommunicationListFilters,
  CommunicationMethod,
  CommunicationOutcome,
  CommunicationReference,
  LeadCommunicationSummary,
} from '../../models/lead-communication.models';
import { ClinicIntakeService } from '../../services/clinic-intake.service';
import { communicationErrorDetails } from '../../services/lead-communication-errors';
import { LeadCommunicationsService } from '../../services/lead-communications.service';

const PAGE_SIZE = 20;
const METHOD_VALUES = new Set<CommunicationMethod>(['email', 'phone', 'sms', 'whatsapp', 'other']);
const OUTCOME_VALUES = new Set<CommunicationOutcome>([
  'connected',
  'not_reached',
  'busy',
  'callback_requested',
  'invalid_contact',
  'not_interested',
  'other',
  'unspecified',
]);

interface HistoryRequest {
  lead: LeadCommunicationSummary;
  page: number;
  workspaceId: string;
}

@Component({
  selector: 'app-lead-communication',
  imports: [ReactiveFormsModule, RouterLink, LeadsSectionNavComponent],
  templateUrl: './lead-communication.component.html',
  styleUrl: './lead-communication.component.css',
})
export class LeadCommunicationComponent {
  private readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);
  private readonly service = inject(LeadCommunicationsService);
  private readonly clinicIntake = inject(ClinicIntakeService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  protected readonly workspaceTimezone = inject(WorkspaceTimezoneService);
  private readonly historyPanel = viewChild<ElementRef<HTMLElement>>('historyPanel');
  private readonly historyCloseButton =
    viewChild<ElementRef<HTMLButtonElement>>('historyCloseButton');

  protected readonly permissions = PERMISSIONS;
  protected readonly items = signal<LeadCommunicationSummary[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly errorCode = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly options = signal<CommunicationFilterOptions>({ methods: [], outcomes: [] });
  protected readonly optionsLoading = signal(false);
  protected readonly optionsError = signal('');
  protected readonly owners = signal<EligibleAssignee[]>([]);
  protected readonly ownersLoading = signal(false);
  protected readonly ownersError = signal('');
  protected readonly canFilterByOwner = computed(() =>
    this.auth.hasPermission(PERMISSIONS.leadsAssign),
  );
  protected readonly canManageTimezone = computed(() =>
    this.auth.hasPermission(PERMISSIONS.tenantSettingsManage),
  );
  protected readonly displayTimezone = computed(() => this.workspaceTimezone.timezone() || 'UTC');
  protected readonly displayTimezoneLabel = computed(() =>
    this.workspaceTimezone.timezone()
      ? `${this.workspaceTimezone.timezone()} clinic time`
      : 'UTC fallback (clinic timezone unavailable)',
  );

  protected readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    assignedUserId: new FormControl('', { nonNullable: true }),
    method: new FormControl<CommunicationMethod | ''>('', { nonNullable: true }),
    outcome: new FormControl<CommunicationOutcome | ''>('', { nonNullable: true }),
    dateFrom: new FormControl('', { nonNullable: true }),
    dateTo: new FormControl('', { nonNullable: true }),
  });

  protected readonly historyLead = signal<LeadCommunicationSummary | null>(null);
  protected readonly historyItems = signal<CommunicationHistoryItem[]>([]);
  protected readonly historyLoading = signal(false);
  protected readonly historyError = signal('');
  protected readonly historyPage = signal(1);
  protected readonly historyTotal = signal(0);
  protected readonly historyPageCount = computed(() =>
    Math.max(1, Math.ceil(this.historyTotal() / PAGE_SIZE)),
  );

  private readonly reloadList = new Subject<void>();
  private readonly historyRequests = new Subject<HistoryRequest | null>();
  private historyOpener: HTMLElement | null = null;
  private previousWorkspaceId: string | null | undefined;
  private workspaceResetPending = false;
  private readonly workspaceId$ = toObservable(this.auth.selectedWorkspace).pipe(
    map((workspace) => workspace?.id || null),
    distinctUntilChanged(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  constructor() {
    this.workspaceId$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((workspaceId) => {
      const changed =
        this.previousWorkspaceId !== undefined && this.previousWorkspaceId !== workspaceId;
      this.previousWorkspaceId = workspaceId;
      if (!changed) return;
      this.clearWorkspaceState();
      if (workspaceId) {
        this.workspaceResetPending = true;
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: {},
          replaceUrl: true,
        });
      }
    });

    combineLatest([
      this.route.queryParamMap,
      this.workspaceId$,
      this.reloadList.pipe(startWith(undefined)),
    ])
      .pipe(
        switchMap(([params, workspaceId]) => {
          if (!workspaceId) {
            this.clearListState();
            return EMPTY;
          }
          if (this.workspaceResetPending) {
            if (params.keys.length > 0) return EMPTY;
            this.workspaceResetPending = false;
          }
          const filters = this.filtersFromQuery(params);
          this.syncFilterForm(filters);
          this.page.set(filters.page);
          this.loading.set(true);
          this.error.set('');
          this.errorCode.set(null);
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
          const details = communicationErrorDetails(
            failure,
            'Unable to load communication records.',
          );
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

    this.workspaceId$
      .pipe(
        switchMap((workspaceId) => {
          this.options.set({ methods: [], outcomes: [] });
          this.optionsError.set('');
          if (!workspaceId) return EMPTY;
          this.optionsLoading.set(true);
          return this.service.filterOptions().pipe(
            map((response) => ({ response, workspaceId, failure: null as unknown })),
            catchError((failure: unknown) => of({ response: null, workspaceId, failure })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, workspaceId, failure }) => {
        if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
        this.optionsLoading.set(false);
        if (failure) {
          this.optionsError.set(
            communicationErrorDetails(failure, 'Unable to load communication filter options.')
              .message,
          );
          return;
        }
        this.options.set(response!.data);
      });

    this.workspaceId$
      .pipe(
        switchMap((workspaceId) => {
          this.owners.set([]);
          this.ownersError.set('');
          if (!workspaceId || !this.auth.hasPermission(PERMISSIONS.leadsAssign)) return EMPTY;
          this.ownersLoading.set(true);
          return this.clinicIntake.getEligibleAssignees().pipe(
            map((response) => ({ response, workspaceId, failure: null as unknown })),
            catchError((failure: unknown) => of({ response: null, workspaceId, failure })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, workspaceId, failure }) => {
        if (workspaceId !== (this.auth.selectedWorkspace()?.id || '')) return;
        this.ownersLoading.set(false);
        if (failure) {
          this.ownersError.set(
            communicationErrorDetails(failure, 'Unable to load eligible Lead owners.').message,
          );
          return;
        }
        this.owners.set(response!.data);
      });

    this.filters.controls.search.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());

    this.historyRequests
      .pipe(
        switchMap((request) => {
          if (!request) return EMPTY;
          this.historyLoading.set(true);
          this.historyError.set('');
          return this.service.history(request.lead.lead_id, request.page, PAGE_SIZE).pipe(
            map((response) => ({ response, request, failure: null as unknown })),
            catchError((failure: unknown) => of({ response: null, request, failure })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, request, failure }) => {
        if (
          request.workspaceId !== (this.auth.selectedWorkspace()?.id || '') ||
          request.lead.lead_id !== this.historyLead()?.lead_id
        ) {
          return;
        }
        this.historyLoading.set(false);
        if (failure) {
          this.historyItems.set([]);
          this.historyTotal.set(0);
          this.historyError.set(
            communicationErrorDetails(failure, 'Unable to load communication history.').message,
          );
          return;
        }
        const data = response!.data;
        this.historyItems.set(data.items);
        this.historyPage.set(data.page);
        this.historyTotal.set(data.total);
      });
  }

  protected applyFilters(): void {
    const value = this.filters.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: 1,
        search: value.search.trim() || null,
        assigned_user_id: this.canFilterByOwner() ? value.assignedUserId || null : null,
        method: value.method || null,
        outcome: value.outcome || null,
        date_from: value.dateFrom || null,
        date_to: value.dateTo || null,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected clearFilters(): void {
    this.filters.reset({}, { emitEvent: false });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: null,
        search: null,
        assigned_user_id: null,
        method: null,
        outcome: null,
        date_from: null,
        date_to: null,
      },
      queryParamsHandling: 'merge',
    });
  }

  protected clearDateFilters(): void {
    this.filters.patchValue({ dateFrom: '', dateTo: '' }, { emitEvent: false });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: 1, date_from: null, date_to: null },
      queryParamsHandling: 'merge',
    });
  }

  protected retry(): void {
    this.reloadList.next();
  }

  protected goToPage(page: number): void {
    if (page < 1 || page > this.pageCount() || page === this.page()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  protected leadListUrl(): UrlTree {
    const candidate = safeInternalReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
    if (!candidate) return this.router.parseUrl('/leads');
    const pathname = candidate.split(/[?#]/, 1)[0].replace(/\/+$/, '');
    return this.router.parseUrl(pathname === '/leads' ? candidate : '/leads');
  }

  protected openHistory(lead: LeadCommunicationSummary, event?: Event): void {
    if (!lead.capabilities.can_view_history) return;
    this.historyOpener = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.historyLead.set(lead);
    this.historyItems.set([]);
    this.historyPage.set(1);
    this.historyTotal.set(0);
    this.requestHistory(lead, 1);
    queueMicrotask(() => this.historyCloseButton()?.nativeElement.focus());
  }

  protected closeHistory(restoreFocus = true): void {
    this.historyRequests.next(null);
    this.historyLead.set(null);
    this.historyItems.set([]);
    this.historyLoading.set(false);
    this.historyError.set('');
    this.historyPage.set(1);
    this.historyTotal.set(0);
    if (restoreFocus) queueMicrotask(() => this.historyOpener?.focus());
    this.historyOpener = null;
  }

  protected retryHistory(): void {
    const lead = this.historyLead();
    if (lead) this.requestHistory(lead, this.historyPage());
  }

  protected goToHistoryPage(page: number): void {
    const lead = this.historyLead();
    if (!lead || page < 1 || page > this.historyPageCount() || page === this.historyPage()) return;
    this.requestHistory(lead, page);
  }

  protected handleHistoryKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeHistory();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = this.historyPanel()?.nativeElement;
    if (!panel) return;
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  protected formatInstant(value: string | null | undefined): string {
    if (!value) return 'Not recorded';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Not recorded';
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: this.displayTimezone(),
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(date);
    }
  }

  protected methodLabel(value: string | null | undefined): string {
    if (!value) return 'Not recorded';
    const labels: Record<string, string> = {
      email: 'Email',
      phone: 'Phone call',
      phone_call: 'Phone call',
      sms: 'SMS',
      text_message: 'Text message',
      whatsapp: 'WhatsApp',
      other: 'Other',
    };
    return labels[value] || this.humanize(value);
  }

  protected outcomeLabel(value: string | null | undefined): string {
    if (!value || value === 'unspecified') return 'Not recorded';
    const option = this.options().outcomes.find((candidate) => candidate.value === value);
    const labels: Record<string, string> = {
      connected: 'Connected',
      not_reached: 'Not reached',
      busy: 'Busy',
      callback_requested: 'Callback requested',
      invalid_contact: 'Invalid contact',
      not_interested: 'Not interested',
      other: 'Other',
    };
    return labels[value] || option?.label || this.humanize(value);
  }

  protected humanize(value: string | null | undefined): string {
    if (!value) return 'Not recorded';
    return value.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
  }

  protected referenceLabel(reference: CommunicationReference): string {
    return `${this.humanize(reference.type)} reference ${reference.id}`;
  }

  private requestHistory(lead: LeadCommunicationSummary, page: number): void {
    const workspaceId = this.auth.selectedWorkspace()?.id;
    if (!workspaceId) return;
    this.historyPage.set(page);
    this.historyRequests.next({ lead, page, workspaceId });
  }

  private filtersFromQuery(params: ParamMap): CommunicationListFilters {
    const rawMethod = params.get('method') as CommunicationMethod | null;
    const rawOutcome = params.get('outcome') as CommunicationOutcome | null;
    return {
      page: Math.max(1, Number(params.get('page')) || 1),
      size: PAGE_SIZE,
      ...(params.get('search')?.trim() ? { search: params.get('search')!.trim() } : {}),
      ...(this.auth.hasPermission(PERMISSIONS.leadsAssign) && params.get('assigned_user_id')
        ? { assigned_user_id: params.get('assigned_user_id')! }
        : {}),
      ...(rawMethod && METHOD_VALUES.has(rawMethod) ? { method: rawMethod } : {}),
      ...(rawOutcome && OUTCOME_VALUES.has(rawOutcome) ? { outcome: rawOutcome } : {}),
      ...(params.get('date_from') ? { date_from: params.get('date_from')! } : {}),
      ...(params.get('date_to') ? { date_to: params.get('date_to')! } : {}),
    };
  }

  private syncFilterForm(filters: CommunicationListFilters): void {
    this.filters.patchValue(
      {
        search: filters.search || '',
        assignedUserId: filters.assigned_user_id || '',
        method: filters.method || '',
        outcome: filters.outcome || '',
        dateFrom: filters.date_from || '',
        dateTo: filters.date_to || '',
      },
      { emitEvent: false },
    );
  }

  private clearListState(): void {
    this.items.set([]);
    this.loading.set(false);
    this.error.set('');
    this.errorCode.set(null);
    this.page.set(1);
    this.total.set(0);
  }

  private clearWorkspaceState(): void {
    this.clearListState();
    this.options.set({ methods: [], outcomes: [] });
    this.optionsLoading.set(false);
    this.optionsError.set('');
    this.owners.set([]);
    this.ownersLoading.set(false);
    this.ownersError.set('');
    this.filters.reset({}, { emitEvent: false });
    this.closeHistory(false);
  }
}
