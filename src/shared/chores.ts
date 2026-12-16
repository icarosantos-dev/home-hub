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

/** The first and last dates a chore may be due (SEG-02). */
export const MIN_CHORE_DATE = '2000-01-01';
export const MAX_CHORE_DATE = '2100-12-31';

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

/** The columns of a chore that marking it as done may change, and that undoing puts back. */
export type ChoreProgress = Pick<Chore, 'due_date' | 'recurrence' | 'done_at'>;

/**
 * How a chore is left when its current occurrence is done at `doneAt` (AF-02, AF-04). One whose next date would pass
 * the last supported one stops repeating: the server would refuse that date.
 */
export function afterDone(chore: Chore, doneAt: string): ChoreProgress {
  const { due_date: due, recurrence } = chore;
  if (recurrence !== null && due !== null) {
    const next = nextOccurrence(due, recurrence);
    if (next <= MAX_CHORE_DATE) return { due_date: next, recurrence, done_at: null };
  }
  return { due_date: due, recurrence: null, done_at: doneAt };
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

/** How many chores are overdue or due today: the number on the tab and on Início (AF-06). */
export function attentionCount(chores: readonly Chore[], today: string): number {
  return choresToDo(chores).filter((chore) => {
    const status = choreStatus(chore, today);
    return status === 'overdue' || status === 'today';
  }).length;
}

/** The record of one occurrence that was done (docs/04 › chore_completions). */
export interface ChoreCompletion {
  id: string;
  chore_id: string;
  completed_by: string;
  completed_at: string;
  /** Set while the completion is taken back; it then does not count. */
  undone_at: string | null;
  deleted_at?: string | null;
}

/** One line of "Feitos". */
export interface DoneEntry {
  id: string;
  /** Null when the chore has not reached this device yet. */
  title: string | null;
  completedBy: string;
  completedAt: string;
}

/**
 * What was done, most recent first (AF-05). Undone completions are left out; the ones of a chore deleted afterwards
 * stay, with the title it had.
 */
export function doneHistory(
  completions: readonly ChoreCompletion[],
  chores: readonly Chore[],
): DoneEntry[] {
  const titles = new Map(chores.map((chore) => [chore.id, chore.title]));
  return completions
    .filter((each) => (each.undone_at ?? null) === null && (each.deleted_at ?? null) === null)
    .sort((a, b) => compareText(b.completed_at, a.completed_at) || compareText(a.id, b.id))
    .map((each) => ({
      id: each.id,
      title: titles.get(each.chore_id) ?? null,
      completedBy: each.completed_by,
      completedAt: each.completed_at,
    }));
}
