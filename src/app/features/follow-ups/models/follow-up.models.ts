export const FOLLOW_UP_VIEWS = [
  'all_pending',
  'today',
  'overdue',
  'upcoming',
  'completed',
  'cancelled',
] as const;

export const FOLLOW_UP_CONTACT_METHODS = [
  'phone_call',
  'text_message',
  'email',
  'whatsapp',
  'other',
] as const;

export const FOLLOW_UP_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const FOLLOW_UP_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled'] as const;
export const FOLLOW_UP_OUTCOMES = [
  'connected',
  'not_reached',
  'busy',
  'callback_requested',
  'invalid_contact',
  'not_interested',
  'other',
] as const;
export const FOLLOW_UP_NEXT_ACTIONS = ['none', 'follow_up', 'booking'] as const;

export type FollowUpView = (typeof FOLLOW_UP_VIEWS)[number];
export type FollowUpContactMethod = (typeof FOLLOW_UP_CONTACT_METHODS)[number];
export type FollowUpPriority = (typeof FOLLOW_UP_PRIORITIES)[number];
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];
export type FollowUpOutcomeCode = (typeof FOLLOW_UP_OUTCOMES)[number];
export type FollowUpNextActionType = (typeof FOLLOW_UP_NEXT_ACTIONS)[number];

export interface FollowUpUserSummary {
  id: string;
  label: string;
}

export interface FollowUpLeadSummary {
  id: string;
  tracking_id: string;
  name: string;
  phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  lifecycle_status: string;
  service_interest_id: number | null;
  service_interest_label: string | null;
}

export interface FollowUpOutcomeSummary {
  id: string;
  code: FollowUpOutcomeCode;
  label: string;
  contact_method: FollowUpContactMethod;
  occurred_at: string;
  activity_id: string;
  remarks: string | null;
  performed_by: FollowUpUserSummary;
  recorded_at: string;
  next_action: FollowUpNextActionType;
  next_task_id: string | null;
  booking_id: string | null;
  updated_service_interest_id: number | null;
  updated_lead_row_version: number | null;
}

export interface FollowUpCapabilities {
  can_update: boolean;
  can_complete: boolean;
  can_cancel: boolean;
  can_reassign: boolean;
  can_record_outcome: boolean;
  can_create_next_follow_up: boolean;
  can_create_booking: boolean;
  can_update_service_interest: boolean;
  blocking_reasons: string[];
}

export interface FollowUpTask {
  id: string;
  row_version: number;
  status: FollowUpStatus;
  purpose: string;
  remarks: string | null;
  due_at: string;
  timezone: string | null;
  is_overdue: boolean;
  contact_method: FollowUpContactMethod | null;
  priority: FollowUpPriority;
  assigned_user: FollowUpUserSummary;
  created_by: FollowUpUserSummary;
  lead: FollowUpLeadSummary;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  outcome: FollowUpOutcomeSummary | null;
  capabilities: FollowUpCapabilities;
}

export interface FollowUpPageData {
  items: FollowUpTask[];
  page: number;
  size: number;
  total: number;
}

export interface FollowUpListResponse {
  success: boolean;
  data: FollowUpPageData;
}

export interface FollowUpListFilters {
  view: FollowUpView;
  assignee_id?: string;
  contact_method?: FollowUpContactMethod;
  priority?: FollowUpPriority;
  search?: string;
  page: number;
  size: number;
}

export interface EligibleFollowUpLead extends Omit<FollowUpLeadSummary, 'service_interest_id'> {
  pending_follow_up_count: number;
  next_pending_due_at: string | null;
}

export interface EligibleFollowUpLeadPage {
  items: EligibleFollowUpLead[];
  page: number;
  size: number;
  total: number;
}

export interface EligibleFollowUpLeadResponse {
  success: boolean;
  data: EligibleFollowUpLeadPage;
}

export interface FollowUpAssigneeListResponse {
  success: boolean;
  data: FollowUpUserSummary[];
}

export interface FollowUpCreateRequest {
  lead_id: string;
  due_at: string;
  assigned_user_id: string;
  contact_method: FollowUpContactMethod;
  purpose: string;
  remarks: string | null;
  priority: FollowUpPriority;
}

export interface FollowUpCreateData {
  task: FollowUpTask;
  idempotent_replay: boolean;
  pending_follow_up_count: number;
  warnings: string[];
}

export interface FollowUpCreateResponse {
  success: boolean;
  message: string;
  data: FollowUpCreateData;
}

export interface FollowUpNoNextAction {
  type: 'none';
}

export interface FollowUpNextFollowUpAction {
  type: 'follow_up';
  due_at: string;
  assigned_user_id: string;
  contact_method: FollowUpContactMethod;
  purpose: string;
  remarks: string | null;
  priority: FollowUpPriority;
}

export interface FollowUpNextBookingAction {
  type: 'booking';
  scheduled_at: string;
  duration_minutes: number;
  service_id: number;
  responsible_user_id: string;
  remarks: string | null;
}

export type FollowUpNextAction =
  FollowUpNoNextAction | FollowUpNextFollowUpAction | FollowUpNextBookingAction;

export interface FollowUpOutcomeRequest {
  row_version: number;
  occurred_at: string;
  contact_method: FollowUpContactMethod;
  outcome_code: FollowUpOutcomeCode;
  remarks: string | null;
  service_interest_id?: number;
  lead_row_version?: number;
  next_action: FollowUpNextAction;
}

export interface FollowUpBookingSummary {
  id: string;
  lead_id: string;
  scheduled_at: string;
  duration_minutes: number | null;
  ends_at: string | null;
  timezone: string;
  responsible_user_id: string;
  service_id: number | null;
  status: string;
  row_version: number;
}

export interface FollowUpOutcomeResultData {
  follow_up: FollowUpTask;
  outcome: FollowUpOutcomeSummary;
  activity_id: string;
  next_follow_up: FollowUpTask | null;
  booking: FollowUpBookingSummary | null;
  idempotent_replay: boolean;
  updated_lead_row_version: number | null;
}

export interface FollowUpOutcomeResponse {
  success: boolean;
  message: string;
  data: FollowUpOutcomeResultData;
}

export interface FollowUpDetailResponse {
  success: boolean;
  data: FollowUpTask;
}

export interface FollowUpServiceOption {
  id: number;
  label: string;
}

export interface FollowUpDropdownOptionsResponse {
  success: boolean;
  data: { service_interest: FollowUpServiceOption[] };
}

export interface FollowUpLeadVersionResponse {
  success: boolean;
  data: { id: string; row_version: number };
}
