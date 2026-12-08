import { HttpErrorResponse } from '@angular/common/http';

export interface BookingErrorDetails {
  status: number;
  code: string | null;
  message: string;
  fieldErrors: Record<string, string>;
}

export function bookingErrorDetails(error: unknown, fallback: string): BookingErrorDetails {
  if (!(error instanceof HttpErrorResponse)) {
    return { status: 0, code: null, message: fallback, fieldErrors: {} };
  }
  const payload = error.error as { detail?: unknown; message?: unknown } | null;
  const detail = payload?.detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const problem = detail as { code?: unknown; message?: unknown };
    return {
      status: error.status,
      code: typeof problem.code === 'string' ? problem.code : null,
      message: typeof problem.message === 'string' ? problem.message : fallback,
      fieldErrors: {},
    };
  }
  if (Array.isArray(detail)) {
    const fields: Record<string, string> = {};
    for (const item of detail) {
      if (!item || typeof item !== 'object') continue;
      const issue = item as { loc?: Array<string | number>; msg?: string };
      const field = issue.loc?.filter((part) => part !== 'body').join('.');
      if (field && issue.msg) fields[field] = issue.msg;
    }
    return { status: error.status, code: null, message: fallback, fieldErrors: fields };
  }
  return {
    status: error.status,
    code: null,
    message: typeof detail === 'string' ? detail : fallback,
    fieldErrors: {},
  };
}
