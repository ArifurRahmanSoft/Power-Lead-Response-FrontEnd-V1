import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  GmailReplyOperation,
  GmailReplyRecovery,
  ReceivedMailReadResult,
  ReceivedMailThreadDetail,
  ReceivedMailThreadPage,
} from '../models/receive-mail.models';
import { ApiDataResponse } from '../models/receiver-account.models';

@Injectable({ providedIn: 'root' })
export class ReceiveMailService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/messages/receive-mail`;

  threads(
    accountId: string,
    page = 1,
    size = 20,
    search = '',
  ): Observable<ApiDataResponse<ReceivedMailThreadPage>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<ApiDataResponse<ReceivedMailThreadPage>>(
      `${this.baseUrl}/accounts/${accountId}/threads`,
      { params },
    );
  }

  thread(accountId: string, threadId: string): Observable<ApiDataResponse<ReceivedMailThreadDetail>> {
    return this.http.get<ApiDataResponse<ReceivedMailThreadDetail>>(
      `${this.baseUrl}/accounts/${accountId}/threads/${threadId}`,
    );
  }

  markRead(accountId: string, threadId: string): Observable<ApiDataResponse<ReceivedMailReadResult>> {
    return this.http.post<ApiDataResponse<ReceivedMailReadResult>>(
      `${this.baseUrl}/accounts/${accountId}/threads/${threadId}/read`,
      {},
    );
  }

  attachment(
    accountId: string,
    messageId: string,
    attachmentId: string,
  ): Observable<HttpResponse<Blob>> {
    return this.http.get(
      `${this.baseUrl}/accounts/${accountId}/messages/${messageId}/attachments/${attachmentId}`,
      { observe: 'response', responseType: 'blob' },
    );
  }

  reply(
    accountId: string,
    threadId: string,
    bodyText: string,
    idempotencyKey: string,
  ): Observable<ApiDataResponse<GmailReplyOperation>> {
    return this.http.post<ApiDataResponse<GmailReplyOperation>>(
      `${this.baseUrl}/accounts/${accountId}/threads/${threadId}/reply`,
      { body_text: bodyText },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  recover(idempotencyKey: string): Observable<ApiDataResponse<GmailReplyRecovery>> {
    return this.http.get<ApiDataResponse<GmailReplyRecovery>>(
      `${this.baseUrl}/reply-operations/recover`,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  replyOperation(operationId: string): Observable<ApiDataResponse<GmailReplyOperation>> {
    return this.http.get<ApiDataResponse<GmailReplyOperation>>(
      `${this.baseUrl}/reply-operations/${operationId}`,
    );
  }
}
