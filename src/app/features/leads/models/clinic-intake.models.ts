import { PendingTaskDisposition } from './lead.models';

export type ClinicContactMethod = 'phone_call' | 'text_message' | 'email' | 'whatsapp';
export type ClinicImmediateActionType = 'none' | 'follow_up' | 'appointment';
export type ClinicFollowUpPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface ClinicLookupOption {
  id: number;
  code: string;
  label: string;
}

export interface ClinicLookupSelection extends ClinicLookupOption {
  is_active: boolean;
}

export interface ClinicServiceOption {
  id: number;
  label: string;
}

export interface ClinicServiceSelection extends ClinicServiceOption {
  is_active: boolean;
}

export const CLINIC_LOOKUP_GROUPS = [
  'best_contact_time',
  'preferred_language',
  'lead_source',
  'primary_concern',
  'initial_lead_status',
  'referrer_role',
  'diagnosis_status',
  'current_provider_status',
  'medication_trial_status',
  'psychotherapy_status',
  'previous_tms',
  'insurance_status',
  'implant_flag',
  'neurological_flag',
  'safety_flag',
  'next_action',
] as const;

export type ClinicLookupGroup = (typeof CLINIC_LOOKUP_GROUPS)[number];

export type ClinicDropdownOptions = Record<ClinicLookupGroup, ClinicLookupOption[]> & {
  service_interest: ClinicServiceOption[];
};

export interface EligibleAssignee {
  id: string;
  label: string;
}

export interface ClinicIntake {
  preferred_name: string | null;
  date_of_birth: string;
  contact_method: ClinicContactMethod;
  best_contact_time: ClinicLookupSelection | null;
  preferred_language: ClinicLookupSelection | null;
  okay_voicemail: boolean;
  okay_sms: boolean;
  lead_source: ClinicLookupSelection;
  received_at: string;
  service_interest: ClinicServiceSelection;
  primary_concern: ClinicLookupSelection;
  inquiry_summary: string | null;
  initial_lead_status: ClinicLookupSelection;
  referrer_name: string | null;
  referrer_role: ClinicLookupSelection | null;
  referrer_organization: string | null;
  referrer_phone: string | null;
  patient_referral_consent: boolean;
  diagnosis_status: ClinicLookupSelection | null;
  current_provider_status: ClinicLookupSelection | null;
  medication_trial_status: ClinicLookupSelection | null;
  psychotherapy_status: ClinicLookupSelection | null;
  previous_tms: ClinicLookupSelection | null;
  insurance_status: ClinicLookupSelection | null;
  implant_flag: ClinicLookupSelection | null;
  neurological_flag: ClinicLookupSelection | null;
  clinical_handoff_note: string | null;
  safety_flag: ClinicLookupSelection | null;
  next_action: ClinicLookupSelection | null;
  follow_up_due: string | null;
  internal_note: string | null;
  entered_by_user_id: string;
  created_at: string;
  updated_by_user_id: string;
  updated_at: string;
}

export interface ClinicLead {
  id: string;
  tracking_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string;
  whatsapp_number: string | null;
  assigned_owner_id: string;
  row_version: number;
  intake: ClinicIntake;
}

export interface ClinicLeadFields {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string;
  whatsapp_number: string | null;
  date_of_birth: string;
  contact_method: ClinicContactMethod;
  best_contact_time_id: number | null;
  preferred_language_id: number | null;
  okay_voicemail: boolean;
  okay_sms: boolean;
  lead_source_id: number;
  received_at: string;
  service_interest_id: number;
  primary_concern_id: number;
  inquiry_summary: string | null;
  initial_lead_status_id: number;
  assigned_owner_id: string;
  referrer_name: string | null;
  referrer_role_id: number | null;
  referrer_organization: string | null;
  referrer_phone: string | null;
  patient_referral_consent: boolean;
  diagnosis_status_id: number | null;
  current_provider_status_id: number | null;
  medication_trial_status_id: number | null;
  psychotherapy_status_id: number | null;
  previous_tms_id: number | null;
  insurance_status_id: number | null;
  implant_flag_id: number | null;
  neurological_flag_id: number | null;
  clinical_handoff_note: string | null;
  internal_note: string | null;
}

export interface ClinicNoImmediateAction {
  type: 'none';
}

export interface ClinicFollowUpImmediateAction {
  type: 'follow_up';
  due_at: string;
  assigned_user_id: string;
  contact_method: ClinicContactMethod;
  purpose: string;
  remarks: string | null;
  priority: ClinicFollowUpPriority;
}

export interface ClinicAppointmentImmediateAction {
  type: 'appointment';
  scheduled_at: string;
  duration_minutes: number;
  service_id: number;
  responsible_user_id: string;
  remarks: string | null;
}

export type ClinicImmediateAction =
  ClinicNoImmediateAction | ClinicFollowUpImmediateAction | ClinicAppointmentImmediateAction;

export interface ClinicLeadCreateRequest extends ClinicLeadFields {
  immediate_action: ClinicImmediateAction;
}

export interface ClinicImmediateActionSummary {
  type: ClinicImmediateActionType;
  task_id: string | null;
  booking_id: string | null;
  status: string | null;
  due_at: string | null;
  scheduled_at: string | null;
  timezone?: string | null;
  contact_method: ClinicContactMethod | null;
  assignee: EligibleAssignee | null;
  service: ClinicServiceOption | null;
}

export interface ClinicLeadCreateResponse {
  success: boolean;
  message: string | null;
  data: ClinicLead;
  immediate_action: ClinicImmediateActionSummary;
  idempotent_replay: boolean;
}

export type ClinicLeadUpdateFields = Partial<ClinicLeadFields> & {
  assignment_reason?: string;
  pending_task_disposition?: PendingTaskDisposition;
};

export interface ClinicLeadUpdateRequest extends ClinicLeadUpdateFields {
  row_version: number;
}
