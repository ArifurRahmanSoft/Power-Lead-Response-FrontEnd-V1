import { HttpErrorResponse } from '@angular/common/http';

import { serviceErrorMessage, serviceFieldErrors } from './service-errors';

describe('service error mapping', () => {
  it('unwraps duplicate field errors nested in FastAPI detail', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        detail: {
          message: 'Service already exists',
          errors: [
            { field: 'service_name', message: 'Service name already exists in this workspace' },
          ],
        },
      },
    });

    expect(serviceFieldErrors(error)).toEqual({
      service_name: 'Service name already exists in this workspace',
    });
    expect(serviceErrorMessage(error, 'fallback')).toBe('Service already exists');
  });

  it('maps permission, missing and stale responses clearly', () => {
    expect(serviceErrorMessage(new HttpErrorResponse({ status: 403 }), 'fallback')).toContain(
      'permission',
    );
    expect(serviceErrorMessage(new HttpErrorResponse({ status: 404 }), 'fallback')).toContain(
      'no longer exists',
    );
    expect(serviceErrorMessage(new HttpErrorResponse({ status: 409 }), 'fallback')).toContain(
      'changed by another user',
    );
  });
});
