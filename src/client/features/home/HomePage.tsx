import { Link } from 'react-router';
import { hasExistingAccounts } from '../../../shared/accounts';
import { pendingCount } from '../../../shared/shopping';
import type { MeResponse } from '../../../shared/types/me';
import { useFirstSyncDone } from '../../hooks/useFirstSyncDone';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { useAttentionCount, useChoresDownloaded } from '../chores/useChores';
import { BillsLink } from '../finances/components/BillsLink';
import { ForecastCard } from '../finances/components/ForecastCard';
import { MonthSummaryCard } from '../finances/components/MonthSummaryCard';
import { useAccounts } from '../finances/hooks/useAccounts';
import { useTransactions } from '../finances/hooks/useTransactions';
import { useAllItems, useLists } from '../shopping/hooks/useShopping';

/** The month summary with the way to Finanças, or the invitation to create the first account. */
function FinancesBlock({ timeZone }: { timeZone: string }) {
  const accounts = useAccounts();
  const transactions = useTransactions();
  const synced = useFirstSyncDone();
  // Nothing until the local database answers, so the invitation does not flash at someone who has accounts.
  if (accounts === undefined || transactions === undefined) return null;
  if (!hasExistingAccounts(accounts)) {
    if (!synced) return null;
    return (
      <Link to="/financas" className="text-accent flex min-h-12 items-center font-bold">
        {ptBR.home.firstAccount}
      </Link>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <MonthSummaryCard transactions={transactions} timeZone={timeZone} />
      <ForecastCard timeZone={timeZone} />
      <BillsLink timeZone={timeZone} />
      <Link to="/financas" className="text-accent flex min-h-12 items-center self-end font-bold">
        {ptBR.home.seeFinances}
      </Link>
    </div>
  );
}

/** How many items are waiting in the shopping lists, as the way to them. */
function ShoppingBlock() {
  const lists = useLists();
  const items = useAllItems();
  const synced = useFirstSyncDone();
  if (lists === undefined || items === undefined) return null;
  const waiting = pendingCount(
    items,
    lists.map((list) => list.id),
  );
  if (waiting === 0 && !synced) return null;
  return (
    <Link
      to="/compras"
      className="bg-surface shadow-card rounded-card flex min-h-16 flex-col justify-center px-5 py-3"
    >
      <span className="font-heading text-lg font-semibold">{ptBR.home.shopping}</span>
      <span className="text-muted text-sm">{ptBR.home.toBuy(waiting)}</span>
    </Link>
  );
}

/** How many chores are overdue or due today, as the way to them (AF-06). */
function ChoresBlock({ timeZone }: { timeZone: string }) {
  const waiting = useAttentionCount(timeZone);
  const downloaded = useChoresDownloaded();
  if (waiting === undefined || (waiting === 0 && !downloaded)) return null;
  const summary = ptBR.chores.attention(waiting);
  return (
    <Link
      to="/afazeres"
      aria-label={`${ptBR.nav.chores} ${summary}`}
      className="bg-surface shadow-card rounded-card flex min-h-16 flex-col justify-center px-5 py-3"
    >
      <span className="font-heading text-lg font-semibold">{ptBR.nav.chores}</span>
      <span className="text-muted text-sm">{summary}</span>
    </Link>
  );
}

/** Início, once the session is known: the month in money, what is waiting to be bought and what is due (FIN-10, AF-06). */
function HomeScreen({ me }: { me: MeResponse }) {
  return (
    <main className="flex flex-col gap-4">
      <h2 className="font-heading text-2xl font-semibold">
        {ptBR.home.greeting} {me.user.displayName}
      </h2>
      <FinancesBlock timeZone={me.household.timezone} />
      <ShoppingBlock />
      <ChoresBlock timeZone={me.household.timezone} />
    </main>
  );
}

/** The Início route, shown only to a signed-in member. */
export function HomePage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <HomeScreen me={state.me} />;
}
