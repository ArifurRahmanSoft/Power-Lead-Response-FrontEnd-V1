export type CommunicationMethod = 'email' | 'phone' | 'sms' | 'whatsapp' | 'other';

export type CommunicationOutcome =
  | 'connected'
  | 'not_reached'
  | 'busy'
  | 'callback_requested'
  | 'invalid_contact'
  | 'not_interested'
  | 'other'
  | 'unspecified';

export interface CommunicationOption<T extends string = string> {
  value: T;
  label: string;
}

export interface CommunicationFilterOptions {
  methods: CommunicationOption<CommunicationMethod>[];
  outcomes: CommunicationOption<CommunicationOutcome>[];
}

export interface CommunicationUserSummary {
  id: string | null;
  label: string;
  kind: 'user' | 'unknown' | 'system';
}

export interface CommunicationReference {
  id: string;
  type: string;
}

export interface PendingFollowUpSummary {
  id: string;
  due_at: string;
  status: string;
  contact_method: string | null;
  assigned_user: CommunicationUserSummary;
}

export interface ActiveBookingSummary {
  id: string;
  scheduled_at: string;
  status: string;
  responsible_user: CommunicationUserSummary;
}

export interface CommunicationCapabilities {
  can_view_lead: boolean;
  can_view_history: boolean;
}

export interface LeadCommunicationSummary {
  lead_id: string;
  tracking_id: string;
  name: string;
  phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  assigned_owner: CommunicationUserSummary | null;
  lifecycle_status: string;
  service_interest_label: string | null;
  total_attempts: number;
  connected_count: number;
  first_communication_at: string;
  latest_communication_at: string;
  latest_method: string;
  latest_outcome: string | null;
  next_pending_follow_up: PendingFollowUpSummary | null;
  next_active_booking: ActiveBookingSummary | null;
  capabilities: CommunicationCapabilities;
}

export interface CommunicationHistoryItem {
  id: string;
  source_type: 'manual_activity' | 'follow_up_outcome';
  source_reference: CommunicationReference | null;
  occurred_at: string;
  recorded_at: string;
  performer: CommunicationUserSummary | null;
  method: string;
  direction: string;
  outcome: string | null;
  outcome_code: string;
  remarks: string | null;
  linked_follow_up: CommunicationReference | null;
  resulting_next_follow_up: CommunicationReference | null;
  resulting_booking: CommunicationReference | null;
}

export interface CommunicationPage<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface CommunicationHistoryPage extends CommunicationPage<CommunicationHistoryItem> {
  lead_id: string;
}

export interface CommunicationResponse<T> {
  success: boolean;
  data: T;
}

export interface CommunicationListFilters {
  search?: string;
  assigned_user_id?: string;
  method?: CommunicationMethod;
  outcome?: CommunicationOutcome;
  date_from?: string;
  date_to?: string;
  page: number;
  size: number;
}
