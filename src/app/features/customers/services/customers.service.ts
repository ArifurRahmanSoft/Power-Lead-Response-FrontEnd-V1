import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import { DataResponse } from '../../leads/models/lead.models';
import {
  CustomerCreateRequest,
  CustomerDetail,
  CustomerPage,
  CustomerResponse,
  CustomerUpdateRequest,
  BookingPatientConversionRequest,
  LeadConversionRequest,
  LeadConversionResponse,
  PatientDetail,
  PatientPage,
} from '../models/customer.models';

@Injectable({ providedIn: 'root' })
export class CustomersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_CONFIG.baseUrl}/customers`;
  private readonly patientsUrl = `${API_CONFIG.baseUrl}/patients`;
  private readonly mutations = new Subject<void>();

  readonly mutations$ = this.mutations.asObservable();

  notifyExternalMutation(): void {
    this.mutations.next();
  }

  list(page = 1, size = 20, search = ''): Observable<DataResponse<CustomerPage>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<DataResponse<CustomerPage>>(this.baseUrl, { params });
  }

  listPatients(page = 1, size = 20, search = ''): Observable<DataResponse<PatientPage>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<DataResponse<PatientPage>>(this.patientsUrl, { params });
  }

  getPatient(patientId: string): Observable<DataResponse<PatientDetail>> {
    return this.http.get<DataResponse<PatientDetail>>(`${this.patientsUrl}/${patientId}`);
  }

  patientCandidates(
    bookingId: string,
    page = 1,
    size = 20,
    search = '',
  ): Observable<DataResponse<PatientPage>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<DataResponse<PatientPage>>(
      `${API_CONFIG.baseUrl}/bookings/${bookingId}/patient-candidates`,
      { params },
    );
  }

  get(customerId: string): Observable<DataResponse<CustomerDetail>> {
    return this.http.get<DataResponse<CustomerDetail>>(`${this.baseUrl}/${customerId}`);
  }

  create(request: CustomerCreateRequest): Observable<CustomerResponse> {
    return this.http
      .post<CustomerResponse>(this.baseUrl, request)
      .pipe(tap(() => this.mutations.next()));
  }

  update(customerId: string, request: CustomerUpdateRequest): Observable<CustomerResponse> {
    return this.http
      .patch<CustomerResponse>(`${this.baseUrl}/${customerId}`, request)
      .pipe(tap(() => this.mutations.next()));
  }

  convert(leadId: string, request: LeadConversionRequest): Observable<LeadConversionResponse> {
    return this.http
      .post<LeadConversionResponse>(`${API_CONFIG.baseUrl}/leads/${leadId}/convert`, request)
      .pipe(tap(() => this.mutations.next()));
  }

  convertBookingToPatient(
    bookingId: string,
    request: BookingPatientConversionRequest,
    idempotencyKey: string,
  ): Observable<LeadConversionResponse> {
    return this.http
      .post<LeadConversionResponse>(
        `${API_CONFIG.baseUrl}/bookings/${bookingId}/convert-to-patient`,
        request,
        { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) },
      )
      .pipe(tap(() => this.mutations.next()));
  }
}
