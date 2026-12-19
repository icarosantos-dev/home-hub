import { useState } from 'react';
import { Link } from 'react-router';
import type { DoneEntry } from '../../../shared/chores';
import { formatDateTimeInTimeZone } from '../../../shared/date';
import type { MemberView, MeResponse } from '../../../shared/types/me';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { useChoresDownloaded, useDoneHistory } from './useChores';

/** How many lines are shown at first, and added by each "Mostrar mais": years of a daily chore do not render at once. */
const PAGE_SIZE = 50;

interface DoneRowProps {
  entry: DoneEntry;
  members: readonly MemberView[];
  timeZone: string;
}

/** One thing that was done: the chore, and under it who did it and when. */
function DoneRow({ entry, members, timeZone }: DoneRowProps) {
  const copy = ptBR.chores.history;
  const member = members.find((each) => each.id === entry.completedBy);
  return (
    <li className="border-line flex min-h-16 flex-col justify-center border-b px-4 py-3 last:border-b-0">
      <span className="font-semibold break-words">{entry.title ?? copy.unknownChore}</span>
      <span className="text-muted text-sm">
        {member?.displayName ?? copy.unknownMember} ·{' '}
        {formatDateTimeInTimeZone(entry.completedAt, timeZone)}
      </span>
    </li>
  );
}

/** "Feitos", once the session is known: what was done, by whom and when, most recent first (AF-05). */
function DoneScreen({ me }: { me: MeResponse }) {
  const copy = ptBR.chores.history;
  const history = useDoneHistory();
  const downloaded = useChoresDownloaded('chore_completions');
  const [shown, setShown] = useState(PAGE_SIZE);
  return (
    <main className="flex flex-col gap-4">
      <Link to="/afazeres" className="text-link flex min-h-12 items-center self-start font-bold">
        {copy.back}
      </Link>
      <h2 className="font-heading text-2xl font-semibold">{copy.title}</h2>
      {history?.length === 0 && downloaded && <p className="text-muted">{copy.empty}</p>}
      {history !== undefined && history.length > 0 && (
        <ul
          aria-label={copy.list}
          className="bg-surface shadow-card rounded-card flex flex-col overflow-hidden"
        >
          {history.slice(0, shown).map((entry) => (
            <DoneRow
              key={entry.id}
              entry={entry}
              members={me.members}
              timeZone={me.household.timezone}
            />
          ))}
        </ul>
      )}
      {history !== undefined && history.length > shown && (
        <button
          type="button"
          className="text-link min-h-12 font-bold"
          onClick={() => setShown(shown + PAGE_SIZE)}
        >
          {copy.showMore}
        </button>
      )}
    </main>
  );
}

/** The Feitos route, shown only to a signed-in member. */
export function DonePage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <DoneScreen me={state.me} />;
}
