export const BOOKING_VIEWS = [
  'today',
  'upcoming',
  'past_unresolved',
  'attended',
  'no_show',
  'cancelled',
  'all',
] as const;

export type BookingView = (typeof BOOKING_VIEWS)[number];
export type BookingStatus =
  | 'scheduled'
  | 'confirmed'
  | 'attended'
  | 'no_show'
  | 'cancelled'
  | 'completed';

export interface BookingReference {
  id: string | number;
  label: string;
}

export interface BookingLeadSummary {
  id: string;
  tracking_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  lifecycle_status: string;
}

export interface BookingCapabilities {
  can_confirm: boolean;
  can_reschedule: boolean;
  can_cancel: boolean;
  can_mark_attended: boolean;
  can_mark_no_show: boolean;
  can_rebook: boolean;
  can_view_lead: boolean;
  can_convert_to_patient: boolean;
  patient_conversion_blocking_reason: string | null;
  existing_patient_id: string | null;
  conversion_id: string | null;
  can_view_patient: boolean;
  can_mark_attended_and_convert: boolean;
  can_convert_attended_booking: boolean;
  attend_and_convert_blocking_reason: string | null;
  blocking_reasons: string[];
}

export interface Booking {
  id: string;
  row_version: number;
  lead: BookingLeadSummary;
  service: BookingReference | null;
  responsible_user: BookingReference;
  scheduled_at: string;
  duration_minutes: number | null;
  ends_at: string | null;
  timezone: string;
  status: BookingStatus;
  remarks: string | null;
  attended_at: string | null;
  attended_by: string | null;
  attendance_recorded_at: string | null;
  attendance_remarks: string | null;
  no_show_recorded_at: string | null;
  no_show_recorded_by: string | null;
  no_show_reason: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  source: string;
  origin_type: string | null;
  rebooked_from_booking_id: string | null;
  created_at: string;
  updated_at: string;
  patient_conversion_completed: boolean;
  patient_converted_at: string | null;
  patient_display_state: string;
  patient_display_label: string;
  capabilities: BookingCapabilities;
}

export interface BookingFilters {
  view: BookingView;
  search: string;
  service_id: number | null;
  responsible_user_id: string;
  status: BookingStatus | '';
  date_from: string;
  date_to: string;
  page: number;
  size: number;
}

export interface BookingPage {
  items: Booking[];
  page: number;
  size: number;
  total: number;
  view: BookingView;
  timezone: string;
}

export interface BookingListResponse {
  success: boolean;
  data: BookingPage;
}

export interface BookingResult {
  booking: Booking;
  idempotent_replay: boolean;
}

export interface BookingResponse {
  success: boolean;
  message: string;
  data: BookingResult;
}

export interface BookingAttendAndConvertRequest {
  lead_row_version: number;
  booking_row_version: number;
  attended_at?: string;
  attendance_remarks?: string | null;
  duplicate_resolution?: 'create_new' | 'link_existing';
  existing_patient_id?: string | null;
  pending_acquisition_task_disposition?: 'cancel' | 'retain';
  pending_task_reason?: string | null;
  conversion_reason?: string | null;
}

export interface BookingPatientConversionSummary {
  completed: boolean;
  conversion_id: string;
  patient_id: string | null;
  source_booking_id: string | null;
  booking_service_id: number | null;
  booking_service_label: string | null;
  source_attended_at: string | null;
  converted_at: string;
  converted_by: string;
  duplicate_resolution: 'create_new' | 'link_existing';
  lead_status: string;
  lead_row_version: number;
}

export interface BookingAttendAndConvertResult {
  booking: Booking;
  patient_conversion: BookingPatientConversionSummary;
  idempotent_replay: boolean;
}

export interface BookingAttendAndConvertResponse {
  success: boolean;
  message: string;
  data: BookingAttendAndConvertResult;
}

export interface BookingHistoryEvent {
  id: string;
  event_type: 'created' | 'confirmed' | 'cancelled' | 'rescheduled' | 'attended' | 'no_show' | 'rebooked';
  previous_status: BookingStatus | null;
  new_status: BookingStatus;
  previous_scheduled_at: string | null;
  new_scheduled_at: string;
  previous_ends_at: string | null;
  new_ends_at: string | null;
  previous_timezone: string | null;
  new_timezone: string;
  previous_duration_minutes: number | null;
  new_duration_minutes: number | null;
  actual_at: string | null;
  reason: string | null;
  remarks: string | null;
  related_booking_id: string | null;
  recorded_by: string;
  recorded_at: string;
}

export interface BookingHistoryResponse {
  success: boolean;
  data: {
    items: BookingHistoryEvent[];
    page: number;
    size: number;
    total: number;
  };
}

export interface EligibleBookingLead {
  id: string;
  tracking_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  lifecycle_status: string;
  service_interest_id: number | null;
  service_interest_label: string | null;
}

export interface EligibleBookingLeadResponse {
  success: boolean;
  data: {
    items: EligibleBookingLead[];
    page: number;
    size: number;
    total: number;
  };
}

export interface BookingAssigneeResponse {
  success: boolean;
  data: BookingReference[];
}

export interface BookingServiceOption {
  id: number;
  label: string;
}

export interface BookingDropdownResponse {
  success: boolean;
  data: { service_interest: BookingServiceOption[] } & Record<string, unknown>;
}

export interface BookingCreateRequest {
  lead_id: string;
  scheduled_at: string;
  duration_minutes: number;
  responsible_user_id: string;
  service_id: number;
  timezone: string;
  remarks: string | null;
}

export interface BookingConfirmRequest {
  row_version: number;
  remarks: string | null;
}

export interface BookingReasonRequest {
  row_version: number;
  reason: string;
}

export interface BookingAttendRequest {
  row_version: number;
  attended_at: string;
  remarks: string | null;
}

export interface BookingRescheduleRequest {
  row_version: number;
  scheduled_at: string;
  duration_minutes: number;
  reason: string;
  timezone: string;
}

export interface BookingRebookRequest extends BookingRescheduleRequest {
  responsible_user_id: string;
  service_id: number;
  remarks: string | null;
}

export type BookingAction = 'confirm' | 'attend' | 'no-show' | 'cancel' | 'reschedule' | 'rebook';
export type BookingMutationRequest =
  | BookingCreateRequest
  | BookingConfirmRequest
  | BookingReasonRequest
  | BookingAttendRequest
  | BookingRescheduleRequest
  | BookingRebookRequest;
