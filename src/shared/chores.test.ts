import { describe, expect, it } from 'vitest';
import {
  afterDone,
  attentionCount,
  choreStatus,
  choresToDo,
  completionId,
  doneHistory,
  type Chore,
  type ChoreCompletion,
} from './chores';

const TODAY = '2026-03-10';
const CHORE = '0192f0a0-0000-7000-8000-000000000001';

/** A chore without a date, with whatever a case changes. */
function chore(id: string, overrides: Partial<Chore> = {}): Chore {
  return {
    id,
    title: id,
    due_date: null,
    recurrence: null,
    done_at: null,
    created_at: '2026-03-01T10:00:00.000Z',
    ...overrides,
  };
}

/** The ids of the list, in the order the screen shows them. */
const listed = (chores: Chore[]) => choresToDo(chores).map((each) => each.id);

describe('AF-03: the order of the list', () => {
  it('goes overdue, today, future by date, and the ones without a date last', () => {
    const rows = [
      chore('undated'),
      chore('next-month', { due_date: '2026-04-01' }),
      chore('today', { due_date: TODAY }),
      chore('long-overdue', { due_date: '2026-02-01' }),
      chore('tomorrow', { due_date: '2026-03-11' }),
      chore('yesterday', { due_date: '2026-03-09' }),
    ];
    expect(listed(rows)).toEqual([
      'long-overdue',
      'yesterday',
      'today',
      'tomorrow',
      'next-month',
      'undated',
    ]);
  });

  it('puts the ones without a date oldest first', () => {
    const rows = [
      chore('newer', { created_at: '2026-03-05T10:00:00.000Z' }),
      chore('older', { created_at: '2026-03-02T10:00:00.000Z' }),
    ];
    expect(listed(rows)).toEqual(['older', 'newer']);
  });

  it('breaks a tie of date by age, and of age by id, whatever the input order', () => {
    const old = { due_date: TODAY, created_at: '2026-03-02T10:00:00.000Z' };
    const rows = [
      chore('c', { due_date: TODAY, created_at: '2026-03-05T10:00:00.000Z' }),
      chore('b', old),
      chore('a', old),
    ];
    expect(listed(rows)).toEqual(['a', 'b', 'c']);
    expect(listed([...rows].reverse())).toEqual(['a', 'b', 'c']);
  });

  it('AF-04: leaves out what was done for good', () => {
    expect(listed([chore('done', { done_at: '2026-03-09T10:00:00.000Z' })])).toEqual([]);
  });

  it('AF-01: leaves out what was deleted', () => {
    expect(listed([chore('gone', { deleted_at: '2026-03-09T10:00:00.000Z' })])).toEqual([]);
  });

  it('keeps a row that arrived without the optional columns', () => {
    const bare = { id: 'bare', title: 'bare', created_at: '2026-03-01T10:00:00.000Z' } as Chore;
    expect(listed([bare])).toEqual(['bare']);
  });

  it('does not reorder the list it was given', () => {
    const rows = [chore('b', { due_date: '2026-04-01' }), chore('a', { due_date: TODAY })];
    choresToDo(rows);
    expect(rows.map((each) => each.id)).toEqual(['b', 'a']);
  });
});

describe('AF-03: the highlight of a chore', () => {
  it.each([
    ['2026-03-09', 'overdue'],
    ['2025-12-31', 'overdue'],
    ['2026-03-10', 'today'],
    ['2026-03-11', 'future'],
    [null, 'undated'],
  ])('due %s is %s', (due, expected) => {
    expect(choreStatus({ due_date: due }, TODAY)).toBe(expected);
  });
});

describe('AF-04: what marking a chore as done leaves behind', () => {
  const at = '2026-03-10T15:00:00.000Z';

  it('a chore that does not repeat is done for good and keeps its date', () => {
    expect(afterDone(chore(CHORE, { due_date: TODAY }), at)).toEqual({
      due_date: TODAY,
      recurrence: null,
      done_at: at,
    });
    expect(afterDone(chore(CHORE), at)).toEqual({ due_date: null, recurrence: null, done_at: at });
  });

  it('a chore that repeats moves to its next date and stays open', () => {
    expect(afterDone(chore(CHORE, { due_date: TODAY, recurrence: 'weekly' }), at)).toEqual({
      due_date: '2026-03-17',
      recurrence: 'weekly',
      done_at: null,
    });
  });

  it('AF-02: the next date counts from the due date, not from the day it was done', () => {
    expect(afterDone(chore(CHORE, { due_date: '2026-03-01', recurrence: 'daily' }), at)).toEqual({
      due_date: '2026-03-02',
      recurrence: 'daily',
      done_at: null,
    });
  });

  it('SEG-02: the repetition ends when the next date would pass the last one the server accepts', () => {
    expect(afterDone(chore(CHORE, { due_date: '2100-06-01', recurrence: 'yearly' }), at)).toEqual({
      due_date: '2100-06-01',
      recurrence: null,
      done_at: at,
    });
    expect(afterDone(chore(CHORE, { due_date: '2100-12-30', recurrence: 'daily' }), at)).toEqual({
      due_date: '2100-12-31',
      recurrence: 'daily',
      done_at: null,
    });
  });
});

