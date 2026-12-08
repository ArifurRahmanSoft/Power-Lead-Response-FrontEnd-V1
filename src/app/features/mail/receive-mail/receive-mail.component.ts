import { DatePipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  HostListener,
  OnDestroy,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Subject,
  Subscription,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  takeUntil,
  takeWhile,
  timer,
} from 'rxjs';

import {
  GmailReplyOperation,
  MailParticipant,
  PendingGmailReply,
  ReceivedMailAttachment,
  ReceivedMailMessage,
  ReceivedMailThread,
  ReceivedMailThreadDetail,
  ReceivedMailThreadPage,
} from '../models/receive-mail.models';
import { GmailReceiverAccount } from '../models/receiver-account.models';
import { receiverHttpError, receiverSafeError } from '../receiver-errors';
import { sanitizeEmailHtml } from '../safe-email-html';
import { ReceiveMailService } from '../services/receive-mail.service';
import { ReceiverAccountsService } from '../services/receiver-accounts.service';

const EMPTY_PAGE: ReceivedMailThreadPage = { items: [], page: 1, size: 20, total: 0, pages: 0 };

@Component({
  selector: 'app-receive-mail',
  imports: [DatePipe, FormsModule],
  templateUrl: './receive-mail.component.html',
  styleUrl: './receive-mail.component.css',
})
export class ReceiveMailComponent implements OnDestroy {
  private readonly accountApi = inject(ReceiverAccountsService);
  private readonly mailApi = inject(ReceiveMailService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly accounts = signal<GmailReceiverAccount[]>([]);
  protected readonly accountsLoading = signal(true);
  protected readonly accountsError = signal('');
  protected readonly selectedAccountId = signal('');
  protected readonly page = signal<ReceivedMailThreadPage>(EMPTY_PAGE);
  protected readonly threadsLoading = signal(false);
  protected readonly threadsError = signal('');
  protected readonly search = signal('');
  protected readonly selectedThreadId = signal('');
  protected readonly detail = signal<ReceivedMailThreadDetail | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly detailError = signal('');
  protected readonly mobileDetail = signal(false);
  protected readonly syncing = signal(false);
  protected readonly syncMessage = signal('');
  protected readonly draft = signal('');
  protected readonly pendingReply = signal<PendingGmailReply | null>(null);
  protected readonly replyOperation = signal<GmailReplyOperation | null>(null);
  protected readonly replyMessage = signal('');
  protected readonly attachmentBusy = signal<string | null>(null);
  protected readonly attachmentError = signal('');

  protected readonly selectedAccount = computed(
    () => this.accounts().find((account) => account.id === this.selectedAccountId()) ?? null,
  );
  protected readonly selectedThread = computed(
    () => this.page().items.find((thread) => thread.id === this.selectedThreadId()) ?? null,
  );
  protected readonly replyRecipient = computed(() => this.findReplyRecipient(this.detail()));

  private readonly subscriptions = new Subscription();
  private readonly searchRequests = new Subject<string>();
  private threadListRequest?: Subscription;
  private detailRequest?: Subscription;
  private replyPolling?: Subscription;
  private readonly objectUrls = new Set<string>();

  constructor() {
    this.subscriptions.add(
      this.searchRequests
        .pipe(debounceTime(300), distinctUntilChanged())
        .subscribe(() => this.loadThreads(1)),
    );
    this.loadAccounts();
  }

  ngOnDestroy(): void {
    this.threadListRequest?.unsubscribe();
    this.detailRequest?.unsubscribe();
    this.replyPolling?.unsubscribe();
    this.subscriptions.unsubscribe();
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.clearMailboxState();
  }

  hasUnsavedChanges(): boolean {
    return Boolean(this.draft().trim() || this.pendingReply());
  }

  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasUnsavedChanges()) return;
    event.preventDefault();
  }

  protected onMailboxChange(accountId: string): void {
    if (accountId === this.selectedAccountId()) return;
    if (!this.confirmDiscard()) return;
    this.selectedAccountId.set(accountId);
    this.clearThreadState();
    if (accountId) this.loadThreads(1);
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    this.searchRequests.next(value.trim());
  }

  protected refresh(): void {
    this.loadThreads(this.page().page || 1);
    const threadId = this.selectedThreadId();
    if (threadId) this.loadThread(threadId, false);
  }

  protected syncNow(): void {
    const account = this.selectedAccount();
    if (!account?.can_sync || this.syncing()) return;
    this.syncing.set(true);
    this.syncMessage.set('Synchronizing with Gmail…');
    this.subscriptions.add(
      this.accountApi.sync(account.id).subscribe({
        next: (response) => {
          this.syncing.set(false);
          this.syncMessage.set(
            response.data.capped
              ? 'Sync completed. The bounded import limit was reached; later syncs can continue.'
              : `Sync completed: ${response.data.imported_messages} imported, ${response.data.updated_messages} updated.`,
          );
          this.refreshSelectedAccount();
          this.loadThreads(1);
          if (this.selectedThreadId()) this.loadThread(this.selectedThreadId(), false);
        },
        error: (error: unknown) => {
          this.syncing.set(false);
          this.syncMessage.set(receiverHttpError(error, 'Mailbox sync failed. Try again later.'));
          this.refreshSelectedAccount();
        },
      }),
    );
  }

  protected selectThread(thread: ReceivedMailThread): void {
    if (thread.id === this.selectedThreadId()) {
      this.mobileDetail.set(true);
      return;
    }
    if (!this.confirmDiscard()) return;
    this.selectedThreadId.set(thread.id);
    this.draft.set('');
    this.pendingReply.set(null);
    this.replyOperation.set(null);
    this.replyMessage.set('');
    this.mobileDetail.set(true);
    this.loadThread(thread.id, true);
  }

  protected backToList(): void {
    this.mobileDetail.set(false);
  }

  protected previousPage(): void {
    if (this.page().page > 1) this.loadThreads(this.page().page - 1);
  }

  protected nextPage(): void {
    if (this.page().page < this.page().pages) this.loadThreads(this.page().page + 1);
  }

  protected participantLabel(participant: MailParticipant | null | undefined): string {
    if (!participant) return 'Unknown sender';
    return participant.name?.trim() || participant.email;
  }

  protected threadSender(thread: ReceivedMailThread): string {
    return this.participantLabel(thread.participants[0]);
  }

  protected safeBody(message: ReceivedMailMessage): string {
    return sanitizeEmailHtml(message.body_html_sanitized ?? '');
  }

  protected updateDraft(value: string): void {
    if (!this.pendingReply()) this.draft.set(value);
  }

  protected sendReply(): void {
    const account = this.selectedAccount();
    const threadId = this.selectedThreadId();
    const recipient = this.replyRecipient();
    const body = this.draft();
    if (
      !account?.can_reply ||
      account.connection_state !== 'connected' ||
      !threadId ||
      !recipient ||
      !body.trim() ||
      this.pendingReply()
    ) {
      return;
    }

    const pending: PendingGmailReply = Object.freeze({
      accountId: account.id,
      threadId,
      bodyText: body,
      idempotencyKey: this.newIdempotencyKey(),
    });
    this.pendingReply.set(pending);
    this.replyOperation.set(null);
    this.replyMessage.set(`Sending a plain-text reply to ${recipient.email}…`);
    this.subscriptions.add(
      this.mailApi
        .reply(pending.accountId, pending.threadId, pending.bodyText, pending.idempotencyKey)
        .subscribe({
          next: (response) => this.handleReplyOperation(response.data),
          error: (error: unknown) => {
            if (this.isUncertainReplyError(error)) {
              this.replyMessage.set(
                'The browser did not receive a certain result. Checking the original operation without resending…',
              );
              this.recoverReply(false);
              return;
            }
            this.pendingReply.set(null);
            this.replyMessage.set(receiverHttpError(error, 'The reply was not accepted.'));
          },
        }),
    );
  }

  protected recheckReply(): void {
    const pending = this.pendingReply();
    if (!pending) return;
    const operation = this.replyOperation();
    if (operation?.id) {
      this.pollReply(operation.id);
    } else {
      this.recoverReply(true);
    }
  }

  protected downloadAttachment(message: ReceivedMailMessage, attachment: ReceivedMailAttachment): void {
    const accountId = this.selectedAccountId();
    if (!accountId || this.attachmentBusy()) return;
    this.attachmentBusy.set(attachment.id);
    this.attachmentError.set('');
    this.subscriptions.add(
      this.mailApi.attachment(accountId, message.id, attachment.id).subscribe({
        next: (response) => {
          this.attachmentBusy.set(null);
          if (!this.isBrowser || !response.body) return;
          const url = URL.createObjectURL(response.body);
          this.objectUrls.add(url);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = this.safeFilename(attachment.filename);
          anchor.rel = 'noopener';
          anchor.click();
          window.setTimeout(() => {
            URL.revokeObjectURL(url);
            this.objectUrls.delete(url);
          }, 0);
        },
        error: (error: unknown) => {
          this.attachmentBusy.set(null);
          this.attachmentError.set(
            receiverHttpError(error, `The attachment “${this.safeFilename(attachment.filename)}” could not be downloaded.`),
          );
        },
      }),
    );
  }

  protected formatBytes(value: number): string {
    if (value < 1_024) return `${value} B`;
    if (value < 1_048_576) return `${(value / 1_024).toFixed(1)} KB`;
    return `${(value / 1_048_576).toFixed(1)} MB`;
  }

  protected accountStateMessage(account: GmailReceiverAccount): string {
    if (account.connection_state === 'reconnect_required') {
      return receiverSafeError(account.last_sync_error_code, 'Reconnect this mailbox to sync or reply.');
    }
    if (account.connection_state === 'disconnected') {
      return 'This mailbox is disconnected. Stored synchronized history remains available.';
    }
    if (account.initial_sync_state === 'pending') {
      return 'Initial sync has not run. Sync now imports up to 30 recent days and 500 messages by default.';
    }
    if (account.initial_sync_state === 'in_progress' || this.syncing()) {
      return 'Mailbox sync is in progress.';
    }
    if (account.initial_sync_state === 'failed' || account.last_sync_error_code) {
      return receiverSafeError(account.last_sync_error_code, 'The last mailbox sync failed.');
    }
    return '';
  }

  protected replyStatusClass(): string {
    return this.replyOperation()?.status ?? (this.pendingReply() ? 'sending' : '');
  }

  private loadAccounts(): void {
    this.accountsLoading.set(true);
    this.accountsError.set('');
    this.subscriptions.add(
      this.accountApi.list(1, 100).subscribe({
        next: (response) => {
          const authorized = response.data.items.filter((account) => account.can_view_inbox);
          this.accounts.set(authorized);
          this.accountsLoading.set(false);
          if (!authorized.length) {
            this.clearMailboxState();
            return;
          }
          const current = authorized.find((account) => account.id === this.selectedAccountId());
          const selected = current ?? authorized[0];
          this.selectedAccountId.set(selected.id);
          this.loadThreads(1);
        },
        error: (error: unknown) => {
          this.accountsLoading.set(false);
          this.accountsError.set(
            error instanceof HttpErrorResponse && error.status === 403
              ? 'No connector-private Gmail mailbox is available to this permission set.'
              : receiverHttpError(error, 'Authorized receiver accounts could not be loaded.'),
          );
        },
      }),
    );
  }

  private refreshSelectedAccount(): void {
    const accountId = this.selectedAccountId();
    if (!accountId) return;
    this.subscriptions.add(
      this.accountApi.get(accountId).subscribe({
        next: (response) => {
          const account = response.data;
          this.accounts.update((items) =>
            items.map((item) => (item.id === account.id ? account : item)),
          );
        },
        error: () => undefined,
      }),
    );
  }

  private loadThreads(page: number): void {
    const accountId = this.selectedAccountId();
    if (!accountId) return;
    this.threadListRequest?.unsubscribe();
    this.threadsLoading.set(true);
    this.threadsError.set('');
    this.threadListRequest = this.mailApi
      .threads(accountId, page, 20, this.search())
      .subscribe({
        next: (response) => {
          if (this.selectedAccountId() !== accountId) return;
          this.page.set(response.data);
          this.threadsLoading.set(false);
        },
        error: (error: unknown) => {
          if (this.selectedAccountId() !== accountId) return;
          this.threadsLoading.set(false);
          this.threadsError.set(receiverHttpError(error, 'Conversations could not be loaded.'));
        },
      });
  }

  private loadThread(threadId: string, markRead: boolean): void {
    const accountId = this.selectedAccountId();
    if (!accountId) return;
    this.detailRequest?.unsubscribe();
    this.detailLoading.set(true);
    this.detailError.set('');
    this.detailRequest = this.mailApi.thread(accountId, threadId).subscribe({
      next: (response) => {
        if (this.selectedAccountId() !== accountId || this.selectedThreadId() !== threadId) return;
        this.detail.set(response.data);
        this.detailLoading.set(false);
        if (markRead && response.data.thread.crm_unread) this.markThreadRead(accountId, threadId);
      },
      error: (error: unknown) => {
        if (this.selectedAccountId() !== accountId || this.selectedThreadId() !== threadId) return;
        this.detailLoading.set(false);
        this.detailError.set(receiverHttpError(error, 'This conversation could not be loaded.'));
      },
    });
  }

  private markThreadRead(accountId: string, threadId: string): void {
    this.subscriptions.add(
      this.mailApi.markRead(accountId, threadId).subscribe({
        next: () => {
          if (this.selectedAccountId() !== accountId) return;
          this.page.update((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === threadId ? { ...item, crm_unread: false } : item,
            ),
          }));
          this.detail.update((value) =>
            value && value.thread.id === threadId
              ? { ...value, thread: { ...value.thread, crm_unread: false } }
              : value,
          );
        },
        error: () => undefined,
      }),
    );
  }

  private handleReplyOperation(operation: GmailReplyOperation): void {
    const pending = this.pendingReply();
    if (
      !pending ||
      pending.accountId !== operation.receiver_account_id ||
      pending.threadId !== operation.thread_id
    ) {
      return;
    }
    this.replyOperation.set(operation);
    if (operation.status === 'sent') {
      this.replyPolling?.unsubscribe();
      this.pendingReply.set(null);
      this.draft.set('');
      this.replyMessage.set(
        operation.safe_error_code
          ? receiverSafeError(operation.safe_error_code, 'Reply sent; conversation refresh is pending.')
          : 'Reply sent and confirmed by the backend.',
      );
      this.loadThread(operation.thread_id, false);
      this.loadThreads(this.page().page || 1);
      return;
    }
    if (operation.status === 'failed') {
      this.replyPolling?.unsubscribe();
      this.pendingReply.set(null);
      this.replyMessage.set(receiverSafeError(operation.safe_error_code, 'Reply failed. The draft was retained.'));
      return;
    }
    if (operation.status === 'unknown') {
      this.replyPolling?.unsubscribe();
      this.replyMessage.set(
        receiverSafeError(
          operation.safe_error_code,
          'Delivery is unknown. Do not resend; sync or recheck this original operation.',
        ),
      );
      return;
    }

    this.pendingReply.set(Object.freeze({ ...pending, operationId: operation.id }));
    this.replyMessage.set('Reply operation is still sending. Checking its status…');
    if (!this.replyPolling || this.replyPolling.closed) this.pollReply(operation.id);
  }

  private recoverReply(manual: boolean): void {
    const pending = this.pendingReply();
    if (!pending) return;
    this.subscriptions.add(
      this.mailApi.recover(pending.idempotencyKey).subscribe({
        next: (response) => {
          if (this.pendingReply()?.idempotencyKey !== pending.idempotencyKey) return;
          if (!response.data.found || !response.data.operation) {
            this.replyMessage.set(
              'No operation is visible yet. This does not prove Gmail did not send it. Recheck later; do not resend automatically.',
            );
            return;
          }
          this.handleReplyOperation(response.data.operation);
        },
        error: (error: unknown) => {
          if (this.pendingReply()?.idempotencyKey !== pending.idempotencyKey) return;
          this.replyMessage.set(
            error instanceof HttpErrorResponse && error.status === 404
              ? 'Recovery found no operation. This does not prove Gmail did not send it; keep this draft and recheck later.'
              : receiverHttpError(
                  error,
                  manual
                    ? 'Reply status could not be rechecked. No resend was attempted.'
                    : 'Reply recovery is temporarily unavailable. No resend was attempted.',
                ),
          );
        },
      }),
    );
  }

  private pollReply(operationId: string): void {
    this.replyPolling?.unsubscribe();
    let terminal = false;
    this.replyPolling = timer(0, 2_000)
      .pipe(
        switchMap(() => this.mailApi.replyOperation(operationId)),
        takeWhile((response) => response.data.status === 'sending', true),
        takeUntil(timer(60_000)),
      )
      .subscribe({
        next: (response) => {
          terminal = response.data.status !== 'sending';
          this.handleReplyOperation(response.data);
        },
        error: () => {
          this.replyMessage.set('Reply status could not be checked. Use Check status; no resend occurred.');
        },
        complete: () => {
          if (!terminal && this.pendingReply()) {
            this.replyMessage.set('Reply is still pending. Use Check status; do not resend it.');
          }
        },
      });
  }

  private findReplyRecipient(detail: ReceivedMailThreadDetail | null): MailParticipant | null {
    if (!detail) return null;
    return (
      [...detail.messages]
        .filter(
          (message) =>
            message.direction === 'inbound' && message.provider_available && Boolean(message.sender),
        )
        .sort(
          (left, right) =>
            new Date(right.message_at).getTime() - new Date(left.message_at).getTime(),
        )[0]?.sender ?? null
    );
  }

  private confirmDiscard(): boolean {
    if (!this.draft().trim() && !this.pendingReply()) return true;
    if (this.pendingReply()) return false;
    return !this.isBrowser || window.confirm('Discard the unsent reply draft?');
  }

  private clearMailboxState(): void {
    this.selectedAccountId.set('');
    this.page.set(EMPTY_PAGE);
    this.clearThreadState();
  }

  private clearThreadState(): void {
    this.threadListRequest?.unsubscribe();
    this.detailRequest?.unsubscribe();
    this.replyPolling?.unsubscribe();
    this.page.set(EMPTY_PAGE);
    this.selectedThreadId.set('');
    this.detail.set(null);
    this.mobileDetail.set(false);
    this.draft.set('');
    this.pendingReply.set(null);
    this.replyOperation.set(null);
    this.replyMessage.set('');
    this.attachmentError.set('');
  }

  private isUncertainReplyError(error: unknown): boolean {
    return (
      error instanceof HttpErrorResponse &&
      (error.status === 0 || error.status === 408 || error.status === 502 || error.status === 503 || error.status === 504)
    );
  }

  private newIdempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `gmail-reply-${crypto.randomUUID()}`;
    }
    return `gmail-reply-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  private safeFilename(value: string): string {
    const safe = value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
    return safe.slice(0, 180) || 'attachment';
  }
}
