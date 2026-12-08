import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { ServicesService } from './services.service';

describe('ServicesService', () => {
  let service: ServicesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ServicesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends pagination, trimmed search and status while preserving the list envelope', () => {
    let received: unknown;
    service.list(2, 25, '  web  ', 'inactive').subscribe((response) => (received = response));

    const request = http.expectOne(
      `${API_CONFIG.baseUrl}/services?page=2&size=25&search=web&status=inactive`,
    );
    expect(request.request.method).toBe('GET');
    const response = {
      success: true,
      data: { items: [], page: 2, size: 25, total: 0 },
    };
    request.flush(response);
    expect(received).toEqual(response);
  });

  it('omits search and status for the unfiltered list', () => {
    service.list(1, 20, '   ').subscribe();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/services?page=1&size=20`);
    expect(request.request.params.has('search')).toBe(false);
    expect(request.request.params.has('status')).toBe(false);
    request.flush({ success: true, data: { items: [], page: 1, size: 20, total: 0 } });
  });

  it('uses the detail envelope and exact create and update payloads', () => {
    service.get(17).subscribe();
    const detail = http.expectOne(`${API_CONFIG.baseUrl}/services/17`);
    expect(detail.request.method).toBe('GET');
    detail.flush({ success: true, message: 'Service retrieved', data: record() });

    const createPayload = {
      service_name: 'Website Design',
      service_short_name: 'WEB',
      status: 'active' as const,
    };
    service.create(createPayload).subscribe();
    const create = http.expectOne(`${API_CONFIG.baseUrl}/services`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(createPayload);
    create.flush({ success: true, message: 'Service created', data: record() });

    const updatePayload = { row_version: 3, status: 'inactive' as const };
    service.update(17, updatePayload).subscribe();
    const update = http.expectOne(`${API_CONFIG.baseUrl}/services/17`);
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual(updatePayload);
    expect(update.request.body).not.toHaveProperty('oid');
    expect(update.request.body).not.toHaveProperty('created_at');
    update.flush({ success: true, message: 'Service updated', data: record() });
  });

  it('sends row_version as the delete query parameter', () => {
    service.delete(17, 4).subscribe();

    const request = http.expectOne(`${API_CONFIG.baseUrl}/services/17?row_version=4`);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();
    request.flush({ success: true, message: 'Service deleted' });
  });
});

function record() {
  return {
    oid: 17,
    service_name: 'Website Design',
    service_short_name: 'WEB',
    status: 'active' as const,
    created_by: 'user-1',
    created_at: '2026-11-09T10:00:00Z',
    updated_by: 'user-1',
    updated_at: '2026-11-09T10:00:00Z',
    row_version: 3,
  };
}
