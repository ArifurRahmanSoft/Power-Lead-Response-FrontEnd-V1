import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  ClinicDropdownOptions,
  ClinicLead,
  ClinicLeadCreateRequest,
  ClinicLeadCreateResponse,
  ClinicLeadUpdateRequest,
  EligibleAssignee,
} from '../models/clinic-intake.models';
import { DataResponse } from '../models/lead.models';

@Injectable({ providedIn: 'root' })
export class ClinicIntakeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/leads`;
  private readonly mutations = new Subject<void>();

  readonly mutations$ = this.mutations.asObservable();

  getDropdownOptions(): Observable<DataResponse<ClinicDropdownOptions>> {
    return this.http.get<DataResponse<ClinicDropdownOptions>>(`${this.baseUrl}/dropdown-options`);
  }

  getEligibleAssignees(): Observable<DataResponse<EligibleAssignee[]>> {
    return this.http.get<DataResponse<EligibleAssignee[]>>(`${this.baseUrl}/eligible-assignees`);
  }

  create(
    request: ClinicLeadCreateRequest,
    idempotencyKey: string,
  ): Observable<ClinicLeadCreateResponse> {
    return this.http
      .post<ClinicLeadCreateResponse>(`${this.baseUrl}/clinic`, request, {
        headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
      })
      .pipe(tap(() => this.mutations.next()));
  }

  get(leadId: string): Observable<DataResponse<ClinicLead>> {
    return this.http.get<DataResponse<ClinicLead>>(`${this.baseUrl}/${leadId}/clinic-intake`);
  }

  update(leadId: string, request: ClinicLeadUpdateRequest): Observable<DataResponse<ClinicLead>> {
    return this.http
      .patch<DataResponse<ClinicLead>>(`${this.baseUrl}/${leadId}/clinic-intake`, request)
      .pipe(tap(() => this.mutations.next()));
  }
}
