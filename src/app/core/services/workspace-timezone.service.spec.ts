import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../config/api.config';
import { AuthService } from './auth.service';
import { WorkspaceTimezoneService } from './workspace-timezone.service';

describe('WorkspaceTimezoneService', () => {
  let service: WorkspaceTimezoneService;
  let http: HttpTestingController;
  const workspace = signal<{ id: string } | null>({ id: 'workspace-a' });

  beforeEach(() => {
    workspace.set({ id: 'workspace-a' });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            selectedWorkspace: workspace,
            authenticated: signal(false),
          },
        },
      ],
    });
    service = TestBed.inject(WorkspaceTimezoneService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads once per workspace, distinguishes unconfigured state and isolates a workspace switch', () => {
    service.load().subscribe();
    http.expectOne(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`).flush({
      success: true,
      data: { timezone: null, configured: false, row_version: 1 },
    });
    expect(service.status()).toBe('unconfigured');
    expect(service.timezone()).toBeNull();

    service.load().subscribe();
    http.expectNone(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`);

    workspace.set({ id: 'workspace-b' });
    service.load().subscribe();
    expect(service.setting()).toBeNull();
    http.expectOne(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`).flush({
      success: true,
      data: { timezone: 'Asia/Dhaka', configured: true, row_version: 4 },
    });
    expect(service.timezone()).toBe('Asia/Dhaka');
    expect(service.status()).toBe('configured');
  });

  it('uses row-version update and server-side option pagination contracts', () => {
    service.load().subscribe();
    http.expectOne(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`).flush({
      success: true,
      data: { timezone: 'UTC', configured: true, row_version: 2 },
    });

    service.update({ timezone: 'Asia/Dhaka', row_version: 2 }).subscribe();
    const update = http.expectOne(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({ timezone: 'Asia/Dhaka', row_version: 2 });
    update.flush({
      success: true,
      message: 'Saved',
      data: { timezone: 'Asia/Dhaka', configured: true, row_version: 3 },
    });
    expect(service.setting()?.row_version).toBe(3);

    service.searchOptions('Dhaka', 2, 50).subscribe();
    const options = http.expectOne(
      `${API_CONFIG.baseUrl}/settings/workspace/timezone-options?search=Dhaka&page=2&size=50`,
    );
    expect(options.request.method).toBe('GET');
    options.flush({
      success: true,
      data: { items: [{ value: 'Asia/Dhaka', label: 'Asia/Dhaka' }], page: 2, size: 50, total: 51 },
    });
  });

  it('does not replace the active workspace state with a stale response', () => {
    service.load().subscribe({ error: () => undefined });
    const stale = http.expectOne(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`);
    workspace.set({ id: 'workspace-b' });
    service.load(true).subscribe();
    const current = http.expectOne(`${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`);
    current.flush({
      success: true,
      data: { timezone: 'Asia/Dhaka', configured: true, row_version: 2 },
    });
    stale.flush({
      success: true,
      data: { timezone: 'America/New_York', configured: true, row_version: 9 },
    });
    expect(service.timezone()).toBe('Asia/Dhaka');
  });
});
