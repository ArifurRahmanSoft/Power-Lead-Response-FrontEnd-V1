export type ServiceStatus = 'active' | 'inactive';

export interface ServiceRecord {
  oid: number;
  service_name: string;
  service_short_name: string;
  status: ServiceStatus;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
  row_version: number;
}

export interface ServicePage {
  items: ServiceRecord[];
  page: number;
  size: number;
  total: number;
}

export interface ServiceCreateRequest {
  service_name: string;
  service_short_name: string;
  status: ServiceStatus;
}

export interface ServiceUpdateRequest {
  row_version: number;
  service_name?: string;
  service_short_name?: string;
  status?: ServiceStatus;
}

export interface ServiceDataResponse<T> {
  success: boolean;
  data: T;
}

export interface ServiceMutationResponse extends ServiceDataResponse<ServiceRecord> {
  message: string;
}

export interface ServiceDeleteResponse {
  success: boolean;
  message: string;
}
