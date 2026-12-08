import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { LeadCommunicationsService } from './lead-communications.service';

describe('LeadCommunicationsService', () => {
  let service: LeadCommunicationsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LeadCommunicationsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the finalized list path and date-only query family', () => {
    service
      .list({
        search: 'Jane',
        assigned_user_id: 'user-2',
        method: 'phone',
        outcome: 'not_reached',
        date_from: '2026-11-01',
        date_to: '2026-11-30',
        page: 2,
        size: 20,
      })
      .subscribe();

    const request = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/leads/communications`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual([
      'assigned_user_id',
      'date_from',
      'date_to',
      'method',
      'outcome',
      'page',
      'search',
      'size',
    ]);
    expect(request.request.params.get('method')).toBe('phone');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.has('occurred_from')).toBe(false);
    expect(request.request.params.has('occurred_to')).toBe(false);
    request.flush({ success: true, data: { items: [], page: 2, size: 20, total: 0 } });
  });

  it('uses exact filter-options and lifetime history paths with server pagination only', () => {
    service.filterOptions().subscribe();
    const options = http.expectOne(`${API_CONFIG.baseUrl}/leads/communications/filter-options`);
    expect(options.request.method).toBe('GET');
    options.flush({ success: true, data: { methods: [], outcomes: [] } });

    service.history('lead-1', 3, 20).subscribe();
    const history = http.expectOne(
      (candidate) => candidate.url === `${API_CONFIG.baseUrl}/leads/lead-1/communications`,
    );
    expect(history.request.method).toBe('GET');
    expect(history.request.params.keys().sort()).toEqual(['page', 'size']);
    expect(history.request.params.get('page')).toBe('3');
    history.flush({
      success: true,
      data: { lead_id: 'lead-1', items: [], page: 3, size: 20, total: 41 },
    });
  });
});
