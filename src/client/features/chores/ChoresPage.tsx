import { useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import type { Chore } from '../../../shared/chores';
import type { MeResponse } from '../../../shared/types/me';
import { Fab } from '../../components/ui/Fab';
import { useToday } from '../../hooks/useToday';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { createChore, type ChoreDraft } from './chores-data';
import type { ChoreActions } from './useChoreActions';
import { ChoreForm } from './components/ChoreForm';
import { ChoreRow } from './components/ChoreRow';
import { useChoresDownloaded, useChoresToDo } from './useChores';

type Editing = { kind: 'new' } | { kind: 'edit'; chore: Chore } | null;

const NEW_CHORE: ChoreDraft = { title: '', due_date: null, recurrence: null };

/** Afazeres, once the session is known: the chores still to do, in one list, with the way to what was done (AF-01..05). */
function ChoresScreen({ me }: { me: MeResponse }) {
  const copy = ptBR.chores;
  const chores = useChoresToDo();
  const today = useToday(me.household.timezone);
  const synced = useChoresDownloaded();
  const [editing, setEditing] = useState<Editing>(null);
  const actions = useOutletContext<ChoreActions>();
  /** Closes whichever form is open. */
  function close() {
    setEditing(null);
  }

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-4 pb-20">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.chores}</h2>
        <Link to="/afazeres/feitos" className="text-link flex min-h-12 items-center font-bold">
          {copy.history.title}
        </Link>
      </div>
      {chores?.length === 0 && synced && <p className="text-muted">{copy.empty}</p>}
      {chores !== undefined && chores.length > 0 && (
        <ul
          aria-label={copy.list}
          className="bg-surface shadow-card rounded-card flex flex-col overflow-hidden"
        >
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
