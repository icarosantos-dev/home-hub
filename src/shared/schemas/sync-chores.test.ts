import { describe, expect, it } from 'vitest';
import { completionId } from '../chores';
import { mutationSchema, MAX_ITEM_NAME_LENGTH } from './sync';

const MUTATION = '0192f0a0-0000-7000-8000-000000000001';
const CHORE = '0192f0a0-0000-7000-8000-000000000002';
const STAMPS = {
  created_at: '2026-01-01T10:00:00.000Z',
  client_updated_at: '2026-01-01T10:00:00.000Z',
};

/** Whether the server accepts this chore, with whatever a case changes. */
function acceptsChore(overrides: Record<string, unknown>): boolean {
  return mutationSchema.safeParse({
    id: MUTATION,
    table: 'chores',
    op: 'upsert',
    record: { ...STAMPS, id: CHORE, title: 'Regar as plantas', ...overrides },
  }).success;
}

/** Whether the server accepts this completion, with whatever a case changes. */
function acceptsCompletion(overrides: Record<string, unknown>): boolean {
  return mutationSchema.safeParse({
    id: MUTATION,
    table: 'chore_completions',
    op: 'upsert',
    record: {
      ...STAMPS,
      id: completionId(CHORE, '2026-03-10'),
      chore_id: CHORE,
      completed_by: 'u1',
      completed_at: '2026-03-10T15:00:00.000Z',
      due_date: '2026-03-10',
      ...overrides,
    },
  }).success;
}

describe('a chore sent to the server', () => {
  it.each<[string, Record<string, unknown>]>([
    ['only a title', {}],
    ['a date', { due_date: '2026-03-10' }],
    ['a date and a repetition', { due_date: '2026-03-10', recurrence: 'weekly' }],
    ['done, without repetition', { done_at: '2026-03-10T15:00:00.000Z' }],
    ['a title at the limit', { title: 'x'.repeat(MAX_ITEM_NAME_LENGTH) }],
  ])('AF-01: is accepted with %s', (_name, overrides) => {
    expect(acceptsChore(overrides)).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ['no title', { title: undefined }],
    ['a blank title', { title: '   ' }],
    ['a title over the limit', { title: 'x'.repeat(MAX_ITEM_NAME_LENGTH + 1) }],
    ['a control character in the title', { title: 'a\u0007b' }],
    ['a date that does not exist', { due_date: '2026-02-30' }],
    ['a date before the supported years', { due_date: '1999-12-31' }],
    ['a date after the supported years', { due_date: '2101-01-01' }],
    ['a repetition it does not know', { due_date: '2026-03-10', recurrence: 'hourly' }],
    ['a column it does not know', { priority: 1 }],
    ['done_at that is not a time', { done_at: 'yesterday' }],
  ])('SEG-02: is refused with %s', (_name, overrides) => {
    expect(acceptsChore(overrides)).toBe(false);
  });

  it('AF-02: is refused with a repetition and no date', () => {
    expect(acceptsChore({ recurrence: 'daily' })).toBe(false);
  });

  it('AF-04: is refused done for good while it repeats', () => {
    expect(
      acceptsChore({
        due_date: '2026-03-10',
        recurrence: 'daily',
        done_at: '2026-03-10T15:00:00.000Z',
      }),
    ).toBe(false);
  });
});

describe('a completion sent to the server', () => {
  it('AF-04: is accepted with the id of its chore and occurrence', () => {
    expect(acceptsCompletion({})).toBe(true);
    expect(acceptsCompletion({ due_date: null, id: completionId(CHORE, null) })).toBe(true);
  });

  it('AF-04: is accepted undone', () => {
    expect(acceptsCompletion({ undone_at: '2026-03-10T15:00:03.000Z' })).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ['a random id', { id: MUTATION }],
    ['the id of another occurrence', { id: completionId(CHORE, '2026-03-11') }],
    ['the id of the occurrence without a date', { id: completionId(CHORE, null) }],
  ])('AF-04: is refused with %s, which would fork the history', (_name, overrides) => {
    expect(acceptsCompletion(overrides)).toBe(false);
  });

  it.each<[string, Record<string, unknown>]>([
    ['no member', { completed_by: undefined }],
    ['an empty member', { completed_by: '' }],
    ['no time', { completed_at: undefined }],
    ['a column it does not know', { note: 'x' }],
    [
      'a date after the supported years',
      { due_date: '2101-01-01', id: completionId(CHORE, '2101-01-01') },
    ],
  ])('SEG-02: is refused with %s', (_name, overrides) => {
    expect(acceptsCompletion(overrides)).toBe(false);
  });
});
