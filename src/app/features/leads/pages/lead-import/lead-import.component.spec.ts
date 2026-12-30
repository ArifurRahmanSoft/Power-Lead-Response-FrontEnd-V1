import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { LeadImportBatch, LeadImportRow } from '../../models/lead.models';
import { LeadsService } from '../../services/leads.service';
import { LeadImportComponent } from './lead-import.component';

const workbookResponse = (name: string) =>
  new HttpResponse({
    body: new Blob(['synthetic workbook']),
    headers: new HttpHeaders({ 'Content-Disposition': `attachment; filename="${name}"` }),
  });

function batch(overrides: Partial<LeadImportBatch> = {}): LeadImportBatch {
  return {
    id: 'batch-1',
    status: 'previewed',
    file_name: 'clinic-leads.xlsx',
    mapping: {},
    summary: {
      total: 3,
      valid: 1,
      warning: 1,
      invalid: 1,
      duplicate: 1,
      inserted: 0,
      skipped: 0,
      failed: 0,
    },
    created_at: '2099-01-01T00:00:00Z',
    expires_at: '2099-01-02T00:00:00Z',
    committed_at: null,
    ...overrides,
  };
}

function row(overrides: Partial<LeadImportRow> = {}): LeadImportRow {
  return {
    row_number: 7,
    status: 'invalid',
    errors: [{ field: 'whatsapp_number', message: 'Enter a valid international number' }],
    warnings: [{ field: 'referrer_name', message: 'Value will be cleared' }],
    values: {
      first_name: 'Synthetic',
      whatsapp_number: '+8801812345678',
      okay_sms: false,
    },
    lead_id: null,
    ...overrides,
  };
}