describe('AF-04: the id of a completion', () => {
  it('is the same for the same chore and occurrence, on any phone', () => {
    expect(completionId(CHORE, TODAY)).toBe(completionId(CHORE, TODAY));
    expect(completionId(CHORE, TODAY)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
  });

  it('changes with the occurrence and with the chore', () => {
    expect(completionId(CHORE, TODAY)).not.toBe(completionId(CHORE, '2026-03-11'));
    expect(completionId(CHORE, TODAY)).not.toBe(completionId(CHORE, null));
    expect(completionId(CHORE, TODAY)).not.toBe(
      completionId('0192f0a0-0000-7000-8000-000000000002', TODAY),
    );
  });

  it('never changes between versions of the app, or the history would duplicate', () => {
    expect(completionId(CHORE, null)).toBe('ec22002c-6fdf-5696-a552-0693f96c12d0');
  });
});

describe('AF-06: how many chores ask for attention', () => {
  it('counts the overdue ones and the ones for today', () => {
    const rows = [
      chore('overdue', { due_date: '2026-03-09' }),
      chore('long-overdue', { due_date: '2025-01-01', recurrence: 'yearly' }),
      chore('today', { due_date: TODAY }),
      chore('tomorrow', { due_date: '2026-03-11' }),
      chore('undated'),
    ];
    expect(attentionCount(rows, TODAY)).toBe(3);
  });

  it.each<[string, Partial<Chore>]>([
    ['done', { done_at: '2026-03-10T10:00:00.000Z' }],
    ['deleted', { deleted_at: '2026-03-10T10:00:00.000Z' }],
  ])('leaves out one that was %s', (_how, overrides) => {
    expect(attentionCount([chore('a', { due_date: TODAY, ...overrides })], TODAY)).toBe(0);
  });

  it('is zero without chores', () => {
    expect(attentionCount([], TODAY)).toBe(0);
  });
});

describe('AF-05: the history of what was done', () => {
  /** A completion that counts, with whatever a case changes. */
  function completion(id: string, overrides: Partial<ChoreCompletion> = {}): ChoreCompletion {
    return {
      id,
      chore_id: 'plants',
      completed_by: 'u1',
      completed_at: '2026-03-10T15:00:00.000Z',
      undone_at: null,
      ...overrides,
    };
  }
  const plants = [chore('plants', { title: 'Regar as plantas' })];
  /** The ids of the history, in the order it is shown. */
  const history = (rows: ChoreCompletion[]) => doneHistory(rows, plants).map((each) => each.id);

  it('says what was done, by whom and when', () => {
    expect(doneHistory([completion('a')], plants)).toEqual([
      {
        id: 'a',
        title: 'Regar as plantas',
        completedBy: 'u1',
        completedAt: '2026-03-10T15:00:00.000Z',
      },
    ]);
  });

  it('puts the most recent first', () => {
    const rows = [
      completion('old', { completed_at: '2026-03-01T15:00:00.000Z' }),
      completion('new', { completed_at: '2026-03-10T15:00:00.000Z' }),
      completion('middle', { completed_at: '2026-03-05T15:00:00.000Z' }),
    ];
    expect(history(rows)).toEqual(['new', 'middle', 'old']);
  });

  it('breaks a tie by id, whatever the input order', () => {
    const rows = [completion('b'), completion('c'), completion('a')];
    expect(history(rows)).toEqual(['a', 'b', 'c']);
    expect(history([...rows].reverse())).toEqual(['a', 'b', 'c']);
  });

  it.each<[string, Partial<ChoreCompletion>]>([
    ['undone', { undone_at: '2026-03-10T15:00:03.000Z' }],
    ['deleted', { deleted_at: '2026-03-10T15:00:03.000Z' }],
  ])('leaves out a completion that was %s', (_how, overrides) => {
    expect(history([completion('a', overrides)])).toEqual([]);
  });

  it('keeps one that arrived without the optional columns', () => {
    const bare = {
      id: 'bare',
      chore_id: 'plants',
      completed_by: 'u1',
      completed_at: '2026-03-10T15:00:00.000Z',
    } as ChoreCompletion;
    expect(history([bare])).toEqual(['bare']);
  });

  it('keeps what was done of a chore that was deleted afterwards', () => {
    const gone = [chore('plants', { title: 'Regar', deleted_at: '2026-03-11T10:00:00.000Z' })];
    expect(doneHistory([completion('a')], gone)[0]?.title).toBe('Regar');
  });

  it('has no title for a completion that reached the device before its chore', () => {
    expect(doneHistory([completion('a', { chore_id: 'unknown' })], plants)[0]?.title).toBeNull();
  });
});
