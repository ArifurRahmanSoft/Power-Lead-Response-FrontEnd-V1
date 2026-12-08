export const EMAIL_STATUSES = [
  'unknown',
  'unverified',
  'valid',
  'invalid',
  'bounced',
  'risky',
  'disposable',
] as const;

export const LEAD_STATUSES = [
  'new',
  'qualified',
  'contacted',
  'engaged',
  'converted',
  'disqualified',
] as const;

export const LEAD_SOURCES = ['manual', 'import'] as const;
export const LEAD_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const COMPANY_SIZES = [
  'self_employed',
  '1_10',
  '11_50',
  '51_200',
  '201_500',
  '501_1000',
  '1001_5000',
  '5001_10000',
  '10000_plus',
] as const;
export const REVENUE_PERIODS = ['monthly', 'quarterly', 'annual'] as const;
export const CONSENT_STATUSES = [
  'unknown',
  'not_requested',
  'granted',
  'denied',
  'withdrawn',
] as const;

export type EmailStatus = (typeof EMAIL_STATUSES)[number];
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type LeadSource = (typeof LEAD_SOURCES)[number];
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];
export type CompanySize = (typeof COMPANY_SIZES)[number];
export type RevenuePeriod = (typeof REVENUE_PERIODS)[number];
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const LEAD_OPERATIONAL_POSITIONS = [
  'all',
  'patient',
  'archived',
  'closed',
  'attended_conversion_pending',
  'attendance_pending',
  'booked',
  'follow_up_overdue',
  'follow_up_scheduled',
  'needs_next_action',
  'new_contact_pending',
] as const;

export type LeadOperationalPosition = (typeof LEAD_OPERATIONAL_POSITIONS)[number];

export interface LeadOperationalUserSummary {
  id: string;
  label: string;
}

export interface LeadOperationalTarget {
  type: string;
  id: string;
}

export interface LeadOperationalFollowUp {
  id: string;
  due_at: string;
  timezone: string | null;
  status: string;
  contact_method: string | null;
  assigned_staff: LeadOperationalUserSummary;
  is_overdue: boolean;
}

export interface LeadOperationalBooking {
  id: string;
  scheduled_at: string;
  expected_end_at: string;
  timezone: string;
  status: string;
  responsible_staff: LeadOperationalUserSummary;
  attention_state: string;
}

export interface LeadOperationalAttention {
  indicators: string[];
  pending_follow_up_count: number;
  overdue_follow_up_count: number;
  unresolved_past_booking_count: number;
}

export interface LeadOperationalRecommendedAction {
  code:
    | 'view_patient'
    | 'convert_attended_booking'
    | 'record_attendance'
    | 'view_scheduled_booking'
    | 'record_follow_up_outcome'
    | 'decide_next_action'
    | 'create_first_follow_up_or_log_contact'
    | 'none'
    | (string & {});
  label: string;
  can_perform: boolean;
  blocking_reasons: string[];
  target: LeadOperationalTarget | null;
  due_at: string | null;
  scheduled_at: string | null;
  timezone: string | null;
  assigned_staff: LeadOperationalUserSummary | null;
}

export interface LeadOperationalLastCommunication {
  activity_id: string;
  method: string;
  outcome_code: string;
  outcome_label: string;
  occurred_at: string;
  performer: LeadOperationalUserSummary | null;
}

export interface LeadOperationalCapabilities {
  can_create_follow_up: boolean;
  can_log_contact: boolean;
  can_view_patient: boolean;
}

export interface LeadOperationalSummary {
  position_code: LeadOperationalPosition;
  position_label: string;
  attention: LeadOperationalAttention;
  next_follow_up: LeadOperationalFollowUp | null;
  next_booking: LeadOperationalBooking | null;
  recommended_action: LeadOperationalRecommendedAction;
  last_communication: LeadOperationalLastCommunication | null;
  capabilities: LeadOperationalCapabilities;
  calculated_at: string;
}

