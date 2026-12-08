import { HttpErrorResponse } from '@angular/common/http';

export interface ServiceFieldErrors {
  service_name?: string;
  service_short_name?: string;
  status?: string;
}

interface FieldError {
  field?: string;
  message?: string;
  loc?: Array<string | number>;
  msg?: string;
}

interface ErrorDetail {
  message?: string;
  errors?: FieldError[];
}

interface ErrorBody {
  detail?: string | ErrorDetail | FieldError[];
  message?: string;
  errors?: FieldError[] | Record<string, string | string[]>;
}

export function serviceFieldErrors(error: unknown): ServiceFieldErrors {
  if (!(error instanceof HttpErrorResponse)) return {};
  const body = error.error as ErrorBody | null;
  const detail = body?.detail;
  const errors = Array.isArray(detail)
    ? detail
    : detail && typeof detail === 'object' && Array.isArray(detail.errors)
      ? detail.errors
      : Array.isArray(body?.errors)
        ? body.errors
        : [];

  const result: ServiceFieldErrors = {};
  for (const item of errors) {
    const locatedField = item.field ?? item.loc?.at(-1);
    if (
      locatedField === 'service_name' ||
      locatedField === 'service_short_name' ||
      locatedField === 'status'
    ) {
      result[locatedField] = item.message ?? item.msg ?? 'This value is invalid.';
    }
  }
  if (body?.errors && !Array.isArray(body.errors)) {
    for (const field of ['service_name', 'service_short_name', 'status'] as const) {
      const value = body.errors[field];
      if (value) result[field] = Array.isArray(value) ? value.join(' ') : value;
    }
  }
  return result;
}

export function serviceErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const body = error.error as ErrorBody | string | null;
  if (typeof body === 'string' && body.trim()) return body;
  if (body && typeof body === 'object') {
    if (typeof body.detail === 'string') return body.detail;
    if (body.detail && !Array.isArray(body.detail) && typeof body.detail.message === 'string') {
      return body.detail.message;
    }
    if (typeof body.message === 'string') return body.message;
  }
  if (error.status === 0) return 'Unable to reach the server. Please try again.';
  if (error.status === 403) return 'You do not have permission to perform this action.';
  if (error.status === 404) return 'This service no longer exists.';
  if (error.status === 409) return 'This service was changed by another user.';
  return fallback;
}
