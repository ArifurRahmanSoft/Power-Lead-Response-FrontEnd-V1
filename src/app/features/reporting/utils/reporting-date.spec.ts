import {
  clinicToday,
  inclusiveCalendarDays,
  inferDatePreset,
  presetRange,
  shiftCalendarDate,
  validReportingRange,
} from './reporting-date';

describe('reporting calendar dates', () => {
  it('derives today in the clinic timezone instead of the browser timezone', () => {
    const instant = new Date('2026-12-01T19:30:00Z');
    expect(clinicToday('Asia/Dhaka', instant)).toBe('2026-12-02');
    expect(clinicToday('America/New_York', instant)).toBe('2026-12-01');
  });

  it('builds inclusive presets as calendar dates without UTC string conversion', () => {
    expect(presetRange('last-30', '2026-12-02')).toEqual({
      dateFrom: '2026-11-03',
      dateTo: '2026-12-02',
    });
    expect(presetRange('this-month', '2026-12-02')).toEqual({
      dateFrom: '2026-12-01',
      dateTo: '2026-12-02',
    });
    expect(shiftCalendarDate('2024-03-01', -1)).toBe('2024-02-29');
  });

  it('preserves explicit date strings and enforces the 366-day inclusive limit', () => {
    const explicit = { dateFrom: '2026-03-08', dateTo: '2026-03-08' };
    expect(inferDatePreset(explicit, '2026-03-09')).toBe('custom');
    expect(inclusiveCalendarDays('2024-01-01', '2024-12-31')).toBe(366);
    expect(validReportingRange('2024-01-01', '2024-12-31')).toBeNull();
    expect(validReportingRange('2024-01-01', '2025-01-01')).toContain('366');
    expect(validReportingRange('2026-12-02', '2026-12-01')).toContain('must not');
  });
});
