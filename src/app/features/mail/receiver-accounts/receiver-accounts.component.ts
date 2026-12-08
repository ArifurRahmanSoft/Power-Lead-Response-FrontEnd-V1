import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Component, OnDestroy, PLATFORM_ID, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, switchMap, takeUntil, takeWhile, timer } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { PERMISSIONS } from '../../../core/models/auth.models';
import {
  GmailConnectReadiness,
  GmailOAuthOperation,
  GmailReceiverAccount,
} from '../models/receiver-account.models';
import { receiverHttpError, receiverSafeError } from '../receiver-errors';
import { ReceiverAccountsService } from '../services/receiver-accounts.service';

const OAUTH_TERMINAL = new Set(['completed', 'denied', 'failed', 'expired']);

@Component({
  selector: 'app-receiver-accounts',
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './receiver-accounts.component.html',
  styleUrl: './receiver-accounts.component.css',
})
export class ReceiverAccountsComponent implements OnDestroy {
  private readonly accountsApi = inject(ReceiverAccountsService);
  private readonly auth = inject(AuthService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly accounts = signal<GmailReceiverAccount[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly readiness = signal<GmailConnectReadiness | null>(null);
  protected readonly readinessLoading = signal(false);
  protected readonly connectModalOpen = signal(false);
  protected readonly reconnectAccount = signal<GmailReceiverAccount | null>(null);
  protected readonly oauthStarting = signal(false);
  protected readonly oauthChecking = signal(false);
  protected readonly oauthOperation = signal<GmailOAuthOperation | null>(null);
  protected readonly oauthMessage = signal('');
  protected readonly busyAccountId = signal<string | null>(null);
  protected readonly disconnectCandidate = signal<GmailReceiverAccount | null>(null);
  protected readonly canConnect = this.auth.hasPermission(PERMISSIONS.mailReceiversManage);

  protected readonly connectForm = this.formBuilder.nonNullable.group({
    displayLabel: ['', [Validators.maxLength(120)]],
    loginHint: ['', [Validators.email]],
  });

  private readonly subscriptions = new Subscription();
  private oauthPolling?: Subscription;
  private oauthPopup: Window | null = null;

  constructor() {
    this.loadAccounts();
    if (this.canConnect) this.loadReadiness();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.oauthPolling?.unsubscribe();
    this.closePopup();
  }

  protected loadAccounts(): void {
    this.loading.set(true);
    this.error.set('');
    this.subscriptions.add(
      this.accountsApi.list(1, 100).subscribe({
        next: (response) => {
          this.accounts.set(response.data.items);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(receiverHttpError(error, 'Receiver accounts could not be loaded.'));
        },
      }),
    );
  }

  protected loadReadiness(): void {
    if (!this.canConnect) return;
    this.readinessLoading.set(true);
    this.subscriptions.add(
      this.accountsApi.readiness().subscribe({
        next: (response) => {
          this.readiness.set(response.data);
          this.readinessLoading.set(false);
        },
        error: (error: unknown) => {
          this.readinessLoading.set(false);
          this.oauthMessage.set(
            receiverHttpError(error, 'Google connection readiness could not be checked.'),
          );
        },
      }),
    );
  }

  protected openConnect(account?: GmailReceiverAccount): void {
    this.reconnectAccount.set(account ?? null);
    this.connectForm.reset({
      displayLabel: account?.display_label ?? '',
      loginHint: account?.verified_email ?? '',
    });
    this.oauthMessage.set('');
    this.oauthOperation.set(null);
    this.connectModalOpen.set(true);
  }

  protected closeConnect(): void {
    if (this.oauthStarting() || this.oauthChecking()) return;
    this.connectModalOpen.set(false);
  }

  protected startOAuth(): void {
    this.connectForm.markAllAsTouched();
    if (this.connectForm.invalid || this.oauthStarting() || this.isOAuthPending()) return;
    const readiness = this.readiness();
    if (!readiness?.oauth_ready) {
      this.oauthMessage.set('Google OAuth is not ready. Review the safe setting names below.');
      return;
    }
    if (!this.isBrowser) return;

    this.oauthPopup = window.open('', 'powerlead-gmail-connect', 'popup,width=620,height=760');
    if (!this.oauthPopup) {
      this.oauthMessage.set('The authorization window was blocked. Allow popups and try again.');
      return;
    }
    this.oauthPopup.document.title = 'Connecting Gmail';
    this.oauthPopup.document.body.textContent = 'Preparing Google authorization…';

    const raw = this.connectForm.getRawValue();
    const request = {
      display_label: raw.displayLabel.trim() || null,
      ...(raw.loginHint.trim() ? { login_hint: raw.loginHint.trim() } : {}),
    };
    const account = this.reconnectAccount();
    this.oauthStarting.set(true);
    this.oauthMessage.set('');
    const startRequest = account
      ? this.accountsApi.reconnect(account.id, request)
      : this.accountsApi.initiate(request);
    this.subscriptions.add(
      startRequest.subscribe({
        next: (response) => {
          this.oauthStarting.set(false);
          if (!this.oauthPopup || this.oauthPopup.closed) {
            this.oauthMessage.set(
              'The authorization window was closed. Start again when you are ready.',
            );
            return;
          }
          this.oauthPopup.location.assign(response.data.authorization_url);
          this.oauthMessage.set('Complete consent in the Google window. This page will verify it.');
          this.pollOAuth(response.data.operation_id);
        },
        error: (error: unknown) => {
          this.oauthStarting.set(false);
          this.closePopup();
          this.oauthMessage.set(
            receiverHttpError(error, 'Google authorization could not be started.'),
          );
        },
      }),
    );
  }

  protected recheckOAuth(): void {
    const operation = this.oauthOperation();
    if (operation) this.pollOAuth(operation.id);
  }

  protected sync(account: GmailReceiverAccount): void {
    if (!account.can_sync || this.busyAccountId()) return;
    this.busyAccountId.set(account.id);
    this.error.set('');
    this.notice.set('');
    this.subscriptions.add(
      this.accountsApi.sync(account.id).subscribe({
        next: (response) => {
          this.busyAccountId.set(null);
          const cap = response.data.capped
            ? ' The bounded import limit was reached; later syncs can continue.'
            : '';
          this.notice.set(
            `Sync completed: ${response.data.imported_messages} imported, ${response.data.updated_messages} updated.${cap}`,
          );
          this.loadAccounts();
        },
        error: (error: unknown) => {
          this.busyAccountId.set(null);
          this.error.set(receiverHttpError(error, 'The mailbox could not be synchronized.'));
          this.loadAccounts();
        },
      }),
    );
  }

  protected askDisconnect(account: GmailReceiverAccount): void {
    this.disconnectCandidate.set(account);
  }

  protected disconnect(): void {
    const account = this.disconnectCandidate();
    if (!account || this.busyAccountId()) return;
    this.busyAccountId.set(account.id);
    this.subscriptions.add(
      this.accountsApi.disconnect(account.id, account.row_version).subscribe({
        next: () => {
          this.busyAccountId.set(null);
          this.disconnectCandidate.set(null);
          this.notice.set('Receiver disconnected. Stored synchronized history was retained.');
          this.loadAccounts();
        },
        error: (error: unknown) => {
          this.busyAccountId.set(null);
          this.disconnectCandidate.set(null);
          this.error.set(receiverHttpError(error, 'The receiver could not be disconnected.'));
          this.loadAccounts();
        },
      }),
    );
  }

  protected accountExplanation(account: GmailReceiverAccount): string {
    if (account.connection_state === 'reconnect_required') {
      return receiverSafeError(account.last_sync_error_code, 'Reconnect this mailbox to continue.');
    }
    if (account.last_sync_error_code) {
      return receiverSafeError(
        account.last_sync_error_code,
        'The last synchronization failed. Try again or reconnect if the problem continues.',
      );
    }
    if (account.initial_sync_state === 'pending') return 'Initial import has not run yet.';
    if (account.initial_sync_state === 'in_progress') return 'A mailbox sync is in progress.';
    if (account.initial_sync_state === 'failed') return 'The initial mailbox import failed.';
    return '';
  }

  protected oauthError(operation: GmailOAuthOperation): string {
    if (operation.status === 'denied') return 'Google consent was denied or cancelled.';
    if (operation.status === 'expired') return 'This authorization attempt expired. Start again.';
    return receiverSafeError(operation.safe_error_code, 'Google authorization failed safely.');
  }

  protected isOAuthPending(): boolean {
    const status = this.oauthOperation()?.status;
    return status === 'pending' || status === 'processing';
  }

  private pollOAuth(operationId: string): void {
    this.oauthPolling?.unsubscribe();
    this.oauthChecking.set(true);
    let terminal = false;
    this.oauthPolling = timer(0, 2_000)
      .pipe(
        switchMap(() => this.accountsApi.operation(operationId)),
        takeWhile((response) => !OAUTH_TERMINAL.has(response.data.status), true),
        takeUntil(timer(120_000)),
      )
      .subscribe({
        next: (response) => {
          const operation = response.data;
          this.oauthOperation.set(operation);
          terminal = OAUTH_TERMINAL.has(operation.status);
          if (!terminal) return;
          this.oauthChecking.set(false);
          this.closePopup();
          if (operation.status === 'completed') {
            this.oauthMessage.set('Gmail connection confirmed by the backend.');
            this.notice.set('Gmail receiver connected. Run Sync now to import recent messages.');
            this.loadAccounts();
          } else {
            this.oauthMessage.set(this.oauthError(operation));
          }
        },
        error: (error: unknown) => {
          this.oauthChecking.set(false);
          this.oauthMessage.set(
            receiverHttpError(error, 'Authorization status could not be checked. Recheck safely.'),
          );
        },
        complete: () => {
          this.oauthChecking.set(false);
          if (!terminal) {
            this.oauthMessage.set(
              'Authorization is not confirmed yet. Use Recheck status; no code exchange will be repeated.',
            );
          }
        },
      });
  }

  private closePopup(): void {
    try {
      if (this.oauthPopup && !this.oauthPopup.closed) this.oauthPopup.close();
    } catch {
      // Cross-origin popup state may be inaccessible after Google navigation.
    }
    this.oauthPopup = null;
  }
}
