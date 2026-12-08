import { provideHttpClient } from '@angular/common/http';
import { HttpHeaders } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { ReportingService } from './reporting.service';

describe('ReportingService', () => {
  let service: ReportingService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ReportingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the exact Dashboard envelope and GET-only date/scope parameters', () => {
    let result: unknown;
    service
      .dashboard({ date_from: '2026-11-03', date_to: '2026-12-02', scope: 'own' })
      .subscribe((response) => (result = response.data));

    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/dashboard`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('date_from')).toBe('2026-11-03');
    expect(request.request.params.get('date_to')).toBe('2026-12-02');
    expect(request.request.params.get('scope')).toBe('own');
    request.flush({ success: true, data: { context: { timezone: 'Asia/Dhaka' } } });
    expect(result).toEqual({ context: { timezone: 'Asia/Dhaka' } });
  });

  it('preserves the exact all-time headline_metrics response values', () => {
    let result: unknown;
    service.dashboard({}).subscribe((response) => (result = response.data.headline_metrics));
    const headlineMetrics = {
      period: 'all_time',
      total_leads: {
        code: 'total_leads',
        value: 3,
        unit: 'leads',
        availability: 'available',
        unavailable_reason: null,
        drill_down: null,
      },
      total_patients: {
        code: 'total_patients',
        value: 3,
        unit: 'patients',
        availability: 'available',
        unavailable_reason: null,
        drill_down: null,
      },
      converted_leads: {
        code: 'converted_leads',
        value: 2,
        unit: 'leads',
        availability: 'available',
        unavailable_reason: null,
      },
      lead_to_patient_percentage: {
        code: 'lead_to_patient_percentage',
        value: 66.67,
        unit: 'percent',
        availability: 'available',
        unavailable_reason: null,
      },
    } as const;

    http
      .expectOne(`${API_CONFIG.baseUrl}/dashboard`)
      .flush({ success: true, data: { headline_metrics: headlineMetrics } });

    expect(result).toEqual(headlineMetrics);
  });

  it('sends only supplied report filters with verified pagination and sort', () => {
    service
      .report('follow-up-performance', {
        date_from: '2026-12-01',
        date_to: '2026-12-02',
        scope: 'team',
        assignee_id: 'staff-1',
        status: 'completed',
        outcome: 'connected',
        page: 2,
        size: 20,
        sort: 'completed_at',
        direction: 'asc',
      })
      .subscribe();

    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/follow-up-performance`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(
      [
        'assignee_id',
        'date_from',
        'date_to',
        'direction',
        'outcome',
        'page',
        'scope',
        'size',
        'sort',
        'status',
      ].sort(),
    );
    request.flush({ success: true, data: {} });
  });

  it('exports the filtered backend report without presentation pagination', () => {
    let filename = '';
    service
      .export('source-performance', {
        date_from: '2026-11-03',
        date_to: '2026-12-02',
        scope: 'team',
        service_id: 4,
        page: 3,
        size: 20,
        sort: 'leads',
        direction: 'desc',
      })
      .subscribe((response) => (filename = response.headers.get('content-disposition') || ''));

    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/reports/source-performance/export`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.has('page')).toBe(false);
    expect(request.request.params.has('size')).toBe(false);
    expect(request.request.params.get('service_id')).toBe('4');
    request.flush(new Blob(['xlsx']), {
      headers: new HttpHeaders({ 'Content-Disposition': 'attachment; filename="source.xlsx"' }),
    });
    expect(filename).toContain('source.xlsx');
  });
});
