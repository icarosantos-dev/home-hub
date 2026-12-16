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

/** The fields of the form that differ from what it opened with. */
function changedFields(opened: ChoreDraft, draft: ChoreDraft): Partial<ChoreDraft> {
  return {
    ...(draft.title !== opened.title && { title: draft.title }),
    ...((draft.due_date !== opened.due_date || draft.recurrence !== opened.recurrence) && {
      due_date: draft.due_date,
      recurrence: draft.recurrence,
    }),
  };
}

/**
 * Saves what the member changed in the form, and only that: the rest may have moved on while the form was open, like
 * the date of a chore the other phone marked as done (AF-01, AF-04). Returns false, and writes nothing, when the chore
 * was done for good or deleted meanwhile.
 */
export function updateChore(opened: Chore, draft: ChoreDraft, now: Date): Promise<boolean> {
  return db.transaction('rw', [db.chores, db.outbox], async () => {
    const chore = (await db.chores.get(opened.id)) as Chore | undefined;
    if (chore === undefined || chore.deleted_at || chore.done_at) return false;
    const changes = changedFields(opened, draft);
    if (Object.keys(changes).length > 0)
      await saveRecord('chores', { id: opened.id, ...changes }, now);
    return true;
  });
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
  /** What undoing writes over the completion: it is taken back, or the one that already counted returns. */
  completionBefore: Record<string, unknown>;
}

/**
 * What the completion of an occurrence goes back to if the tap is undone. A date can be done twice (it was edited
 * back), and then there is an earlier completion that must survive the undo.
 */
async function completionToRestore(id: string, now: Date): Promise<Record<string, unknown>> {
  const existing = await db.chore_completions.get(id);
  if (existing === undefined || existing.undone_at) return { undone_at: now.toISOString() };
  const { completed_by, completed_at } = existing;
  return { completed_by, completed_at, undone_at: null };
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
    const id = completionId(chore.id, chore.due_date);
    const mark: DoneMark = {
      choreId: chore.id,
      completionId: id,
      before: { due_date: chore.due_date, recurrence: chore.recurrence, done_at: null },
      after: afterDone(chore, doneAt),
      completionBefore: await completionToRestore(id, now),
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
    await saveRecord('chore_completions', { id: mark.completionId, ...mark.completionBefore }, now);
    await saveRecord('chores', { id: mark.choreId, ...mark.before }, now);
    return true;
  });
}
