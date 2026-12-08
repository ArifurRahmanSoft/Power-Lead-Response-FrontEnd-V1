import { CompanySize, RevenuePeriod } from './lead.models';
import { ClinicContactMethod } from './clinic-intake.models';

export const LEAD_VOICE_MAX_DURATION_SECONDS = 120;

export interface LeadVoiceDraft {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  country: string | null;
  designation: string | null;
  company: string | null;
  city: string | null;
  state: string | null;
  company_website: string | null;
  industry: string | null;
  company_size: CompanySize | null;
  revenue_amount: string | number | null;
  revenue_currency: string | null;
  revenue_period: RevenuePeriod | null;
  linkedin_url: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  x_url: string | null;
  github_url: string | null;
  service_requested: string | null;
  notes: string | null;
}

export type LeadVoiceFieldName = keyof LeadVoiceDraft;
export type LeadVoiceFormValues = Partial<Record<LeadVoiceFieldName, string>>;

export interface LeadVoiceFieldError {
  field: string;
  message: string;
}

export interface LeadVoiceExtractResponse {
  transcript: string;
  extracted_fields: Partial<LeadVoiceDraft>;
  field_errors: LeadVoiceFieldError[];
  review_warnings: string[];
}

export interface ClinicLeadVoiceDraft {
  first_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  contact_method: ClinicContactMethod | null;
  best_contact_time_id: number | null;
  preferred_language_id: number | null;
  okay_voicemail: boolean | null;
  okay_sms: boolean | null;
  lead_source_id: number | null;
  received_at: string | null;
  service_interest_id: number | null;
  primary_concern_id: number | null;
  inquiry_summary: string | null;
  initial_lead_status_id: number | null;
  assigned_owner_id: string | null;
  referrer_name: string | null;
  referrer_role_id: number | null;
  referrer_organization: string | null;
  referrer_phone: string | null;
  patient_referral_consent: boolean | null;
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

export type ClinicVoiceFieldName = keyof ClinicLeadVoiceDraft;
export type ClinicVoiceApplyValues = {
  [Field in ClinicVoiceFieldName]?: Exclude<ClinicLeadVoiceDraft[Field], null>;
};

export interface ClinicVoiceIssue {
  field: string;
  code: string;
  message: string;
  candidate: string | boolean | null;
}

export interface ClinicVoiceFieldProvenance {
  field: string;
  candidate: string | boolean;
  evidence: string | null;
}

export interface ClinicVoiceConfirmationRequired {
  field: string;
  proposed_value: string | number | boolean;
  candidate: string | boolean;
  evidence: string | null;
  reason: string;
}

export interface ClinicLeadVoiceExtractResponse {
  mode: 'clinic';
  transcript: string;
  extracted_fields: ClinicLeadVoiceDraft;
  unresolved_issues: ClinicVoiceIssue[];
  field_provenance: ClinicVoiceFieldProvenance[];
  confirmation_required: ClinicVoiceConfirmationRequired[];
  review_warnings: string[];
}

export interface ClinicVoiceTemporalContext {
  referenceTimestamp: string;
  timezone: string;
}

export interface LeadVoiceRecording {
  blob: Blob;
  filename: string;
  mimeType: string;
}

export type LeadVoiceRecordingErrorCode =
  | 'unsupported'
  | 'insecure'
  | 'permission-denied'
  | 'device-not-found'
  | 'device-unavailable'
  | 'recording-failed';

export class LeadVoiceRecordingError extends Error {
  constructor(
    readonly code: LeadVoiceRecordingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LeadVoiceRecordingError';
  }
}
