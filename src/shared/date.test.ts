import { describe, expect, it } from 'vitest';
import { formatCalendarDate, formatDateTimeInTimeZone, todayInTimeZone } from './date';

describe('FIN-01: calendar dates', () => {
  it('gives the day of the household, not of UTC', () => {
    const lateEvening = new Date('2026-03-01T02:30:00.000Z');
    expect(todayInTimeZone(lateEvening, 'America/Sao_Paulo')).toBe('2026-02-28');
    expect(todayInTimeZone(lateEvening, 'UTC')).toBe('2026-03-01');
  });

  it('pads month and day', () => {
    expect(todayInTimeZone(new Date('2026-01-05T12:00:00.000Z'), 'UTC')).toBe('2026-01-05');
  });

  it('shows a date as dd/mm/aaaa (GER-01)', () => {
    expect(formatCalendarDate('2026-02-05')).toBe('05/02/2026');
  });
});

describe('AF-05: when something was done', () => {
  it.each([
    ['2026-03-11T01:30:00.000Z', 'America/Sao_Paulo', '10/03/2026 às 22:30'],
    ['2026-03-11T01:30:00.000Z', 'UTC', '11/03/2026 às 01:30'],
    ['2026-03-10T03:00:00.000Z', 'America/Sao_Paulo', '10/03/2026 às 00:00'],
    ['2027-01-01T02:59:00.000Z', 'America/Sao_Paulo', '31/12/2026 às 23:59'],
  ])('%s in %s is %s', (instant, timeZone, expected) => {
    expect(formatDateTimeInTimeZone(instant, timeZone)).toBe(expected);
  });
});
