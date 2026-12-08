import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { ReceiveMailService } from './receive-mail.service';

describe('ReceiveMailService', () => {
  let service: ReceiveMailService;
  let http: HttpTestingController;
  const baseUrl = `${API_CONFIG.baseUrl}/messages/receive-mail`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ReceiveMailService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses CRM account/thread identifiers and exact pagination/search parameters', () => {
    service.threads('account-uuid', 2, 20, 'billing').subscribe();
    const list = http.expectOne(
      `${baseUrl}/accounts/account-uuid/threads?page=2&size=20&search=billing`,
    );
    expect(list.request.method).toBe('GET');
    list.flush({ success: true, data: { items: [], page: 2, size: 20, total: 0, pages: 0 } });

    service.thread('account-uuid', 'thread-uuid').subscribe();
    const detail = http.expectOne(`${baseUrl}/accounts/account-uuid/threads/thread-uuid`);
    expect(detail.request.method).toBe('GET');
    detail.flush({ success: true, data: {} });
  });

  it('sends one plain-text reply with the supplied idempotency key', () => {
    service.reply('account-uuid', 'thread-uuid', 'Thank you.', 'gmail-reply-key-1').subscribe();
    const request = http.expectOne(`${baseUrl}/accounts/account-uuid/threads/thread-uuid/reply`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ body_text: 'Thank you.' });
    expect(request.request.headers.get('Idempotency-Key')).toBe('gmail-reply-key-1');
    request.flush({ success: true, data: {} });
  });

  it('recovers with the original key and polls only the operation endpoint', () => {
    service.recover('original-key').subscribe();
    const recover = http.expectOne(`${baseUrl}/reply-operations/recover`);
    expect(recover.request.method).toBe('GET');
    expect(recover.request.headers.get('Idempotency-Key')).toBe('original-key');
    recover.flush({ success: true, data: { found: false, in_progress: false, operation: null } });

    service.replyOperation('operation-uuid').subscribe();
    const operation = http.expectOne(`${baseUrl}/reply-operations/operation-uuid`);
    expect(operation.request.method).toBe('GET');
    operation.flush({ success: true, data: {} });
  });
});
