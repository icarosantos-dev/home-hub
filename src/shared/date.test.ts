import { describe, expect, it } from 'vitest';
import { formatCalendarDate, todayInTimeZone } from './date';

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
