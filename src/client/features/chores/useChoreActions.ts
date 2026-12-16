import { useRef } from 'react';
import type { Chore } from '../../../shared/chores';
import { formatCalendarDate } from '../../../shared/date';
import { useUndo } from '../../hooks/useUndo';
import { ptBR } from '../../i18n/pt-BR';
import { undoDelete } from '../../lib/db/outbox';
import {
  markDone,
  removeChore,
  undoDone,
  updateChore,
  type ChoreDraft,
  type DoneMark,
} from './chores-data';

/** What the screens of Afazeres can do to a chore, and the undo that is on offer. */
export type ChoreActions = ReturnType<typeof useChoreActions>;

/**
 * How long after a tap on "done" another one is ignored. The list changes under the finger at once, so the second tap
 * of a double tap would otherwise mark the next occurrence, or the chore that moved up.
 */
const DOUBLE_TAP_GUARD_MS = 700;

/** What the toast says after a tap on "done": a chore that repeats also tells when it comes back. */
function doneMessage(mark: DoneMark): string {
  const { done_at: doneAt, due_date: next } = mark.after;
  return doneAt === null && next !== null
    ? ptBR.chores.doneNext(formatCalendarDate(next))
    : ptBR.chores.done;
}

/** What the member can do to the chores of the list, each with its undo (AF-01, AF-04). */
export function useChoreActions(memberId: string) {
  const copy = ptBR.chores;
  const undo = useUndo();
  const lastDoneTap = useRef(Number.NEGATIVE_INFINITY);

  /** Runs an undo and, when it is no longer possible, says so instead of failing silently. */
  async function runUndo(revert: () => Promise<boolean>, tooLate: string) {
    undo.close();
    if (!(await revert())) undo.show({ message: tooLate });
  }

  return {
    undo,
    /** Marks the occurrence on the screen as done. */
    async complete(chore: Chore) {
      const now = new Date();
      if (now.getTime() - lastDoneTap.current < DOUBLE_TAP_GUARD_MS) return;
      lastDoneTap.current = now.getTime();
      const mark = await markDone(chore, memberId, now);
      if (mark === null) return;
      undo.show({
        message: doneMessage(mark),
        undo: () => {
          lastDoneTap.current = Number.NEGATIVE_INFINITY;
          void runUndo(() => undoDone(mark, new Date()), copy.undoDoneTooLate);
        },
      });
    },
    /** Saves the edit of a chore, or says that it is too late for it. */
    async edit(chore: Chore, draft: ChoreDraft) {
      if (!(await updateChore(chore, draft, new Date()))) undo.show({ message: copy.editTooLate });
    },
    /** Deletes a chore. */
    async remove(chore: Chore) {
      const mutationId = await removeChore(chore.id, new Date());
      if (mutationId === null) return;
      undo.show({
        message: copy.deleted,
        undo: () => void runUndo(() => undoDelete(mutationId, new Date()), copy.undoDeleteTooLate),
      });
    },
  };
}
