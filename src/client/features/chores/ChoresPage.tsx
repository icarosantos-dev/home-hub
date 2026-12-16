import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Chore } from '../../../shared/chores';
import { formatCalendarDate } from '../../../shared/date';
import type { MeResponse } from '../../../shared/types/me';
import { Fab } from '../../components/ui/Fab';
import { UndoToast } from '../../components/ui/UndoToast';
import { useToday } from '../../hooks/useToday';
import { useUndo } from '../../hooks/useUndo';
import { ptBR } from '../../i18n/pt-BR';
import { undoDelete } from '../../lib/db/outbox';
import { useAuth } from '../auth/AuthProvider';
import {
  createChore,
  markDone,
  removeChore,
  undoDone,
  updateChore,
  type ChoreDraft,
  type DoneMark,
} from './chores-data';
import { ChoreForm } from './components/ChoreForm';
import { ChoreRow } from './components/ChoreRow';
import { useChoresDownloaded, useChoresToDo } from './useChores';

type Editing = { kind: 'new' } | { kind: 'edit'; chore: Chore } | null;

const NEW_CHORE: ChoreDraft = { title: '', due_date: null, recurrence: null };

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
function useChoreActions(memberId: string) {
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

/** Afazeres, once the session is known: the chores still to do, in one list, with the way to what was done (AF-01..05). */
function ChoresScreen({ me }: { me: MeResponse }) {
  const copy = ptBR.chores;
  const chores = useChoresToDo();
  const today = useToday(me.household.timezone);
  const synced = useChoresDownloaded();
  const [editing, setEditing] = useState<Editing>(null);
  const actions = useChoreActions(me.user.id);
  /** Closes whichever form is open. */
  function close() {
    setEditing(null);
  }

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-4 pb-20">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.chores}</h2>
        <Link to="/afazeres/feitos" className="text-accent flex min-h-12 items-center font-bold">
          {copy.history.title}
        </Link>
      </div>
      {chores?.length === 0 && synced && <p className="text-muted">{copy.empty}</p>}
      {chores !== undefined && chores.length > 0 && (
        <ul aria-label={copy.list} className="flex flex-col gap-3">
          {chores.map((chore) => (
            <ChoreRow
              key={chore.id}
              chore={chore}
              today={today}
              onDone={() => void actions.complete(chore)}
              onEdit={() => setEditing({ kind: 'edit', chore })}
            />
          ))}
        </ul>
      )}
      {editing?.kind === 'new' && (
        <ChoreForm
          heading={copy.newChore}
          submitLabel={copy.create}
          initial={NEW_CHORE}
          onCancel={close}
          onSubmit={(draft) => {
            close();
            void createChore(draft, new Date());
          }}
        />
      )}
      {editing?.kind === 'edit' && (
        <ChoreForm
          heading={copy.editTitle}
          submitLabel={copy.save}
          initial={editing.chore}
          onCancel={close}
          onSubmit={(draft) => {
            close();
            void actions.edit(editing.chore, draft);
          }}
          onDelete={() => {
            close();
            void actions.remove(editing.chore);
          }}
        />
      )}
      <UndoToast offer={actions.undo.offer} onUndo={() => actions.undo.offer?.undo?.()} />
      <Fab label={copy.newChore} onClick={() => setEditing({ kind: 'new' })} />
    </main>
  );
}

/** The Afazeres route, shown only to a signed-in member. */
export function ChoresPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <ChoresScreen me={state.me} />;
}
