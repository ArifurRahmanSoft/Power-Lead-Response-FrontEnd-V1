import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';

import { PermissionKey, PERMISSIONS } from '../../../core/models/auth.models';
import { AuthService } from '../../../core/services/auth.service';
import {
  ServiceCreateRequest,
  ServiceRecord,
  ServiceUpdateRequest,
} from '../models/service.models';
import { ServicesComponent } from './services.component';
import { ServicesService } from './services.service';

class FakeAuthService {
  permissions = new Set<PermissionKey>(Object.values(PERMISSIONS) as PermissionKey[]);

  hasPermission(permission: PermissionKey): boolean {
    return this.permissions.has(permission);
  }
}

class FakeServicesService {
  readonly listCalls: Array<{ page: number; size: number; search: string; status?: string }> = [];
  readonly createCalls: ServiceCreateRequest[] = [];
  readonly updateCalls: Array<{ oid: number; request: ServiceUpdateRequest }> = [];
  readonly deleteCalls: Array<{ oid: number; rowVersion: number }> = [];
  current = serviceRecord();
  createResult: Observable<unknown> = of({
    success: true,
    message: 'Service created',
    data: serviceRecord(),
  });
  updateResult: Observable<unknown> = of({
    success: true,
    message: 'Service updated',
    data: serviceRecord({ row_version: 4 }),
  });

  list(page: number, size: number, search: string, status?: string) {
    this.listCalls.push({ page, size, search, status });
    return of({
      success: true,
      data: { items: [this.current], page, size, total: page === 2 ? 21 : 1 },
    });
  }

  get() {
    return of({ success: true, message: 'Service retrieved', data: this.current });
  }

  create(request: ServiceCreateRequest) {
    this.createCalls.push(request);
    return this.createResult;
  }

  update(oid: number, request: ServiceUpdateRequest) {
    this.updateCalls.push({ oid, request });
    return this.updateResult;
  }

  delete(oid: number, rowVersion: number) {
    this.deleteCalls.push({ oid, rowVersion });
    return of({ success: true, message: 'Service deleted' });
  }
}

