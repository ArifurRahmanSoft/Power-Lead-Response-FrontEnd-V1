import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { of, throwError } from 'rxjs';

import { PERMISSIONS, PermissionKey } from '../../../core/models/auth.models';
import { TimezoneOption } from '../../../core/models/settings.models';
import { AuthService } from '../../../core/services/auth.service';
import { WorkspaceTimezoneService } from '../../../core/services/workspace-timezone.service';
import { DateTimeSettingsComponent } from './date-time.component';

interface ExposedDateTimeSettings {
  selectedTimezone: FormControl<string>;
  options(): TimezoneOption[];
  save(): void;
}

describe('DateTimeSettingsComponent', () => {
  let fixture: ComponentFixture<DateTimeSettingsComponent>;
  let component: ExposedDateTimeSettings;
  let permissions: Set<PermissionKey>;
  let timezoneApi: {
    setting: ReturnType<typeof signal>;
    status: ReturnType<typeof signal>;
    timezone: () => string | null;
    load: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    searchOptions: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    permissions = new Set();
    const setting = signal({ timezone: 'Asia/Dhaka', configured: true, row_version: 2 });
    timezoneApi = {
      setting,
      status: signal('configured'),
      timezone: () => setting()?.timezone || null,
      load: vi.fn(() => of(setting())),
      update: vi.fn(),
      refresh: vi.fn(),
      searchOptions: vi.fn(() =>
        of({
          success: true,
          data: {
            items: [{ value: 'America/New_York', label: 'America/New_York' }],
            page: 1,
            size: 50,
            total: 1,
          },
        }),
      ),
    };
    TestBed.configureTestingModule({
      imports: [DateTimeSettingsComponent],
      providers: [
        {
          provide: AuthService,
          useValue: { hasPermission: (permission: PermissionKey) => permissions.has(permission) },
        },
        { provide: WorkspaceTimezoneService, useValue: timezoneApi },
      ],
    });
  });

  it('shows a read-only setting and preserves the saved selection outside search results', () => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(DateTimeSettingsComponent);
    component = fixture.componentInstance as unknown as ExposedDateTimeSettings;
    fixture.detectChanges();
    vi.advanceTimersByTime(251);
    fixture.detectChanges();

    expect(component.options().map((item) => item.value)).toEqual([
      'Asia/Dhaka',
      'America/New_York',
    ]);
    expect(fixture.nativeElement.textContent).toContain('You can view this setting');
    expect(fixture.nativeElement.querySelector('button.primary-button')).toBeNull();
    vi.useRealTimers();
  });

  it('saves only with manage permission and refreshes instead of overwriting a conflict', () => {
    vi.useFakeTimers();
    permissions.add(PERMISSIONS.tenantSettingsManage);
    timezoneApi.update.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { detail: { code: 'workspace_settings_conflict' } },
          }),
      ),
    );
    timezoneApi.refresh.mockReturnValue(
      of({ timezone: 'America/Chicago', configured: true, row_version: 3 }),
    );
    fixture = TestBed.createComponent(DateTimeSettingsComponent);
    component = fixture.componentInstance as unknown as ExposedDateTimeSettings;
    fixture.detectChanges();
    vi.advanceTimersByTime(251);
    component.selectedTimezone.setValue('America/New_York');
    component.save();

    expect(timezoneApi.update).toHaveBeenCalledWith({
      timezone: 'America/New_York',
      row_version: 2,
    });
    expect(timezoneApi.refresh).toHaveBeenCalledOnce();
    expect(component.selectedTimezone.value).toBe('America/Chicago');
    vi.useRealTimers();
  });
});
