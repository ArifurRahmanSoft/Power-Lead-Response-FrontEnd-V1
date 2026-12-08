import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  ActionResponse,
  AllLeadsPage,
  AllLeadsRequestParams,
  DataResponse,
  Lead,
  LeadActivity,
  LeadActivityAmendRequest,
  LeadActivityCreateRequest,
  LeadAssignmentHistory,
  LeadCreateRequest,
  LeadEngageRequest,
  LeadBooking,
  LeadBookingCreateRequest,
  LeadBookingEvent,
  LeadBookingRescheduleRequest,
  LeadBookingTransitionRequest,
  LeadFilters,
  LeadImportBatch,
  LeadImportRow,
  LeadServiceOption,
  LeadUpdateRequest,
  ManualReply,
  ManualReplyCreateRequest,
  PageData,
} from '../models/lead.models';

@Injectable({ providedIn: 'root' })
export class LeadsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/leads`;
  private readonly mutations = new Subject<void>();

  readonly mutations$ = this.mutations.asObservable();

  notifyExternalMutation(): void {
    this.mutations.next();
  }

  list(page: number, size: number, filters: LeadFilters): Observable<DataResponse<PageData<Lead>>> {
    let params = new HttpParams().set('page', page).set('size', size);
    for (const [key, value] of Object.entries(filters)) {
      const normalized = typeof value === 'string' ? value.trim() : value;
      if (normalized) params = params.set(key, normalized);
    }
    return this.http.get<DataResponse<PageData<Lead>>>(this.baseUrl, { params });
  }

  listAll(filters: AllLeadsRequestParams): Observable<DataResponse<AllLeadsPage>> {
    const page = Math.max(1, Number(filters.page) || 1);
    const size = Math.min(100, Math.max(1, Number(filters.size) || 20));
    let params = new HttpParams().set('page', page).set('size', size);
    for (const key of [
      'search',
      'service_id',
      'status',
      'operational_position',
      'assigned_user_id',
      'conversion',
      'scope',
    ] as const) {
      const value = filters[key];
      const normalized = typeof value === 'string' ? value.trim() : value;
      if (normalized !== undefined && normalized !== null && normalized !== '') {
        params = params.set(key, String(normalized));
      }
    }
    return this.http.get<DataResponse<AllLeadsPage>>(`${this.baseUrl}/all`, { params });
  }

  get(leadId: string): Observable<DataResponse<Lead>> {
    return this.http.get<DataResponse<Lead>>(`${this.baseUrl}/${leadId}`);
  }

  listActivities(
    leadId: string,
    page: number,
    size: number,
  ): Observable<DataResponse<PageData<LeadActivity>>> {
    return this.http.get<DataResponse<PageData<LeadActivity>>>(
      `${this.baseUrl}/${leadId}/activities`,
      { params: new HttpParams().set('page', page).set('size', size) },
    );
  }

  listAssignmentHistory(
    leadId: string,
    page: number,
    size: number,
  ): Observable<DataResponse<PageData<LeadAssignmentHistory>>> {
    return this.http.get<DataResponse<PageData<LeadAssignmentHistory>>>(
      `${this.baseUrl}/${leadId}/assignment-history`,
      { params: new HttpParams().set('page', page).set('size', size) },
    );
  }

  createActivity(
    leadId: string,
    request: LeadActivityCreateRequest,
  ): Observable<DataResponse<LeadActivity>> {
    return this.http.post<DataResponse<LeadActivity>>(
      `${this.baseUrl}/${leadId}/activities`,
      request,
    );
  }

  amendActivity(
    leadId: string,
    activityId: string,
    request: LeadActivityAmendRequest,
  ): Observable<DataResponse<LeadActivity>> {
    return this.http.post<DataResponse<LeadActivity>>(
      `${this.baseUrl}/${leadId}/activities/${activityId}/amendments`,
      request,
    );
  }

  recordReply(
    leadId: string,
    request: ManualReplyCreateRequest,
  ): Observable<DataResponse<ManualReply>> {
    return this.http.post<DataResponse<ManualReply>>(`${this.baseUrl}/${leadId}/replies`, request);
  }

  listBookings(
    leadId: string,
    page: number,
    size: number,
  ): Observable<DataResponse<PageData<LeadBooking>>> {
    return this.http.get<DataResponse<PageData<LeadBooking>>>(
      `${this.baseUrl}/${leadId}/bookings`,
      {
        params: new HttpParams().set('page', page).set('size', size),
      },
    );
  }

  listBookingHistory(
    leadId: string,
    bookingId: string,
    page: number,
    size: number,
  ): Observable<DataResponse<PageData<LeadBookingEvent>>> {
    return this.http.get<DataResponse<PageData<LeadBookingEvent>>>(
      `${this.baseUrl}/${leadId}/bookings/${bookingId}/history`,
      { params: new HttpParams().set('page', page).set('size', size) },
    );
  }

  createBooking(
    leadId: string,
    request: LeadBookingCreateRequest,
  ): Observable<DataResponse<LeadBooking>> {
    return this.http.post<DataResponse<LeadBooking>>(`${this.baseUrl}/${leadId}/bookings`, request);
  }

  cancelBooking(
    leadId: string,
    bookingId: string,
    request: LeadBookingTransitionRequest,
  ): Observable<DataResponse<LeadBooking>> {
    return this.http.post<DataResponse<LeadBooking>>(
      `${this.baseUrl}/${leadId}/bookings/${bookingId}/cancel`,
      request,
    );
  }

  rescheduleBooking(
    leadId: string,
    bookingId: string,
    request: LeadBookingRescheduleRequest,
  ): Observable<DataResponse<LeadBooking>> {
    return this.http.post<DataResponse<LeadBooking>>(
      `${this.baseUrl}/${leadId}/bookings/${bookingId}/reschedule`,
      request,
    );
  }

  create(request: LeadCreateRequest): Observable<DataResponse<Lead>> {
    return this.http
      .post<DataResponse<Lead>>(this.baseUrl, request)
      .pipe(tap(() => this.mutations.next()));
  }

  update(leadId: string, request: LeadUpdateRequest): Observable<DataResponse<Lead>> {
    return this.http
      .patch<DataResponse<Lead>>(`${this.baseUrl}/${leadId}`, request)
      .pipe(tap(() => this.mutations.next()));
  }

  engage(leadId: string, request: LeadEngageRequest): Observable<DataResponse<Lead>> {
    return this.http
      .post<DataResponse<Lead>>(`${this.baseUrl}/${leadId}/engage`, request)
      .pipe(tap(() => this.mutations.next()));
  }

  archive(leadId: string, rowVersion: number): Observable<ActionResponse> {
    return this.http
      .delete<ActionResponse>(`${this.baseUrl}/${leadId}`, {
        params: new HttpParams().set('row_version', rowVersion),
      })
      .pipe(tap(() => this.mutations.next()));
  }

  listServiceOptions(
    page = 1,
    size = 100,
    search = '',
  ): Observable<DataResponse<PageData<LeadServiceOption>>> {
    let params = new HttpParams().set('page', page).set('size', size);
    const normalizedSearch = search.trim();
    if (normalizedSearch) params = params.set('search', normalizedSearch);
    return this.http.get<DataResponse<PageData<LeadServiceOption>>>(
      `${this.baseUrl}/service-requested-options`,
      { params },
    );
  }

  downloadImportTemplate(): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}/import-template`, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  previewImport(
    file: File,
    mapping: Record<string, string>,
  ): Observable<DataResponse<LeadImportBatch>> {
    const body = new FormData();
    body.append('file', file, file.name);
    if (Object.keys(mapping).length) body.append('mapping', JSON.stringify(mapping));
    return this.http.post<DataResponse<LeadImportBatch>>(`${this.baseUrl}/imports/preview`, body);
  }

  commitImport(batchId: string): Observable<DataResponse<LeadImportBatch>> {
    return this.http
      .post<DataResponse<LeadImportBatch>>(`${this.baseUrl}/imports/${batchId}/commit`, null)
      .pipe(tap(() => this.mutations.next()));
  }

  getImport(batchId: string): Observable<DataResponse<LeadImportBatch>> {
    return this.http.get<DataResponse<LeadImportBatch>>(`${this.baseUrl}/imports/${batchId}`);
  }

  getImportErrors(
    batchId: string,
    page: number,
    size: number,
  ): Observable<DataResponse<PageData<LeadImportRow>>> {
    return this.http.get<DataResponse<PageData<LeadImportRow>>>(
      `${this.baseUrl}/imports/${batchId}/errors`,
      { params: new HttpParams().set('page', page).set('size', size) },
    );
  }

  getImportRows(
    batchId: string,
    page: number,
    size: number,
  ): Observable<DataResponse<PageData<LeadImportRow>>> {
    return this.http.get<DataResponse<PageData<LeadImportRow>>>(
      `${this.baseUrl}/imports/${batchId}/rows`,
      { params: new HttpParams().set('page', page).set('size', size) },
    );
  }

  downloadImportErrors(batchId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}/imports/${batchId}/errors.xlsx`, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  notifyImportCompleted(): void {
    this.mutations.next();
  }
}
