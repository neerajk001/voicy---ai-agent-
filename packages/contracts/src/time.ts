import { isValidTimeZone } from './agent.js';

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? '0');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

export function parseLocalDate(date: string): { year: number; month: number; day: number } {
  if (!DATE_PATTERN.test(date)) {
    throw new Error('Date must be YYYY-MM-DD');
  }
  const [yearText, monthText, dayText] = date.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error('Invalid calendar date');
  }
  return { year, month, day };
}

export function formatZonedDate(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(
    parts.day,
  ).padStart(2, '0')}`;
}

export function todayInTimeZone(timeZone: string, now = new Date()): string {
  return formatZonedDate(now, timeZone);
}

export function localDateStartUtc(localDate: string, timeZone: string): Date {
  if (!isValidTimeZone(timeZone)) {
    throw new Error('Invalid timezone');
  }
  const { year, month, day } = parseLocalDate(localDate);
  const target = Date.UTC(year, month - 1, day, 0, 0, 0);
  let guess = target;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const parts = zonedParts(new Date(guess), timeZone);
    const actual = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    guess += target - actual;
  }
  const result = new Date(guess);
  if (formatZonedDate(result, timeZone) !== localDate) {
    throw new Error('Local date does not exist in this timezone');
  }
  return result;
}

export function addLocalDays(localDate: string, days: number): string {
  const { year, month, day } = parseLocalDate(localDate);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

export function localDateRangeUtc(localDate: string, timeZone: string): { start: Date; end: Date } {
  return {
    start: localDateStartUtc(localDate, timeZone),
    end: localDateStartUtc(addLocalDays(localDate, 1), timeZone),
  };
}

export function localDateTimeToUtc(localDateTime: string, timeZone: string): Date {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(localDateTime);
  if (!match) {
    throw new Error('Local date time must be YYYY-MM-DDTHH:mm');
  }
  const localDate = match[1] as string;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  if (hour > 23 || minute > 59) {
    throw new Error('Invalid local time');
  }
  const { year, month, day } = parseLocalDate(localDate);
  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  const candidates = new Set<number>();
  // Sample offsets around the requested date to resolve both sides of DST folds.
  for (const sample of [target - 86_400_000, target, target + 86_400_000]) {
    const parts = zonedParts(new Date(sample), timeZone);
    const represented = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    candidates.add(target - (represented - sample));
  }

  const matching = [...candidates]
    .filter((candidate) => {
      const parts = zonedParts(new Date(candidate), timeZone);
      return (
        parts.year === year &&
        parts.month === month &&
        parts.day === day &&
        parts.hour === hour &&
        parts.minute === minute
      );
    })
    .sort((a, b) => a - b);
  if (matching.length === 0) {
    throw new Error('Local date time does not exist in this timezone');
  }
  // When a fall-back repeats a wall time, consistently choose its first occurrence.
  return new Date(matching[0] as number);
}
