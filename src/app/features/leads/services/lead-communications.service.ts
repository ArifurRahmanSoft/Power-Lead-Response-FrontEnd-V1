import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  CommunicationFilterOptions,
  CommunicationHistoryPage,
  CommunicationListFilters,
  CommunicationPage,
  CommunicationResponse,
  LeadCommunicationSummary,
} from '../models/lead-communication.models';

@Injectable({ providedIn: 'root' })
export class LeadCommunicationsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/leads/communications`;

  filterOptions(): Observable<CommunicationResponse<CommunicationFilterOptions>> {
    return this.http.get<CommunicationResponse<CommunicationFilterOptions>>(
      `${this.baseUrl}/filter-options`,
    );
  }

  list(
    filters: CommunicationListFilters,
  ): Observable<CommunicationResponse<CommunicationPage<LeadCommunicationSummary>>> {
    let params = new HttpParams().set('page', filters.page).set('size', filters.size);
    if (filters.search) params = params.set('search', filters.search);
    if (filters.assigned_user_id) {
      params = params.set('assigned_user_id', filters.assigned_user_id);
    }
    if (filters.method) params = params.set('method', filters.method);
    if (filters.outcome) params = params.set('outcome', filters.outcome);
    if (filters.date_from) params = params.set('date_from', filters.date_from);
    if (filters.date_to) params = params.set('date_to', filters.date_to);
    return this.http.get<CommunicationResponse<CommunicationPage<LeadCommunicationSummary>>>(
      this.baseUrl,
      { params },
    );
  }

  history(
    leadId: string,
    page: number,
    size: number,
  ): Observable<CommunicationResponse<CommunicationHistoryPage>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<CommunicationResponse<CommunicationHistoryPage>>(
      `${API_CONFIG.baseUrl}/leads/${encodeURIComponent(leadId)}/communications`,
      { params },
    );
  }
}
