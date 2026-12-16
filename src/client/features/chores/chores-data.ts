import { afterDone, completionId, type Chore, type ChoreProgress } from '../../../shared/chores';
import { db } from '../../lib/db/database';
import { newId } from '../../lib/db/new-id';
import { deleteRecord, saveRecord } from '../../lib/db/outbox';

/** What the member chooses in the form of a chore (AF-01). */
export type ChoreDraft = Pick<Chore, 'title' | 'due_date' | 'recurrence'>;

/** Creates a chore that is still to do (AF-01). */
export async function createChore(draft: ChoreDraft, now: Date): Promise<void> {
  await saveRecord('chores', { id: newId(now), ...draft, done_at: null }, now);
}

/** Saves the edited title, date and repetition of a chore (AF-01). */
export async function updateChore(id: string, draft: ChoreDraft, now: Date): Promise<void> {
  await saveRecord('chores', { id, ...draft }, now);
}

/** Deletes a chore, held for the undo window. Returns the id to undo it with, or null if it is already gone. */
export function removeChore(id: string, now: Date): Promise<string | null> {
  return deleteRecord('chores', id, now);
}

/** What one tap on "done" wrote, which is what undoing it needs. */
export interface DoneMark {
  choreId: string;
  completionId: string;
  before: ChoreProgress;
  after: ChoreProgress;
}

/**
 * Marks the occurrence the member saw as done: the completion and the chore change together (AF-04). Returns null, and
 * writes nothing, when the chore is gone or is no longer on that occurrence (a second tap, or the other phone first).
 */
export function markDone(
  seen: Pick<Chore, 'id' | 'due_date'>,
  memberId: string,
  now: Date,
): Promise<DoneMark | null> {
  return db.transaction('rw', [db.chores, db.chore_completions, db.outbox], async () => {
    const chore = (await db.chores.get(seen.id)) as Chore | undefined;
    if (chore === undefined || chore.deleted_at || chore.done_at) return null;
    if (chore.due_date !== seen.due_date) return null;
    const doneAt = now.toISOString();
    const mark: DoneMark = {
      choreId: chore.id,
      completionId: completionId(chore.id, chore.due_date),
      before: { due_date: chore.due_date, done_at: null },
      after: afterDone(chore, doneAt),
    };
    const completion = {
      id: mark.completionId,
      chore_id: chore.id,
      completed_by: memberId,
      completed_at: doneAt,
      due_date: chore.due_date,
      undone_at: null,
    };
    await saveRecord('chore_completions', completion, now);
    await saveRecord('chores', { id: chore.id, ...mark.after }, now);
    return mark;
  });
}

/**
 * Undoes a tap on "done": the completion is kept as undone and the chore goes back to where it was (AF-04). Returns
 * false, and writes nothing, when the chore was deleted or its date changed since, which undoing would overwrite.
 */
export function undoDone(mark: DoneMark, now: Date): Promise<boolean> {
  return db.transaction('rw', [db.chores, db.chore_completions, db.outbox], async () => {
    const chore = (await db.chores.get(mark.choreId)) as Chore | undefined;
    if (chore === undefined || chore.deleted_at) return false;
    if (chore.due_date !== mark.after.due_date || chore.done_at !== mark.after.done_at) {
      return false;
    }
    await saveRecord(
      'chore_completions',
      { id: mark.completionId, undone_at: now.toISOString() },
      now,
    );
    await saveRecord('chores', { id: mark.choreId, ...mark.before }, now);
    return true;
  });
}
