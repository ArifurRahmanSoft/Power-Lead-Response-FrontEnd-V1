import { HttpErrorResponse } from '@angular/common/http';

export interface CommunicationErrorDetails {
  status: number;
  code: string | null;
  message: string;
}

export function communicationErrorDetails(
  error: unknown,
  fallback: string,
): CommunicationErrorDetails {
  const result: CommunicationErrorDetails = { status: 0, code: null, message: fallback };
  if (!(error instanceof HttpErrorResponse)) return result;
  result.status = error.status;
  if (error.status === 0) result.message = 'Unable to reach the server. Please try again.';
  const body = error.error as
    string | { detail?: string | { code?: string; message?: string }; message?: string } | null;
  if (typeof body === 'string' && body) result.message = body;
  if (!body || typeof body !== 'object') return result;
  if (typeof body.message === 'string') result.message = body.message;
  if (typeof body.detail === 'string') result.message = body.detail;
  if (body.detail && typeof body.detail === 'object') {
    if (typeof body.detail.code === 'string') result.code = body.detail.code;
    if (typeof body.detail.message === 'string') result.message = body.detail.message;
  }
  return result;
}