describe('LeadImportComponent', () => {
  let service: {
    downloadImportTemplate: ReturnType<typeof vi.fn>;
    previewImport: ReturnType<typeof vi.fn>;
    commitImport: ReturnType<typeof vi.fn>;
    getImport: ReturnType<typeof vi.fn>;
    getImportRows: ReturnType<typeof vi.fn>;
    downloadImportErrors: ReturnType<typeof vi.fn>;
    notifyImportCompleted: ReturnType<typeof vi.fn>;
  };
  let auth: { hasEveryPermission: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    service = {
      downloadImportTemplate: vi.fn(() => of(workbookResponse('clinic-template.xlsx'))),
      previewImport: vi.fn(),
      commitImport: vi.fn(),
      getImport: vi.fn(),
      getImportRows: vi.fn(() =>
        of({ success: true, data: { items: [], page: 1, size: 25, total: 0 } }),
      ),
      downloadImportErrors: vi.fn(() => of(workbookResponse('batch-errors.xlsx'))),
      notifyImportCompleted: vi.fn(),
    };
    auth = { hasEveryPermission: vi.fn(() => true) };
    TestBed.configureTestingModule({
      imports: [LeadImportComponent],
      providers: [
        provideRouter([]),
        { provide: LeadsService, useValue: service },
        { provide: AuthService, useValue: auth },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gates template, preview, and commit actions on all required permissions', () => {
    auth.hasEveryPermission.mockReturnValue(false);
    const fixture = TestBed.createComponent(LeadImportComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('leads.import');
    expect(text).toContain('leads.create');
    expect(text).toContain('leads.assign');
    const templateButton = fixture.nativeElement.querySelector(
      '.lead-page-header button',
    ) as HTMLButtonElement;
    expect(templateButton.disabled).toBe(true);
    templateButton.click();
    expect(service.downloadImportTemplate).not.toHaveBeenCalled();
  });

  it('shows clinic-v4 mapping fields and v1/v2/v3 compatibility guidance', () => {
    const fixture = TestBed.createComponent(LeadImportComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as any;

    expect(component.canonicalFields).toHaveLength(33);
    expect(component.canonicalFields).toContain('assigned_owner_id');
    expect(component.canonicalFields).toContain('service_interest');
    expect(component.canonicalFields).toContain('whatsapp_number');
    expect(component.canonicalFields).not.toContain('preferred_name');
    expect(component.canonicalFields.indexOf('whatsapp_number')).toBe(
      component.canonicalFields.indexOf('phone') + 1,
    );
    expect(fixture.nativeElement.textContent).toContain('clinic-v4');
    expect(fixture.nativeElement.textContent).toContain('clinic-v3');
    expect(fixture.nativeElement.textContent).toContain('clinic-v2');
    expect(fixture.nativeElement.textContent).toContain('clinic-v1');
    expect(fixture.nativeElement.textContent).toContain('Preferred name column is ignored');
    expect(fixture.nativeElement.textContent).toContain('full international number');
    expect(fixture.nativeElement.textContent).toContain('Old general workbooks');
    expect(fixture.nativeElement.textContent).toContain('Email is required only');
    expect(fixture.nativeElement.textContent).toContain('WhatsApp number is required only');
    expect(fixture.nativeElement.textContent).toContain(
      'a number by itself does not select that preference',
    );
    expect(fixture.nativeElement.textContent).toContain('timezone-aware ISO 8601');
    expect(fixture.nativeElement.textContent).toContain('Formulas are not accepted');
    expect(fixture.nativeElement.textContent).toContain('does not update existing records');
    expect(fixture.nativeElement.textContent).toContain('Import creates Leads only');
    expect(fixture.nativeElement.textContent).toContain('or create Follow-ups');
    expect(fixture.nativeElement.textContent).toContain('Lead Details actions');
    expect(fixture.nativeElement.textContent).toContain(
      'Importing a phone or WhatsApp number does not authorize messaging',
    );

    component.addMapping();
    fixture.detectChanges();
    const options = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.mapping-row option',
      ) as NodeListOf<HTMLOptionElement>,
      (option) => option.textContent?.trim(),
    );
    expect(options).toContain('Assigned owner ID');
    expect(options).not.toContain('Urgent safety concern');
    expect(options).not.toContain('Next action');
    expect(options).not.toContain('Follow-up due');
    expect(options).toContain('WhatsApp number');
  });

  it('downloads the backend template and error workbook using response filenames and cleanup', () => {
    const downloads: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:synthetic'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });
    const fixture = TestBed.createComponent(LeadImportComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as any;

    component.downloadTemplate();
    component.acceptBatch(batch(), false);
    component.downloadErrorReport();

    expect(service.downloadImportTemplate).toHaveBeenCalledTimes(1);
    expect(service.downloadImportErrors).toHaveBeenCalledWith('batch-1');
    expect(downloads).toEqual(['clinic-template.xlsx', 'batch-errors.xlsx']);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('reads backend JSON errors returned through Blob download responses', async () => {
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    await component.setError(
      new HttpErrorResponse({
        status: 400,
        error: new Blob([JSON.stringify({ detail: 'Workbook references changed' })], {
          type: 'application/json',
        }),
      }),
      'Unable to download the workbook.',
      'download',
    );

    expect(component.message()).toBe('Workbook references changed');
  });

  it('displays backend preview and commit detail.errors validation entries', async () => {
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    const validationError = (message: string) =>
      new HttpErrorResponse({
        status: 422,
        error: {
          detail: {
            message,
            errors: [
              {
                loc: ['body', 'whatsapp_number'],
                msg: 'Value error, required when contact method is WhatsApp.',
              },
            ],
          },
        },
      });

    await component.setError(validationError('Preview rejected.'), 'fallback', 'preview');
    expect(component.message()).toContain('Preview rejected.');
    expect(component.message()).toContain(
      'WhatsApp number: required when contact method is WhatsApp.',
    );

    await component.setError(validationError('Commit rejected.'), 'fallback', 'commit');
    expect(component.message()).toContain('Commit rejected.');
    expect(component.message()).toContain(
      'WhatsApp number: required when contact method is WhatsApp.',
    );
  });

  it('renders actual counts, original row numbers, errors, warnings, and normalized detail', () => {
    service.getImportRows.mockReturnValue(
      of({ success: true, data: { items: [row()], page: 1, size: 25, total: 3 } }),
    );
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    component.acceptBatch(batch(), false);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Rows with warnings');
    expect(text).toContain('Warning is a non-exclusive count');
    expect(text).toContain('7');
    expect(text).toContain('WhatsApp number');
    expect(text).toContain('Enter a valid international number');
    expect(text).toContain('+8801812345678');
    expect(text).toContain('Value will be cleared');
    expect(text).toContain('Synthetic');
    expect(text).toContain('No');
    expect(text).toContain('preview only');
  });

  it('adds re-upload guidance when the backend rejects an old clinic template', async () => {
    service.previewImport.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { detail: 'Missing required clinic columns: Assigned owner ID.' },
          }),
      ),
    );
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    component.file.set(new File(['synthetic'], 'old.xlsx'));
    component.preview();
    await fixture.whenStable();

    expect(component.message()).toContain('Old general workbooks are not accepted');
    expect(component.message()).toContain('download a fresh clinic template');
  });

  it('prevents duplicate commit clicks while the first request is pending', () => {
    const pending = new Subject<any>();
    service.commitImport.mockReturnValue(pending);
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    component.acceptBatch(batch(), false);

    component.commit();
    component.commit();

    expect(service.commitImport).toHaveBeenCalledTimes(1);
    expect(component.committing()).toBe(true);
  });

  it('recovers an uncertain commit with bounded GET status checks and never repeats POST', async () => {
    vi.useFakeTimers();
    service.commitImport.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Network error' })),
    );
    service.getImport.mockReturnValue(
      of({
        success: true,
        data: batch({
          status: 'completed_with_errors',
          summary: {
            total: 3,
            valid: 0,
            warning: 1,
            invalid: 1,
            duplicate: 1,
            inserted: 1,
            skipped: 2,
            failed: 0,
          },
          committed_at: '2099-01-01T00:05:00Z',
        }),
      }),
    );
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    component.acceptBatch(batch(), false);
    component.commit();
    await vi.runOnlyPendingTimersAsync();

    expect(service.commitImport).toHaveBeenCalledTimes(1);
    expect(service.getImport).toHaveBeenCalledTimes(1);
    expect(service.notifyImportCompleted).toHaveBeenCalledTimes(1);
    expect(component.batch().summary.inserted).toBe(1);
    expect(component.uncertainCommit()).toBe(false);
  });

  it('shows clear expired, forbidden, and not-found states', async () => {
    const fixture = TestBed.createComponent(LeadImportComponent);
    const component = fixture.componentInstance as any;
    component.acceptBatch(batch({ expires_at: '2000-01-01T00:00:00Z' }), false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('preview has expired');

    await component.setError(new HttpErrorResponse({ status: 403 }), 'fallback', 'status');
    expect(component.message()).toContain('permission to view');
    await component.setError(new HttpErrorResponse({ status: 404 }), 'fallback', 'status');
    expect(component.message()).toContain('not found or is not available');
  });
});
