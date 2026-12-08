import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  ServiceCreateRequest,
  ServiceDataResponse,
  ServiceDeleteResponse,
  ServiceMutationResponse,
  ServicePage,
  ServiceStatus,
  ServiceUpdateRequest,
} from '../models/service.models';

@Injectable({ providedIn: 'root' })
export class ServicesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/services`;

  list(
    page = 1,
    size = 20,
    search = '',
    status?: ServiceStatus,
  ): Observable<ServiceDataResponse<ServicePage>> {
    let params = new HttpParams().set('page', page).set('size', size);
    const normalizedSearch = search.trim();
    if (normalizedSearch) params = params.set('search', normalizedSearch);
    if (status) params = params.set('status', status);
    return this.http.get<ServiceDataResponse<ServicePage>>(this.baseUrl, { params });
  }

  get(oid: number): Observable<ServiceMutationResponse> {
    return this.http.get<ServiceMutationResponse>(`${this.baseUrl}/${oid}`);
  }

  create(request: ServiceCreateRequest): Observable<ServiceMutationResponse> {
    return this.http.post<ServiceMutationResponse>(this.baseUrl, request);
  }

  update(oid: number, request: ServiceUpdateRequest): Observable<ServiceMutationResponse> {
    return this.http.patch<ServiceMutationResponse>(`${this.baseUrl}/${oid}`, request);
  }

  delete(oid: number, rowVersion: number): Observable<ServiceDeleteResponse> {
    return this.http.delete<ServiceDeleteResponse>(`${this.baseUrl}/${oid}`, {
      params: new HttpParams().set('row_version', rowVersion),
    });
  }
}
