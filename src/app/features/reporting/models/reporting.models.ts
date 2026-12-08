export const REPORT_TYPES = [
  'lead-acquisition',
  'follow-up-performance',
  'booking-attendance',
  'lead-conversion',
  'source-performance',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];
export type ReportingScope = 'own' | 'team';
export type SortDirection = 'asc' | 'desc';

export interface ReportingDateRange {
  date_from: string;
  date_to: string;
  start_utc: string;
  end_utc: string;
}

export interface ReportingContext {
  scope: ReportingScope;
  scope_description: string;
  timezone: string;
  calculated_at: string;
  date_range: ReportingDateRange;
}

export interface ReportingDataQualityNotice {
  code: string;
  message: string;
  [key: string]: unknown;
}

export interface DashboardMetric {
  code: string;
  label: string;
  value: number | null;
  unit: string;
  availability: string;
  unavailable_reason: string | null;
  definition: string;
  drill_down: DashboardDrillDown | null;
}

export interface DashboardDrillDown {
  route?: string;
  filters?: Record<string, string>;
  [key: string]: unknown;
}

export interface DashboardHeadlineMetric {
  code: string;
  value: number | null;
  unit: string;
  availability: string;
  unavailable_reason: string | null;
  drill_down?: DashboardDrillDown | null;
}

export interface DashboardHeadlineMetrics {
  period: 'all_time';
  total_leads: DashboardHeadlineMetric;
  total_patients: DashboardHeadlineMetric;
  converted_leads: DashboardHeadlineMetric;
  lead_to_patient_percentage: DashboardHeadlineMetric;
}

export interface ReportingUserSummary {
  id: string;
  label: string;
}

export interface DashboardOverdueFollowUp {
  task_id: string;
  lead_id: string;
  tracking_id: string;
  lead_name: string;
  due_at: string;
  timezone: string;
  status: string;
  assigned_staff: ReportingUserSummary;
  can_record_outcome: boolean;
}

export interface DashboardTodayBooking {
  booking_id: string;
  lead_id: string;
  tracking_id: string;
  lead_name: string;
  scheduled_at: string;
  ends_at: string | null;
  timezone: string;
  status: string;
  responsible_staff: ReportingUserSummary;
  can_update: boolean;
}

export interface DashboardList<T = Record<string, unknown>> {
  code: string;
  label: string;
  availability: string;
  unavailable_reason: string | null;
  items: T[];
  drill_down: DashboardDrillDown | null;
}

export interface LeadsReceivedTrendItem {
  bucket: string;
  count: number;
}

export interface ActiveLeadPositionItem {
  position_code: string;
  count: number;
}

export interface DashboardChart<T = Record<string, unknown>> {
  code: string;
  label: string;
  bucket_granularity: string | null;
  items: T[];
  definition: string;
}

export interface DashboardData {
  context: ReportingContext;
  headline_metrics: DashboardHeadlineMetrics;
  current_snapshot_metrics: DashboardMetric[];
  selected_period_metrics: DashboardMetric[];
  lists: DashboardList[];
  charts: DashboardChart[];
  data_quality: ReportingDataQualityNotice[];
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

export interface ReportSourceSelector {
  id: number;
  code: string;
  label: string;
}

export interface ReportSelector {
  id: number | string;
  label: string;
}

export interface ReportSelectorsData {
  sources: ReportSourceSelector[];
  services: ReportSelector[];
  owners: ReportSelector[];
  scopes: ReportingScope[];
}

export interface LeadAcquisitionItem {
  lead_id: string;
  tracking_id: string;
  first_name: string;
  last_name: string;
  received_at: string;
  lifecycle_status: string;
  source_code: string | null;
  source_label: string | null;
  service_label: string | null;
  assigned_user_id: string | null;
  owner_label: string | null;
  operational_position: string;
  converted_at: string | null;
}

export interface FollowUpPerformanceItem {
  task_id: string;
  lead_id: string;
  tracking_id: string;
  title: string;
  status: string;
  due_at: string;
  completed_at: string | null;
  assigned_user_id: string;
  assignee_label: string;
  outcome_code: string | null;
  contact_method: string | null;
  attempt_occurred_at: string | null;
  performed_by: string | null;
  performer_label: string | null;
  is_currently_overdue: boolean;
}

export interface BookingAttendanceItem {
  booking_id: string;
  lead_id: string;
  tracking_id: string;
  scheduled_at: string;
  ends_at: string | null;
  duration_minutes: number | null;
  timezone: string;
  status: string;
  created_at: string;
  attended_at: string | null;
  no_show_recorded_at: string | null;
  cancelled_at: string | null;
  is_currently_unresolved: boolean;
  service_label: string | null;
  responsible_user_id: string;
  responsible_label: string;
}

export interface LeadConversionItem {
  lead_id: string;
  tracking_id: string;
  first_name: string;
  last_name: string;
  received_at: string;
  conversion_id: string | null;
  customer_id: string | null;
  converted_at: string | null;
  attended_at: string | null;
  duplicate_resolution: string | null;
}

export interface SourcePerformanceItem {
  source_code: string;
  source_label: string;
  leads: number;
  leads_with_booking: number;
  leads_with_attendance: number;
  converted_leads: number;
  conversion_rate: number | null;
}

export type ReportItem =
  | LeadAcquisitionItem
  | FollowUpPerformanceItem
  | BookingAttendanceItem
  | LeadConversionItem
  | SourcePerformanceItem;

export interface LeadAcquisitionSummary {
  cohort_leads: number;
}

export interface FollowUpPerformanceSummary {
  tasks: number;
  tasks_with_attempt: number;
  connected_outcomes: number;
  current_pending_as_of_calculated_at: number;
  current_overdue_as_of_calculated_at: number;
}

export interface BookingAttendanceSummary {
  scheduled: number;
  confirmed: number;
  attended: number;
  no_show: number;
  cancelled: number;
  completed: number;
  unresolved: number;
  attendance_rate: number | null;
  attendance_rate_numerator: number;
  attendance_rate_denominator: number;
}

export interface LeadConversionSummary {
  cohort_leads: number;
  converted_leads: number;
  conversion_rate: number | null;
}

export interface SourcePerformanceSummary {
  cohort_leads: number;
}

export type ReportSummary =
  | LeadAcquisitionSummary
  | FollowUpPerformanceSummary
  | BookingAttendanceSummary
  | LeadConversionSummary
  | SourcePerformanceSummary;

export interface ReportData<TItem extends ReportItem = ReportItem> {
  report: ReportType;
  context: ReportingContext;
  applied_filters: Record<string, unknown>;
  definitions: Record<string, string>;
  summary: ReportSummary;
  items: TItem[];
  page: number;
  size: number;
  total: number;
  data_quality: ReportingDataQualityNotice[];
}

export interface ReportingRequestParams {
  date_from?: string;
  date_to?: string;
  scope?: ReportingScope;
  source_id?: number;
  service_id?: number;
  owner_id?: string;
  lifecycle?: string;
  operational_position?: string;
  assignee_id?: string;
  responsible_id?: string;
  status?: string;
  outcome?: string;
  converted?: boolean;
  page?: number;
  size?: number;
  sort?: string;
  direction?: SortDirection;
}
