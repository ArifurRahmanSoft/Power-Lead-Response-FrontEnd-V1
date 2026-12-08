import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  ApiEnvelope,
  DashboardData,
  ReportData,
  ReportingRequestParams,
  ReportSelectorsData,
  ReportType,
} from '../models/reporting.models';

@Injectable({ providedIn: 'root' })
export class ReportingService {
  private readonly http = inject(HttpClient);

  dashboard(params: ReportingRequestParams): Observable<ApiEnvelope<DashboardData>> {
    return this.http.get<ApiEnvelope<DashboardData>>(`${API_CONFIG.baseUrl}/dashboard`, {
      params: this.params(params, false),
    });
  }

  selectors(): Observable<ApiEnvelope<ReportSelectorsData>> {
    return this.http.get<ApiEnvelope<ReportSelectorsData>>(
      `${API_CONFIG.baseUrl}/reports/selectors`,
    );
  }

  report(report: ReportType, params: ReportingRequestParams): Observable<ApiEnvelope<ReportData>> {
    return this.http.get<ApiEnvelope<ReportData>>(`${API_CONFIG.baseUrl}/reports/${report}`, {
      params: this.params(params, true),
    });
  }

  export(report: ReportType, params: ReportingRequestParams): Observable<HttpResponse<Blob>> {
    return this.http.get(`${API_CONFIG.baseUrl}/reports/${report}/export`, {
      params: this.params(params, false),
      observe: 'response',
      responseType: 'blob',
    });
  }

  private params(values: ReportingRequestParams, includePagination: boolean): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(values)) {
      if (!includePagination && (key === 'page' || key === 'size')) continue;
      if (value === undefined || value === null || value === '') continue;
      params = params.set(key, String(value));
    }
    return params;
  }
}
