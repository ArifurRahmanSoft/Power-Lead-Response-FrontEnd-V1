import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  ClinicLeadVoiceExtractResponse,
  ClinicVoiceTemporalContext,
  LeadVoiceExtractResponse,
  LeadVoiceRecording,
} from '../models/lead-voice.models';

@Injectable({ providedIn: 'root' })
export class LeadVoiceService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${API_CONFIG.baseUrl}/leads/voice-extract`;

  extract(recording: LeadVoiceRecording): Observable<LeadVoiceExtractResponse> {
    const body = this.audioForm(recording);
    return this.http.post<LeadVoiceExtractResponse>(this.endpoint, body);
  }

  extractClinic(
    recording: LeadVoiceRecording,
    context: ClinicVoiceTemporalContext,
  ): Observable<ClinicLeadVoiceExtractResponse> {
    const body = this.audioForm(recording);
    body.append('mode', 'clinic');
    if (context.referenceTimestamp && context.timezone) {
      body.append('reference_timestamp', context.referenceTimestamp);
      body.append('timezone', context.timezone);
    }
    return this.http.post<ClinicLeadVoiceExtractResponse>(this.endpoint, body);
  }

  private audioForm(recording: LeadVoiceRecording): FormData {
    const body = new FormData();
    body.append('audio', recording.blob, recording.filename);
    return body;
  }
}