describe('ServicesComponent', () => {
  let api: FakeServicesService;
  let auth: FakeAuthService;

  beforeEach(async () => {
    api = new FakeServicesService();
    auth = new FakeAuthService();
    await TestBed.configureTestingModule({
      imports: [ServicesComponent],
      providers: [
        { provide: ServicesService, useValue: api },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('gates Add, Edit and Delete independently from view access', () => {
    auth.permissions = new Set([PERMISSIONS.servicesView]);
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();

    expect(button(fixture.nativeElement, 'Add service')).toBeUndefined();
    expect(button(fixture.nativeElement, 'Edit')).toBeUndefined();
    expect(button(fixture.nativeElement, 'Delete')).toBeUndefined();
    expect(button(fixture.nativeElement, 'View')).toBeDefined();
  });

  it('rejects whitespace values and creates with the exact normalized payload', () => {
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();
    button(fixture.nativeElement, 'Add service')?.click();
    fixture.detectChanges();

    setInput(fixture.nativeElement, '#service-name', '   ');
    setInput(fixture.nativeElement, '#service-short-name', '   ');
    submit(fixture.nativeElement);
    fixture.detectChanges();
    expect(api.createCalls).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('Service name is required.');

    setInput(fixture.nativeElement, '#service-name', 'x'.repeat(151));
    setInput(fixture.nativeElement, '#service-short-name', 'x'.repeat(51));
    submit(fixture.nativeElement);
    fixture.detectChanges();
    expect(api.createCalls).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain(
      'Service name must be 150 characters or fewer.',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Short name must be 50 characters or fewer.',
    );

    setInput(fixture.nativeElement, '#service-name', '  Website   Design  ');
    setInput(fixture.nativeElement, '#service-short-name', '  WEB  ');
    submit(fixture.nativeElement);
    expect(api.createCalls).toEqual([
      { service_name: 'Website Design', service_short_name: 'WEB', status: 'active' },
    ]);
  });

  it('loads current detail for edit and PATCHes only changed fields plus row_version', () => {
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();
    button(fixture.nativeElement, 'Edit')?.click();
    fixture.detectChanges();

    expect((fixture.nativeElement.querySelector('#service-name') as HTMLInputElement).value).toBe(
      'Website Design',
    );
    expect(fixture.nativeElement.textContent).toContain('user-1');
    submit(fixture.nativeElement);
    fixture.detectChanges();
    expect(api.updateCalls).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('Make at least one change');

    setSelect(fixture.nativeElement, '#service-status', 'inactive');
    submit(fixture.nativeElement);

    expect(api.updateCalls).toEqual([{ oid: 17, request: { row_version: 3, status: 'inactive' } }]);
  });

  it('leaves pointer defaults intact and closes only when the backdrop is clicked', () => {
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();
    button(fixture.nativeElement, 'Add service')?.click();
    fixture.detectChanges();

    const shortName = fixture.nativeElement.querySelector(
      '#service-short-name',
    ) as HTMLInputElement;
    const status = fixture.nativeElement.querySelector('#service-status') as HTMLSelectElement;
    const shortNamePointer = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    const statusPointer = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    expect(shortName.dispatchEvent(shortNamePointer)).toBe(true);
    expect(shortNamePointer.defaultPrevented).toBe(false);
    expect(status.dispatchEvent(statusPointer)).toBe(true);
    expect(statusPointer.defaultPrevented).toBe(false);
    expect(fixture.nativeElement.querySelector('.modal')).not.toBeNull();

    const dialog = fixture.nativeElement.querySelector('.modal') as HTMLElement;
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.modal')).not.toBeNull();

    const backdrop = fixture.nativeElement.querySelector('.modal-backdrop') as HTMLDivElement;
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.modal')).toBeNull();
  });

  it('debounces server search and applies the status filter from page one', () => {
    vi.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(ServicesComponent);
      fixture.detectChanges();
      expect(api.listCalls).toHaveLength(1);

      setInput(fixture.nativeElement, '#service-search', 'website');
      vi.advanceTimersByTime(299);
      expect(api.listCalls).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(api.listCalls.at(-1)).toEqual({
        page: 1,
        size: 20,
        search: 'website',
        status: undefined,
      });

      setSelect(fixture.nativeElement, '#service-status-filter', 'inactive');
      expect(api.listCalls.at(-1)).toEqual({
        page: 1,
        size: 20,
        search: 'website',
        status: 'inactive',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves entered values and offers explicit reload after a stale edit', () => {
    api.updateResult = throwError(
      () =>
        new HttpErrorResponse({
          status: 409,
          error: { detail: 'Service was modified by another request' },
        }),
    );
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();
    button(fixture.nativeElement, 'Edit')?.click();
    fixture.detectChanges();
    setInput(fixture.nativeElement, '#service-name', 'My pending change');
    submit(fixture.nativeElement);
    fixture.detectChanges();

    expect((fixture.nativeElement.querySelector('#service-name') as HTMLInputElement).value).toBe(
      'My pending change',
    );
    expect(fixture.nativeElement.textContent).toContain('entries are preserved');
    expect(button(fixture.nativeElement, 'Reload current record')).toBeDefined();
  });

  it('shows duplicate errors beside the matching field and blocks duplicate submissions', () => {
    const pending = new Subject<unknown>();
    api.createResult = pending;
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();
    button(fixture.nativeElement, 'Add service')?.click();
    fixture.detectChanges();
    setInput(fixture.nativeElement, '#service-name', 'Website Design');
    setInput(fixture.nativeElement, '#service-short-name', 'WEB');
    submit(fixture.nativeElement);
    submit(fixture.nativeElement);
    expect(api.createCalls).toHaveLength(1);

    pending.error(
      new HttpErrorResponse({
        status: 409,
        error: {
          detail: {
            message: 'Service already exists',
            errors: [{ field: 'service_short_name', message: 'Short name already exists' }],
          },
        },
      }),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#service-short-name-error')?.textContent).toContain(
      'Short name already exists',
    );
  });

  it('uses the preceding page after deleting the final row on a later page', () => {
    const fixture = TestBed.createComponent(ServicesComponent);
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { loadServices(page: number): void }).loadServices(2);
    fixture.detectChanges();
    button(fixture.nativeElement, 'Delete')?.click();
    fixture.detectChanges();
    button(fixture.nativeElement, 'Delete service')?.click();

    expect(api.deleteCalls).toEqual([{ oid: 17, rowVersion: 3 }]);
    expect(api.listCalls.at(-1)?.page).toBe(1);
  });
});

function serviceRecord(overrides: Partial<ServiceRecord> = {}): ServiceRecord {
  return {
    oid: 17,
    service_name: 'Website Design',
    service_short_name: 'WEB',
    status: 'active',
    created_by: 'user-1',
    created_at: '2026-11-09T10:00:00Z',
    updated_by: 'user-1',
    updated_at: '2026-11-09T10:00:00Z',
    row_version: 3,
    ...overrides,
  };
}

function button(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === text,
  );
}

function setInput(root: HTMLElement, selector: string, value: string): void {
  const input = root.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function setSelect(root: HTMLElement, selector: string, value: string): void {
  const select = root.querySelector<HTMLSelectElement>(selector)!;
  select.value = value;
  select.dispatchEvent(new Event('change'));
}

function submit(root: HTMLElement): void {
  root
    .querySelector<HTMLFormElement>('.modal form')
    ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
