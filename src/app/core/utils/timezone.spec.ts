import { isValidIanaTimezone, zonedDateTimeToIso } from './timezone';

describe('timezone utilities', () => {
  it('serializes a wall-clock value with the selected zone offset', () => {
    expect(zonedDateTimeToIso('2026-11-26', '14:30', 'Asia/Dhaka')).toEqual({
      iso: '2026-11-26T14:30:00+06:00',
      error: null,
    });
  });

  it('rejects invalid zones, daylight-saving gaps and ambiguities', () => {
    expect(isValidIanaTimezone('Not/A_Zone')).toBe(false);
    expect(zonedDateTimeToIso('2026-03-08', '02:30', 'America/New_York').error).toContain(
      'does not exist',
    );
    const overlap = zonedDateTimeToIso('2026-11-01', '01:30', 'America/New_York');
    expect(overlap.error).toContain('ambiguous');
    expect(overlap.occurrences?.map((item) => item.offset)).toEqual(['-04:00', '-05:00']);
    expect(zonedDateTimeToIso('2026-11-01', '01:30', 'America/New_York', '-05:00')).toEqual({
      iso: '2026-11-01T01:30:00-05:00',
      error: null,
    });
  });
});
