export interface MailParticipant {
  name: string | null;
  email: string;
}

export interface ReceivedMailThread {
  id: string;
  receiver_account_id: string;
  subject: string;
  snippet: string;
  participants: MailParticipant[];
  last_message_at: string;
  provider_unread: boolean;
  crm_unread: boolean;
  message_count: number;
}

export interface ReceivedMailThreadPage {
  items: ReceivedMailThread[];
  page: number;
  size: number;
  total: number;
  pages: number;
}

export interface ReceivedMailAttachment {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

export interface ReceivedMailMessage {
  id: string;
  provider_message_id: string;
  direction: 'inbound' | 'outbound';
  sender: MailParticipant | null;
  recipients: MailParticipant[];
  subject: string;
  snippet: string;
  body_text: string | null;
  body_html_sanitized: string | null;
  provider_labels: string[];
  provider_unread: boolean;
  provider_available: boolean;
  message_at: string;
  attachments: ReceivedMailAttachment[];
}

export interface ReceivedMailThreadDetail {
  thread: ReceivedMailThread;
  messages: ReceivedMailMessage[];
}

export interface ReceivedMailReadResult {
  thread_id: string;
  crm_unread: false;
  read_at: string;
}

export type GmailReplyStatus = 'sending' | 'sent' | 'failed' | 'unknown';

export interface GmailReplyOperation {
  id: string;
  receiver_account_id: string;
  thread_id: string;
  status: GmailReplyStatus;
  safe_error_code: string | null;
  provider_message_id: string | null;
  sent_at: string | null;
  created_at: string;
  replayed: boolean;
}

export interface GmailReplyRecovery {
  found: boolean;
  in_progress: boolean;
  operation: GmailReplyOperation | null;
}

export interface PendingGmailReply {
  readonly accountId: string;
  readonly threadId: string;
  readonly bodyText: string;
  readonly idempotencyKey: string;
  readonly operationId?: string;
}
