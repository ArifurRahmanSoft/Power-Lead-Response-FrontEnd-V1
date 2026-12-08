import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  EligibleFollowUpLeadResponse,
  FollowUpAssigneeListResponse,
  FollowUpCreateRequest,
  FollowUpCreateResponse,
  FollowUpDetailResponse,
  FollowUpDropdownOptionsResponse,
  FollowUpLeadVersionResponse,
  FollowUpListFilters,
  FollowUpListResponse,
  FollowUpOutcomeRequest,
  FollowUpOutcomeResponse,
} from '../models/follow-up.models';

@Injectable({ providedIn: 'root' })
export class FollowUpsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/follow-ups`;

  list(filters: FollowUpListFilters): Observable<FollowUpListResponse> {
    let params = new HttpParams()
      .set('view', filters.view)
      .set('page', filters.page)
      .set('size', filters.size);
    if (filters.assignee_id) params = params.set('assignee_id', filters.assignee_id);
    if (filters.contact_method) params = params.set('contact_method', filters.contact_method);
    if (filters.priority) params = params.set('priority', filters.priority);
    if (filters.search) params = params.set('search', filters.search);
    return this.http.get<FollowUpListResponse>(this.baseUrl, { params });
  }

  eligibleLeads(search = '', page = 1, size = 20): Observable<EligibleFollowUpLeadResponse> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<EligibleFollowUpLeadResponse>(`${this.baseUrl}/eligible-leads`, {
      params,
    });
  }

  eligibleAssignees(): Observable<FollowUpAssigneeListResponse> {
    return this.http.get<FollowUpAssigneeListResponse>(`${this.baseUrl}/eligible-assignees`);
  }

  detail(taskId: string): Observable<FollowUpDetailResponse> {
    return this.http.get<FollowUpDetailResponse>(`${this.baseUrl}/${taskId}`);
  }

  dropdownOptions(): Observable<FollowUpDropdownOptionsResponse> {
    return this.http.get<FollowUpDropdownOptionsResponse>(
      `${API_CONFIG.baseUrl}/leads/dropdown-options`,
    );
  }

  leadVersion(leadId: string): Observable<FollowUpLeadVersionResponse> {
    return this.http.get<FollowUpLeadVersionResponse>(`${API_CONFIG.baseUrl}/leads/${leadId}`);
  }

  create(
    request: FollowUpCreateRequest,
    idempotencyKey: string,
  ): Observable<FollowUpCreateResponse> {
    return this.http.post<FollowUpCreateResponse>(this.baseUrl, request, {
      headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
    });
  }

  recordOutcome(
    taskId: string,
    request: FollowUpOutcomeRequest,
    idempotencyKey: string,
  ): Observable<FollowUpOutcomeResponse> {
    return this.http.post<FollowUpOutcomeResponse>(`${this.baseUrl}/${taskId}/outcome`, request, {
      headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
    });
  }
}
