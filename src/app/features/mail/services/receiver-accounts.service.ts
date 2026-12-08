import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  ApiDataResponse,
  GmailConnectReadiness,
  GmailConnectRequest,
  GmailOAuthOperation,
  GmailOAuthStart,
  GmailReceiverAccount,
  GmailReceiverAccountPage,
  GmailSyncResult,
} from '../models/receiver-account.models';

@Injectable({ providedIn: 'root' })
export class ReceiverAccountsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/mail/receiver-accounts`;

  readiness(): Observable<ApiDataResponse<GmailConnectReadiness>> {
    return this.http.get<ApiDataResponse<GmailConnectReadiness>>(
      `${this.baseUrl}/connect/readiness`,
    );
  }

  initiate(request: GmailConnectRequest): Observable<ApiDataResponse<GmailOAuthStart>> {
    return this.http.post<ApiDataResponse<GmailOAuthStart>>(
      `${this.baseUrl}/connect/initiate`,
      request,
    );
  }

  reconnect(
    accountId: string,
    request: GmailConnectRequest,
  ): Observable<ApiDataResponse<GmailOAuthStart>> {
    return this.http.post<ApiDataResponse<GmailOAuthStart>>(
      `${this.baseUrl}/${accountId}/reconnect/initiate`,
      request,
    );
  }

  operation(operationId: string): Observable<ApiDataResponse<GmailOAuthOperation>> {
    return this.http.get<ApiDataResponse<GmailOAuthOperation>>(
      `${this.baseUrl}/connect/operations/${operationId}`,
    );
  }

  list(
    page = 1,
    size = 20,
    includeDisconnected = true,
  ): Observable<ApiDataResponse<GmailReceiverAccountPage>> {
    const params = new HttpParams()
      .set('page', page)
      .set('size', size)
      .set('include_disconnected', includeDisconnected);
    return this.http.get<ApiDataResponse<GmailReceiverAccountPage>>(this.baseUrl, { params });
  }

  get(accountId: string): Observable<ApiDataResponse<GmailReceiverAccount>> {
    return this.http.get<ApiDataResponse<GmailReceiverAccount>>(`${this.baseUrl}/${accountId}`);
  }

  disconnect(
    accountId: string,
    rowVersion: number,
  ): Observable<ApiDataResponse<GmailReceiverAccount>> {
    return this.http.post<ApiDataResponse<GmailReceiverAccount>>(
      `${this.baseUrl}/${accountId}/disconnect`,
      { row_version: rowVersion },
    );
  }

  sync(accountId: string): Observable<ApiDataResponse<GmailSyncResult>> {
    return this.http.post<ApiDataResponse<GmailSyncResult>>(
      `${this.baseUrl}/${accountId}/sync`,
      {},
    );
  }
}
