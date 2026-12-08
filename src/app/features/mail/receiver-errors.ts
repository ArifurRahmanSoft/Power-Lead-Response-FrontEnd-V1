import { HttpErrorResponse } from '@angular/common/http';

import { apiProblemCode } from '../../core/utils/api-problem';

const SAFE_MESSAGES: Readonly<Record<string, string>> = {
  gmail_reconnect_required: 'Google authorization must be renewed before this action can continue.',
  gmail_authorization_revoked: 'Google authorization was revoked. Reconnect this mailbox.',
  gmail_required_scopes_missing: 'The required Gmail permissions were not granted.',
  gmail_refresh_token_missing: 'Google did not provide renewable access. Reconnect and grant consent.',
  gmail_mailbox_ownership_conflict: 'This mailbox is already connected to another workspace.',
  credential_encryption_not_configured: 'Secure credential storage is not configured.',
  credential_encryption_unavailable: 'Secure credential storage is temporarily unavailable.',
  gmail_sync_already_running: 'A mailbox sync is already in progress.',
  gmail_sync_failed: 'The mailbox could not be synchronized.',
  gmail_rate_limited: 'Gmail is rate limiting requests. Wait before trying again.',
  gmail_receiver_concurrency_conflict: 'This account changed. Refresh and try again.',
  gmail_reply_sync_pending: 'The reply was sent, but the conversation refresh is still pending.',
  gmail_idempotency_conflict: 'This reply operation no longer matches the current draft.',
};

export function receiverSafeError(code: string | null | undefined, fallback: string): string {
  if (!code) return fallback;
  return SAFE_MESSAGES[code] ?? fallback;
}

export function receiverHttpError(error: unknown, fallback: string): string {
  const code = apiProblemCode(error);
  if (code) return receiverSafeError(code, fallback);
  if (error instanceof HttpErrorResponse && error.status === 429) {
    return 'Too many requests. Wait before trying again.';
  }
  return fallback;
}
