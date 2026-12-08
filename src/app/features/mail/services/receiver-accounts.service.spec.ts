import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { ReceiverAccountsService } from './receiver-accounts.service';

describe('ReceiverAccountsService', () => {
  let service: ReceiverAccountsService;
  let http: HttpTestingController;
  const baseUrl = `${API_CONFIG.baseUrl}/mail/receiver-accounts`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ReceiverAccountsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('checks readiness and starts OAuth with only backend-supported fields', () => {
    service.readiness().subscribe();
    const readiness = http.expectOne(`${baseUrl}/connect/readiness`);
    expect(readiness.request.method).toBe('GET');
    readiness.flush({ success: true, data: { oauth_ready: true } });

    service.initiate({ display_label: 'Support', login_hint: 'support@example.com' }).subscribe();
    const initiate = http.expectOne(`${baseUrl}/connect/initiate`);
    expect(initiate.request.method).toBe('POST');
    expect(initiate.request.body).toEqual({
      display_label: 'Support',
      login_hint: 'support@example.com',
    });
    initiate.flush({ success: true, data: {} });
  });

  it('uses operation polling and sends row version when disconnecting', () => {
    service.operation('operation-id').subscribe();
    const operation = http.expectOne(`${baseUrl}/connect/operations/operation-id`);
    expect(operation.request.method).toBe('GET');
    operation.flush({ success: true, data: {} });

    service.disconnect('account-id', 4).subscribe();
    const disconnect = http.expectOne(`${baseUrl}/account-id/disconnect`);
    expect(disconnect.request.method).toBe('POST');
    expect(disconnect.request.body).toEqual({ row_version: 4 });
    disconnect.flush({ success: true, data: {} });
  });
});
