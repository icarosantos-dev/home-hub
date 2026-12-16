import { nextOccurrence, type Recurrence } from './recurrence';
import { uuidV5 } from './uuid';

/** A household chore as the device and the server know it (docs/04 › chores). */
export interface Chore {
  id: string;
  title: string;
  /** `YYYY-MM-DD`, or null for a chore without a date. */
  due_date: string | null;
  /** Null for a chore that happens once; a chore that repeats always has a date. */
  recurrence: Recurrence | null;
  /** When a chore that does not repeat was done; null while it is still to do. */
  done_at: string | null;
  created_at: string;
  deleted_at?: string | null;
}

/** How a chore stands against today, which decides its highlight (AF-03). */
export type ChoreStatus = 'overdue' | 'today' | 'future' | 'undated';

/** Where a chore stands on the given day (AF-03). */
export function choreStatus(chore: Pick<Chore, 'due_date'>, today: string): ChoreStatus {
  if (chore.due_date === null) return 'undated';
  if (chore.due_date < today) return 'overdue';
  return chore.due_date === today ? 'today' : 'future';
}

/** Sorts after any calendar date, so chores without a date come last. */
const AFTER_EVERY_DATE = '9999';

/** Compares two texts by code unit, which is calendar order for dates and timestamps. */
function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * The chores still to do, in the order of the list (AF-03): by date, which puts the overdue first and then today, and
 * the ones without a date last. Ties go to the oldest, and then to the id so the order never flickers.
 */
export function choresToDo(chores: readonly Chore[]): Chore[] {
  return chores
    .filter((chore) => (chore.deleted_at ?? null) === null && (chore.done_at ?? null) === null)
    .sort(
      (a, b) =>
        compareText(a.due_date ?? AFTER_EVERY_DATE, b.due_date ?? AFTER_EVERY_DATE) ||
        compareText(a.created_at, b.created_at) ||
        compareText(a.id, b.id),
    );
}

/** The two columns of a chore that marking it as done changes, and that undoing puts back. */
export type ChoreProgress = Pick<Chore, 'due_date' | 'done_at'>;

/** How a chore is left when its current occurrence is done at `doneAt` (AF-02, AF-04). */
export function afterDone(chore: Chore, doneAt: string): ChoreProgress {
  if (chore.recurrence === null || chore.due_date === null) {
    return { due_date: chore.due_date, done_at: doneAt };
  }
  return { due_date: nextOccurrence(chore.due_date, chore.recurrence), done_at: null };
}

/** Fixed namespace of the completion ids; changing it would duplicate the history. */
const COMPLETION_NAMESPACE = 'b7a1d3e2-4c69-4f15-9a8b-2e6d0c5f7a94';

/**
 * The id of the completion of one occurrence: the same on every device, so two phones that mark the same chore offline
 * make one record (AF-04).
 */
export function completionId(choreId: string, dueDate: string | null): string {
  return uuidV5(COMPLETION_NAMESPACE, `${choreId}:${dueDate ?? 'once'}`);
}
