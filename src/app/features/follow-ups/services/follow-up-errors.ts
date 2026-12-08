import { HttpErrorResponse } from '@angular/common/http';

interface ValidationItem {
  loc?: Array<string | number>;
  field?: string;
  msg?: string;
  message?: string;
}

export interface FollowUpErrorDetails {
  status: number;
  code: string | null;
  message: string;
  fieldErrors: Record<string, string>;
}

export function followUpErrorDetails(error: unknown, fallback: string): FollowUpErrorDetails {
  const result: FollowUpErrorDetails = {
    status: 0,
    code: null,
    message: fallback,
    fieldErrors: {},
  };
  if (!(error instanceof HttpErrorResponse)) return result;
  result.status = error.status;
  if (error.status === 0) result.message = 'Unable to reach the server. Please try again.';
  const body = error.error as
    | string
    | {
        detail?:
          | string
          | { code?: string; message?: string; errors?: ValidationItem[] }
          | ValidationItem[];
        message?: string;
      }
    | null;
  if (typeof body === 'string' && body) result.message = body;
  if (!body || typeof body !== 'object') return result;
  if (body.message) result.message = body.message;
  const detail = body.detail;
  if (typeof detail === 'string') result.message = detail;
  if (detail && !Array.isArray(detail) && typeof detail === 'object') {
    if (typeof detail.code === 'string') result.code = detail.code;
    if (typeof detail.message === 'string') result.message = detail.message;
  }
  const validation = Array.isArray(detail)
    ? detail
    : detail && !Array.isArray(detail) && typeof detail === 'object' && Array.isArray(detail.errors)
      ? detail.errors
      : [];
  for (const item of validation) {
    const field =
      item.field ||
      item.loc
        ?.filter((part) => part !== 'body')
        .at(-1)
        ?.toString();
    const message = item.message || item.msg;
    if (field && message) result.fieldErrors[field] = message.replace(/^Value error, /, '');
  }
  return result;
}
