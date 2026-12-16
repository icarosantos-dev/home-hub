import { describe, expect, it } from 'vitest';
import { nextOccurrence, type Recurrence } from './recurrence';

/** The dates reached by marking the chore done several times in a row. */
function steps(start: string, recurrence: Recurrence, count: number): string[] {
  const dates: string[] = [];
  let date = start;
  for (let step = 0; step < count; step += 1) {
    date = nextOccurrence(date, recurrence);
    dates.push(date);
  }
  return dates;
}

describe('AF-02: the next occurrence of a chore', () => {
  it.each<[string, Recurrence, string]>([
    ['2026-03-10', 'daily', '2026-03-11'],
    ['2026-02-28', 'daily', '2026-03-01'],
    ['2028-02-28', 'daily', '2028-02-29'],
    ['2026-12-31', 'daily', '2027-01-01'],
    ['2026-03-10', 'weekly', '2026-03-17'],
    ['2026-03-28', 'weekly', '2026-04-04'],
    ['2026-12-28', 'weekly', '2027-01-04'],
    ['2026-03-10', 'monthly', '2026-04-10'],
    ['2026-12-15', 'monthly', '2027-01-15'],
    ['2026-03-31', 'monthly', '2026-04-30'],
    ['2028-01-31', 'monthly', '2028-02-29'],
    ['2026-11-30', 'monthly', '2026-12-30'],
    ['2026-03-10', 'yearly', '2027-03-10'],
    ['2028-02-29', 'yearly', '2029-02-28'],
    ['2027-02-28', 'yearly', '2028-02-28'],
  ])('%s, %s → %s', (due, recurrence, expected) => {
    expect(nextOccurrence(due, recurrence)).toBe(expected);
  });

  it('a short month shortens the day, and the following months keep the shorter day', () => {
    expect(steps('2026-01-31', 'monthly', 3)).toEqual(['2026-02-28', '2026-03-28', '2026-04-28']);
  });

  it('a yearly chore of the 29th of February stays on the 28th from then on', () => {
    expect(steps('2028-02-29', 'yearly', 4)).toEqual([
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-28',
    ]);
  });
});
