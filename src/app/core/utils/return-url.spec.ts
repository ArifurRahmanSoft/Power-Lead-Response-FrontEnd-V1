import { safeInternalReturnUrl, safeLeadListReturnUrl } from './return-url';

describe('safeInternalReturnUrl', () => {
  it('keeps safe application routes', () => {
    expect(safeInternalReturnUrl('/leads?view=mine')).toBe('/leads?view=mine');
  });

  it('rejects external, protocol-relative, encoded protocol-relative, and auth-loop URLs', () => {
    expect(safeInternalReturnUrl('https://example.com')).toBeNull();
    expect(safeInternalReturnUrl('//example.com')).toBeNull();
    expect(safeInternalReturnUrl('/%2Fexample.com')).toBeNull();
    expect(safeInternalReturnUrl('/login')).toBeNull();
  });
});

describe('safeLeadListReturnUrl', () => {
  it('preserves filtered active and All Leads list URLs', () => {
    expect(safeLeadListReturnUrl('/leads?search=Jane&page=2')).toBe('/leads?search=Jane&page=2');
    expect(safeLeadListReturnUrl('/leads/all?conversion=converted&page=3')).toBe(
      '/leads/all?conversion=converted&page=3',
    );
  });

  it('falls back to the active Lead list for unrelated or unsafe URLs', () => {
    expect(safeLeadListReturnUrl('/patients')).toBe('/leads');
    expect(safeLeadListReturnUrl('//example.com')).toBe('/leads');
  });
});