export interface LeadFieldsDto {
  first_name: string;
  last_name: string;
  email: string;
  designation?: string | null;
  company?: string | null;
  country?: string | null;
  email_status: EmailStatus;
  linkedin_url?: string | null;
  facebook_url?: string | null;
  instagram_url?: string | null;
  x_url?: string | null;
  github_url?: string | null;
  phone?: string | null;
  whatsapp_number?: string | null;
  city?: string | null;
  state?: string | null;
  company_website?: string | null;
  industry?: string | null;
  service_requested?: string | null;
  company_size?: CompanySize | null;
  revenue_amount?: string | null;
  revenue_currency?: string | null;
  revenue_period?: RevenuePeriod | null;
  notes?: string | null;
  consent_status: ConsentStatus;
  consent_evidence?: string | null;
  consent_reference?: string | null;
}

export interface Lead extends LeadFieldsDto {
  id: string;
  tracking_id: string;
  source: LeadSource;
  status: LeadStatus;
  priority: LeadPriority;
  assigned_user_id: string | null;
  import_batch_id: string | null;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
  row_version: number;
  can_convert_to_customer: boolean;
  conversion_blocking_reason: string | null;
  can_mark_engaged: boolean;
  engagement_blocking_reason: string | null;
  email_summary?: LeadEmailSummary;
  sms_summary?: LeadSmsSummary;
  operational_summary?: LeadOperationalSummary | null;
}

export type LeadEmailState =
  'not_contacted_by_email' | 'queued' | 'processing' | 'sent' | 'failed' | 'unknown' | 'cancelled';

export type LeadEmailStage = 'initial' | 'follow_up' | 'second_follow_up' | 'final_follow_up';

export interface LeadEmailSummary {
  state: LeadEmailState;
  stage: LeadEmailStage | null;
  attempted_at?: string | null;
  sent_at?: string | null;
  last_successful_email_at?: string | null;
  attempt_count: number;
}

export interface LeadSmsSummary {
  contact_type: LeadEmailStage | null;
  provider_status: string;
  last_successful_at: string | null;
}

export interface LeadCreateRequest extends LeadFieldsDto {
  assigned_user_id?: string | null;
  status?: LeadStatus;
  priority?: LeadPriority;
}

export type LeadUpdateFields = Partial<LeadFieldsDto> & {
  assigned_user_id?: string | null;
  status?: LeadStatus;
  priority?: LeadPriority;
  assignment_reason?: string;
  pending_task_disposition?: PendingTaskDisposition;
};

export interface LeadUpdateRequest extends LeadUpdateFields {
  row_version: number;
}

export interface LeadEngageRequest {
  row_version: number;
  reason: string;
}

export interface LeadFilters {
  search?: string;
  name?: string;
  email?: string;
  company?: string;
  country?: string;
  industry?: string;
  service_requested?: string;
  status?: LeadStatus | '';
  email_status?: EmailStatus | '';
  source?: LeadSource | '';
  assigned_user_id?: string;
  priority?: LeadPriority | '';
  email_state?: LeadEmailState | '';
  email_stage?: LeadEmailStage | '';
  operational_position?: Exclude<LeadOperationalPosition, 'all' | 'patient' | 'archived'> | '';
  has_overdue_follow_up?: true;
}

export interface LeadServiceOption {
  label: string;
  value: string;
}

export interface PageData<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export type AllLeadsConversion = 'all' | 'converted' | 'not_converted';
export type AllLeadsScope = 'own' | 'team';

export interface AllLeadServiceReference {
  id: number;
  label: string;
}

export interface AllLeadUserReference {
  id: string;
  label: string;
}

export interface AllLeadOperationalSummary {
  position_code: string;
  position_label: string;
}

export interface AllLeadItem {
  id: string;
  tracking_id: string;
  name: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  service_interest: AllLeadServiceReference | null;
  lifecycle_status: LeadStatus;
  operational_summary: AllLeadOperationalSummary;
  assigned_user: AllLeadUserReference | null;
  is_converted: boolean;
  patient_reference?: { id: string } | null;
  can_view_lead: boolean;
  can_view_patient: boolean;
}

export interface AllLeadsPage {
  items: AllLeadItem[];
  page: number;
  size: number;
  total: number;
  scope: AllLeadsScope;
  scope_description: string;
  applied_filters: Record<string, unknown>;
  calculated_at: string;
}

