export interface ApiDataResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export type ReceiverConnectionState =
  | 'connected'
  | 'reconnect_required'
  | 'disconnected'
  | 'error';

export type ReceiverInitialSyncState =
  | 'pending'
  | 'in_progress'
  | 'complete'
  | 'failed'
  | 'disconnected';

export interface GmailReceiverAccount {
  id: string;
  provider: 'gmail';
  verified_email: string;
  display_label: string;
  connection_state: ReceiverConnectionState;
  initial_sync_state: ReceiverInitialSyncState;
  granted_scopes: string[];
  last_successful_sync_at: string | null;
  last_sync_error_code: string | null;
  is_active: boolean;
  is_private_to_connector: true;
  can_manage: boolean;
  can_view_inbox: boolean;
  can_reply: boolean;
  can_sync: boolean;
  row_version: number;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
}

export interface GmailReceiverAccountPage {
  items: GmailReceiverAccount[];
  page: number;
  size: number;
  total: number;
  pages: number;
}

export interface GmailConnectReadiness {
  settings_present: Record<string, boolean>;
  missing_settings: string[];
  invalid_settings: string[];
  oauth_ready: boolean;
}

export interface GmailConnectRequest {
  display_label: string | null;
  login_hint?: string;
}

export interface GmailOAuthStart {
  operation_id: string;
  authorization_url: string;
  expires_at: string;
}

export type GmailOAuthStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'denied'
  | 'failed'
  | 'expired';

export interface GmailOAuthOperation {
  id: string;
  status: GmailOAuthStatus;
  safe_error_code: string | null;
  receiver_account_id: string | null;
  expires_at: string;
  completed_at: string | null;
}

export interface GmailSyncResult {
  receiver_account_id: string;
  sync_mode: 'initial' | 'incremental' | 'bounded_resync';
  imported_messages: number;
  updated_messages: number;
  removed_messages: number;
  capped: boolean;
  initial_sync_state: ReceiverInitialSyncState;
  last_successful_sync_at: string;
}
