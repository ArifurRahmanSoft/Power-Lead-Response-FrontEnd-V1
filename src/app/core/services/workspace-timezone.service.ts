import { HttpClient, HttpParams } from '@angular/common/http';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { catchError, finalize, map, Observable, shareReplay, tap, throwError } from 'rxjs';

import { API_CONFIG } from '../config/api.config';
import {
  ApiDataResponse,
  ApiMutationResponse,
  PaginatedData,
  TimezoneOption,
  WorkspaceTimezoneSetting,
  WorkspaceTimezoneUpdateRequest,
} from '../models/settings.models';
import { AuthService } from './auth.service';

export type WorkspaceTimezoneStatus = 'idle' | 'loading' | 'configured' | 'unconfigured' | 'error';

@Injectable({ providedIn: 'root' })
export class WorkspaceTimezoneService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly settingState = signal<WorkspaceTimezoneSetting | null>(null);
  private readonly statusState = signal<WorkspaceTimezoneStatus>('idle');
  private readonly errorState = signal('');
  private readonly revisionState = signal(0);
  private workspaceId: string | null = null;
  private request: Observable<WorkspaceTimezoneSetting> | null = null;

  readonly setting = this.settingState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly revision = this.revisionState.asReadonly();
  readonly timezone = () => this.settingState()?.timezone ?? null;
  readonly configured = () => this.settingState()?.configured === true && Boolean(this.timezone());

  constructor() {
    effect(() => {
      const nextWorkspaceId = this.activeWorkspaceId();
      const authenticated = this.isAuthenticated();
      if (nextWorkspaceId === this.workspaceId && authenticated) return;
      this.workspaceId = authenticated ? nextWorkspaceId : null;
      this.request = null;
      this.settingState.set(null);
      this.errorState.set('');
      this.statusState.set(this.workspaceId ? 'idle' : 'unconfigured');
      this.revisionState.update((value) => value + 1);
      if (this.workspaceId) untracked(() => this.load().subscribe({ error: () => undefined }));
    });
  }

  load(force = false): Observable<WorkspaceTimezoneSetting> {
    const requestedWorkspaceId = this.activeWorkspaceId();
    if (!requestedWorkspaceId) {
      return throwError(() => new Error('No active workspace is selected.'));
    }
    if (requestedWorkspaceId !== this.workspaceId) {
      this.workspaceId = requestedWorkspaceId;
      this.request = null;
      this.settingState.set(null);
      this.errorState.set('');
      this.statusState.set('idle');
      this.revisionState.update((value) => value + 1);
    }
    if (!force && this.settingState() && this.workspaceId === requestedWorkspaceId) {
      return new Observable((subscriber) => {
        subscriber.next(this.settingState()!);
        subscriber.complete();
      });
    }
    if (!force && this.request) return this.request;
    this.statusState.set('loading');
    this.errorState.set('');
    const url = `${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`;
    const currentRequest = this.http.get<ApiDataResponse<WorkspaceTimezoneSetting>>(url).pipe(
      map((response) => response.data),
      tap((setting) => {
        if (this.workspaceId !== requestedWorkspaceId) return;
        const changed = this.settingState()?.timezone !== setting.timezone;
        this.settingState.set(setting);
        this.statusState.set(
          setting.configured && setting.timezone ? 'configured' : 'unconfigured',
        );
        if (changed) this.revisionState.update((value) => value + 1);
      }),
      catchError((error: unknown) => {
        if (this.workspaceId === requestedWorkspaceId) {
          this.statusState.set('error');
          this.errorState.set('The clinic timezone could not be loaded.');
        }
        return throwError(() => error);
      }),
      finalize(() => {
        if (this.request === currentRequest) this.request = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.request = currentRequest;
    return currentRequest;
  }

  refresh(): Observable<WorkspaceTimezoneSetting> {
    this.request = null;
    return this.load(true);
  }

  update(
    request: WorkspaceTimezoneUpdateRequest,
  ): Observable<ApiMutationResponse<WorkspaceTimezoneSetting>> {
    const requestedWorkspaceId = this.activeWorkspaceId();
    return this.http
      .put<ApiMutationResponse<WorkspaceTimezoneSetting>>(
        `${API_CONFIG.baseUrl}/settings/workspace/clinic-timezone`,
        request,
      )
      .pipe(
        tap((response) => {
          if (requestedWorkspaceId !== this.workspaceId) return;
          const changed = this.settingState()?.timezone !== response.data.timezone;
          this.settingState.set(response.data);
          this.statusState.set(
            response.data.configured && response.data.timezone ? 'configured' : 'unconfigured',
          );
          this.errorState.set('');
          if (changed) this.revisionState.update((value) => value + 1);
        }),
      );
  }

  searchOptions(
    search: string,
    page = 1,
    size = 50,
  ): Observable<ApiDataResponse<PaginatedData<TimezoneOption>>> {
    const params = new HttpParams().set('search', search).set('page', page).set('size', size);
    return this.http.get<ApiDataResponse<PaginatedData<TimezoneOption>>>(
      `${API_CONFIG.baseUrl}/settings/workspace/timezone-options`,
      { params },
    );
  }

  private activeWorkspaceId(): string | null {
    const selectedWorkspace = (this.auth as unknown as { selectedWorkspace?: unknown })
      .selectedWorkspace;
    if (typeof selectedWorkspace !== 'function') return null;
    const workspace = (selectedWorkspace as () => { id?: string } | null)();
    return workspace?.id || null;
  }

  private isAuthenticated(): boolean {
    const authenticated = (this.auth as unknown as { authenticated?: unknown }).authenticated;
    if (typeof authenticated === 'function') return Boolean((authenticated as () => unknown)());
    const method = (this.auth as unknown as { isAuthenticated?: unknown }).isAuthenticated;
    if (typeof method === 'function') return Boolean((method as () => unknown)());
    return Boolean(this.activeWorkspaceId());
  }
}