export interface AllLeadsRequestParams {
  page?: number;
  size?: number;
  search?: string;
  service_id?: number;
  status?: LeadStatus;
  operational_position?: string;
  assigned_user_id?: string;
  conversion?: AllLeadsConversion;
  scope?: AllLeadsScope;
}

export interface DataResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface ActionResponse {
  success: boolean;
  message: string;
}

export const PENDING_TASK_DISPOSITIONS = ['transfer', 'retain', 'cancel'] as const;
export type PendingTaskDisposition = (typeof PENDING_TASK_DISPOSITIONS)[number];

export interface LeadAssignmentHistory {
  id: string;
  lead_id: string;
  previous_assignee_id: string | null;
  new_assignee_id: string;
  actor_user_id: string;
  assigned_at: string;
  reason: string;
  task_disposition: PendingTaskDisposition;
  affected_task_count: number;
  lead_row_version: number;
}

export const LEAD_ACTIVITY_TYPES = [
  'initial_contact',
  'follow_up',
  'inbound_reply',
  'note',
] as const;
export const LEAD_ACTIVITY_CHANNELS = ['email', 'phone', 'sms', 'whatsapp', 'other'] as const;
export const LEAD_ACTIVITY_DIRECTIONS = ['outbound', 'inbound', 'internal'] as const;

export type LeadActivityType = (typeof LEAD_ACTIVITY_TYPES)[number];
export type LeadActivityChannel = (typeof LEAD_ACTIVITY_CHANNELS)[number];
export type LeadActivityDirection = (typeof LEAD_ACTIVITY_DIRECTIONS)[number];

export interface LeadActivityValues {
  activity_type: LeadActivityType;
  channel: LeadActivityChannel;
  direction: LeadActivityDirection;
  occurred_at: string;
  performed_by: string | null;
  outcome: string | null;
  notes: string | null;
}

export interface LeadActivity extends LeadActivityValues {
  id: string;
  lead_id: string;
  related_activity_id: string | null;
  recorded_by: string;
  recorded_at: string;
  is_system: boolean;
  is_amendment: boolean;
  externally_performed: boolean;
  provider_verified: boolean;
  amendment_reason: string | null;
  outbound_message_id?: string | null;
  message_status?: string | null;
  message_events?: Array<{
    status: string;
    safe_reason: string | null;
    occurred_at: string;
  }>;
  email_delivery_verified: boolean;
}

export interface ManualReplyCreateRequest {
  channel: LeadActivityChannel;
  occurred_at: string;
  summary: string;
  related_outbound_activity_id: string;
}

export interface ManualReply {
  id: string;
  lead_id: string;
  channel: LeadActivityChannel;
  occurred_at: string;
  summary: string;
  related_outbound_activity_id: string;
  recorded_by: string;
  recorded_at: string;
  provider_verified: boolean;
}

