export interface ZonedDateTimeResult {
  iso: string | null;
  error: string | null;
  occurrences?: readonly ZonedDateTimeOccurrence[];
}

export interface ZonedDateTimeOccurrence {
  iso: string;
  offset: string;
  label: string;
}

interface DateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function formatter(timeZone: string): Intl.DateTimeFormat | null {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return null;
  }
}

function partsAt(format: Intl.DateTimeFormat, instant: number): DateTimeParts {
  const values = Object.fromEntries(
    format
      .formatToParts(new Date(instant))
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: values['year'],
    month: values['month'],
    day: values['day'],
    hour: values['hour'],
    minute: values['minute'],
  };
}

function sameParts(left: DateTimeParts, right: DateTimeParts): boolean {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute
  );
}

function offsetAt(format: Intl.DateTimeFormat, instant: number): number {
  const local = partsAt(format, instant);
  return (
    Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) -
    Math.floor(instant / 60_000) * 60_000
  );
}

function offsetText(offsetMilliseconds: number): string {
  const totalMinutes = Math.round(offsetMilliseconds / 60_000);
  const sign = totalMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(totalMinutes);
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(
    absolute % 60,
  ).padStart(2, '0')}`;
}

export function isValidIanaTimezone(value: string): boolean {
  return Boolean(value.trim() && formatter(value.trim()));
}

/**
 * Resolves a wall-clock date/time in an IANA zone without assuming the browser zone.
 * A gap has no matching instant; an overlap has two. Both require explicit correction.
 */
export function zonedDateTimeToIso(
  dateValue: string,
  timeValue: string,
  timeZoneValue: string,
  selectedOffset?: string | null,
): ZonedDateTimeResult {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue);
  if (!match || !timeMatch) {
    return { iso: null, error: 'Enter both a valid date and time.' };
  }
  const desired: DateTimeParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(timeMatch[1]),
    minute: Number(timeMatch[2]),
  };
  const wallClockUtc = Date.UTC(
    desired.year,
    desired.month - 1,
    desired.day,
    desired.hour,
    desired.minute,
  );
  if (
    desired.month < 1 ||
    desired.month > 12 ||
    desired.day < 1 ||
    desired.day > 31 ||
    desired.hour > 23 ||
    desired.minute > 59 ||
    new Date(wallClockUtc).getUTCDate() !== desired.day
  ) {
    return { iso: null, error: 'Enter both a valid date and time.' };
  }
  const timeZone = timeZoneValue.trim();
  const format = formatter(timeZone);
  if (!format) {
    return { iso: null, error: 'Enter a valid IANA timezone, such as Asia/Dhaka.' };
  }

  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    offsets.add(offsetAt(format, wallClockUtc + hours * 3_600_000));
  }
  const matches = [...offsets]
    .map((offset) => ({ instant: wallClockUtc - offset, offset }))
    .filter(({ instant }) => sameParts(partsAt(format, instant), desired))
    .sort((left, right) => left.instant - right.instant);

  if (matches.length === 0) {
    return {
      iso: null,
      error: 'This local time does not exist in the selected timezone because of daylight saving.',
    };
  }
  if (matches.length > 1) {
    const occurrences = matches.map(({ offset }) => {
      const offsetValue = offsetText(offset);
      return {
        iso: `${dateValue}T${timeValue}:00${offsetValue}`,
        offset: offsetValue,
        label: `${dateValue} ${timeValue} (UTC${offsetValue})`,
      };
    });
    if (selectedOffset) {
      const selected = occurrences.find((occurrence) => occurrence.offset === selectedOffset);
      if (selected) return { iso: selected.iso, error: null };
    }
    return {
      iso: null,
      error:
        'This local time is ambiguous because it occurs twice during daylight saving. Choose which offset applies.',
      occurrences,
    };
  }
  return {
    iso: `${dateValue}T${timeValue}:00${offsetText(matches[0].offset)}`,
    error: null,
  };
}

/** Formats an instant as a datetime-local value in a specific IANA zone. */
export function instantToZonedLocalValue(value: string | Date, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  const format = formatter(timeZone);
  if (!format || Number.isNaN(date.getTime())) return '';
  const parts = partsAt(format, date.getTime());
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(
    parts.day,
  ).padStart(
    2,
    '0',
  )}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}
