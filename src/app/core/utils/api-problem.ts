import { HttpErrorResponse } from '@angular/common/http';

export function apiProblemCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') {
    return null;
  }
  const detail = (error.error as { detail?: unknown }).detail;
  if (!detail || Array.isArray(detail) || typeof detail !== 'object') return null;
  const code = (detail as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}