export const BOOKING_STATUSES = [
  'scheduled',
  'confirmed',
  'attended',
  'no_show',
  'cancelled',
  'completed',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type BookingSource = 'manual' | LeadActivityChannel;

export interface LeadBooking {
  id: string;
  lead_id: string;
  scheduled_at: string;
  duration_minutes: number | null;
  ends_at: string | null;
  timezone: string | null;
  responsible_user_id: string;
  source: BookingSource;
  status: BookingStatus;
  notes: string | null;
  provider_verified: boolean;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
  row_version: number;
}

export interface LeadBookingCreateRequest {
  scheduled_at: string;
  duration_minutes: number;
  responsible_user_id: string;
  source: BookingSource;
  status: Extract<BookingStatus, 'scheduled' | 'confirmed'>;
  notes: string | null;
}

export interface LeadBookingTransitionRequest {
  row_version: number;
  notes: string | null;
}

export interface LeadBookingRescheduleRequest extends LeadBookingTransitionRequest {
  scheduled_at: string;
  duration_minutes: number;
}

export type LeadBookingEventType =
  'created' | 'confirmed' | 'cancelled' | 'rescheduled' | 'attended' | 'no_show' | 'rebooked';

export interface LeadBookingEvent {
  id: string;
  event_type: LeadBookingEventType;
  previous_status: BookingStatus | null;
  new_status: BookingStatus;
  previous_scheduled_at: string | null;
  new_scheduled_at: string;
  previous_duration_minutes: number | null;
  new_duration_minutes: number | null;
  previous_ends_at: string | null;
  new_ends_at: string | null;
  previous_timezone: string | null;
  new_timezone: string | null;
  notes: string | null;
  recorded_by: string;
  recorded_at: string;
}

export interface LeadActivityCreateRequest extends LeadActivityValues {
  related_activity_id?: string | null;
}

export interface LeadActivityAmendRequest extends Partial<LeadActivityValues> {
  amendment_reason: string;
}

export interface LeadImportSummary {
  total: number;
  valid: number;
  warning: number;
  invalid: number;
  duplicate: number;
  inserted: number;
  skipped: number;
  failed: number;
}

export type LeadImportStatus = 'previewed' | 'committing' | 'completed' | 'completed_with_errors';

export interface LeadImportBatch {
  id: string;
  status: LeadImportStatus;
  file_name: string;
  mapping: Record<string, string>;
  summary: LeadImportSummary;
  expires_at: string;
  created_at: string;
  committed_at: string | null;
}

export interface LeadImportRowError {
  field: string;
  message: string;
}

export interface LeadImportRow {
  row_number: number;
  status: 'valid' | 'invalid' | 'duplicate' | 'inserted' | 'failed' | (string & {});
  errors: LeadImportRowError[];
  warnings: LeadImportRowError[];
  values: Record<string, unknown>;
  lead_id: string | null;
}

export const LEAD_STATUS_TRANSITIONS: Readonly<Record<LeadStatus, readonly LeadStatus[]>> = {
  new: ['qualified', 'contacted', 'disqualified'],
  qualified: ['contacted', 'disqualified'],
  contacted: ['engaged', 'disqualified'],
  engaged: ['converted', 'disqualified'],
  converted: [],
  disqualified: ['new'],
};

export const IMPORT_CANONICAL_FIELDS = [
  'first_name',
  'last_name',
  'date_of_birth',
  'phone',
  'whatsapp_number',
  'email',
  'contact_method',
  'best_contact_time',
  'preferred_language',
  'okay_voicemail',
  'okay_sms',
  'lead_source',
  'received_at',
  'service_interest',
  'primary_concern',
  'inquiry_summary',
  'initial_lead_status',
  'assigned_owner_id',
  'referrer_name',
  'referrer_role',
  'referrer_organization',
  'referrer_phone',
  'patient_referral_consent',
  'diagnosis_status',
  'current_provider_status',
  'medication_trial_status',
  'psychotherapy_status',
  'previous_tms',
  'insurance_status',
  'implant_flag',
  'neurological_flag',
  'clinical_handoff_note',
  'internal_note',
] as const;

export const IMPORT_FIELD_LABELS: Readonly<
  Record<(typeof IMPORT_CANONICAL_FIELDS)[number], string>
> = {
  first_name: 'Legal first name',
  last_name: 'Legal last name',
  date_of_birth: 'Date of birth',
  phone: 'Mobile phone',
  whatsapp_number: 'WhatsApp number',
  email: 'Email',
  contact_method: 'Preferred contact method',
  best_contact_time: 'Best time to contact',
  preferred_language: 'Preferred language',
  okay_voicemail: 'Voicemail permission',
  okay_sms: 'Care-related SMS consent',
  lead_source: 'Lead source',
  received_at: 'Received on',
  service_interest: 'Service interest',
  primary_concern: 'Primary concern',
  inquiry_summary: 'Inquiry summary',
  initial_lead_status: 'Initial intake status',
  assigned_owner_id: 'Assigned owner ID',
  referrer_name: 'Referring provider / contact',
  referrer_role: 'Referrer role',
  referrer_organization: 'Referrer organization',
  referrer_phone: 'Referrer phone',
  patient_referral_consent: 'Patient referral consent',
  diagnosis_status: 'Diagnosis status',
  current_provider_status: 'Current mental health provider',
  medication_trial_status: 'Prior medication trials',
  psychotherapy_status: 'Prior psychotherapy',
  previous_tms: 'Previous TMS',
  insurance_status: 'Insurance status',
  implant_flag: 'Metal or implanted device concern',
  neurological_flag: 'Seizure / neurological history',
  clinical_handoff_note: 'Clinical handoff note',
  internal_note: 'Internal routing note',
};
