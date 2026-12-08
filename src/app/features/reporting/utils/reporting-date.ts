export type ReportingDatePreset = 'last-30' | 'today' | 'last-7' | 'this-month' | 'custom';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface ReportingCalendarRange {
  dateFrom: string;
  dateTo: string;
}

export function clinicToday(timezone: string, now = new Date()): string | null {
  try {
    const values = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(now)
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, part.value]),
    );
    if (!values['year'] || !values['month'] || !values['day']) return null;
    return `${values['year']}-${values['month']}-${values['day']}`;
  } catch {
    return null;
  }
}

export function shiftCalendarDate(value: string, days: number): string | null {
  const parts = calendarParts(value);
  if (!parts) return null;
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

export function presetRange(
  preset: ReportingDatePreset,
  today: string,
): ReportingCalendarRange | null {
  if (!calendarParts(today)) return null;
  if (preset === 'today') return { dateFrom: today, dateTo: today };
  if (preset === 'last-7') {
    const dateFrom = shiftCalendarDate(today, -6);
    return dateFrom ? { dateFrom, dateTo: today } : null;
  }
  if (preset === 'last-30') {
    const dateFrom = shiftCalendarDate(today, -29);
    return dateFrom ? { dateFrom, dateTo: today } : null;
  }
  if (preset === 'this-month') return { dateFrom: `${today.slice(0, 7)}-01`, dateTo: today };
  return null;
}

export function inferDatePreset(range: ReportingCalendarRange, today: string): ReportingDatePreset {
  for (const preset of ['today', 'last-7', 'last-30', 'this-month'] as const) {
    const candidate = presetRange(preset, today);
    if (candidate?.dateFrom === range.dateFrom && candidate.dateTo === range.dateTo) return preset;
  }
  return 'custom';
}

export function inclusiveCalendarDays(dateFrom: string, dateTo: string): number | null {
  const start = calendarOrdinal(dateFrom);
  const end = calendarOrdinal(dateTo);
  if (start === null || end === null) return null;
  return Math.round((end - start) / 86_400_000) + 1;
}

export function validReportingRange(dateFrom: string, dateTo: string): string | null {
  const days = inclusiveCalendarDays(dateFrom, dateTo);
  if (days === null) return 'Choose valid start and end dates.';
  if (days < 1) return 'Start date must not be after end date.';
  if (days > 366) return 'Date range cannot exceed 366 days.';
  return null;
}

function calendarParts(value: string): { year: number; month: number; day: number } | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) return null;
  const parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const instant = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (
    instant.getUTCFullYear() !== parts.year ||
    instant.getUTCMonth() + 1 !== parts.month ||
    instant.getUTCDate() !== parts.day
  ) {
    return null;
  }
  return parts;
}

function calendarOrdinal(value: string): number | null {
  const parts = calendarParts(value);
  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) : null;
}
