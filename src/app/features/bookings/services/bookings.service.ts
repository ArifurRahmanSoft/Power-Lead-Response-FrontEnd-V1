import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  BookingAction,
  BookingAttendAndConvertRequest,
  BookingAttendAndConvertResponse,
  BookingAssigneeResponse,
  BookingConfirmRequest,
  BookingCreateRequest,
  BookingDropdownResponse,
  BookingFilters,
  BookingHistoryResponse,
  BookingListResponse,
  BookingMutationRequest,
  BookingResponse,
  EligibleBookingLeadResponse,
} from '../models/booking.models';

@Injectable({ providedIn: 'root' })
export class BookingsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/bookings`;

  list(filters: BookingFilters): Observable<BookingListResponse> {
    let params = new HttpParams()
      .set('view', filters.view)
      .set('page', filters.page)
      .set('size', filters.size);
    if (filters.search) params = params.set('search', filters.search);
    if (filters.service_id) params = params.set('service_id', filters.service_id);
    if (filters.responsible_user_id) {
      params = params.set('responsible_user_id', filters.responsible_user_id);
    }
    if (filters.status) params = params.set('status', filters.status);
    if (filters.date_from) params = params.set('date_from', filters.date_from);
    if (filters.date_to) params = params.set('date_to', filters.date_to);
    return this.http.get<BookingListResponse>(this.baseUrl, { params });
  }

  detail(bookingId: string): Observable<BookingResponse> {
    return this.http.get<BookingResponse>(`${this.baseUrl}/${bookingId}`);
  }

  history(bookingId: string, page = 1, size = 20): Observable<BookingHistoryResponse> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<BookingHistoryResponse>(`${this.baseUrl}/${bookingId}/history`, { params });
  }

  eligibleLeads(search = '', page = 1, size = 20): Observable<EligibleBookingLeadResponse> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<EligibleBookingLeadResponse>(`${this.baseUrl}/eligible-leads`, { params });
  }

  eligibleAssignees(): Observable<BookingAssigneeResponse> {
    return this.http.get<BookingAssigneeResponse>(`${this.baseUrl}/eligible-assignees`);
  }

  services(): Observable<BookingDropdownResponse> {
    return this.http.get<BookingDropdownResponse>(`${API_CONFIG.baseUrl}/leads/dropdown-options`);
  }

  create(request: BookingCreateRequest, key: string): Observable<BookingResponse> {
    return this.http.post<BookingResponse>(this.baseUrl, request, { headers: this.headers(key) });
  }

  mutate(
    bookingId: string,
    action: BookingAction,
    request: Exclude<BookingMutationRequest, BookingCreateRequest>,
    key: string,
  ): Observable<BookingResponse> {
    return this.http.post<BookingResponse>(`${this.baseUrl}/${bookingId}/${action}`, request, {
      headers: this.headers(key),
    });
  }

  confirm(bookingId: string, request: BookingConfirmRequest, key: string): Observable<BookingResponse> {
    return this.mutate(bookingId, 'confirm', request, key);
  }

  attendAndConvert(
    bookingId: string,
    request: BookingAttendAndConvertRequest,
    key: string,
  ): Observable<BookingAttendAndConvertResponse> {
    return this.http.post<BookingAttendAndConvertResponse>(
      `${this.baseUrl}/${bookingId}/attend-and-convert`,
      request,
      { headers: this.headers(key) },
    );
  }

  private headers(key: string): HttpHeaders {
    return new HttpHeaders({ 'Idempotency-Key': key });
  }
}
