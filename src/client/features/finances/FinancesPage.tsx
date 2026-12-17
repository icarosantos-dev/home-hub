import { Link } from 'react-router';
import { hasExistingAccounts } from '../../../shared/accounts';
import type { MeResponse } from '../../../shared/types/me';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { AccountsSection } from './components/AccountsSection';
import { BillsLink } from './components/BillsLink';
import { CardsSection } from './components/CardsSection';
import { ForecastCard } from './components/ForecastCard';
import { MonthSummaryCard } from './components/MonthSummaryCard';
import { TransactionsSection } from './components/TransactionsSection';
import { useAccounts } from './hooks/useAccounts';
import { useCards } from './hooks/useCards';
import { useCategories } from './hooks/useCategories';
import { useStatementView } from './hooks/useStatementView';
import { useTags } from './hooks/useTags';
import { useTransactions } from './hooks/useTransactions';

/** Finanças, once the session is known: the month summary, the accounts, the cards and the statement of the month (FIN-01..10). */
function FinancesScreen({ me }: { me: MeResponse }) {
  const accounts = useAccounts();
  const cards = useCards();
  const categories = useCategories();
  const tags = useTags();
  const transactions = useTransactions();
  const view = useStatementView(me.household.timezone);

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-6 pb-20">
      <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.finances}</h2>
      {hasExistingAccounts(accounts ?? []) && transactions !== undefined && (
        <MonthSummaryCard transactions={transactions} timeZone={me.household.timezone} />
      )}
      <ForecastCard timeZone={me.household.timezone} />
      <BillsLink timeZone={me.household.timezone} />
      <AccountsSection
        accounts={accounts}
        transactions={transactions ?? []}
        me={me}
        onCreated={view.showNew}
      />
      <CardsSection
        cards={cards}
        accounts={accounts ?? []}
        transactions={transactions ?? []}
        me={me}
        onCreated={view.showNew}
      />
      <TransactionsSection
        accounts={accounts ?? []}
        cards={cards ?? []}
        categories={categories ?? []}
        tags={tags ?? []}
        transactions={transactions ?? []}
        me={me}
        view={view}
      />
      <Link to="/financas/relatorios" className="text-accent flex min-h-12 items-center font-bold">
        {ptBR.reports.title}
      </Link>
      <Link to="/financas/recorrentes" className="text-accent flex min-h-12 items-center font-bold">
        {ptBR.recurring.title}
      </Link>
      <Link
        to="/configuracoes/categorias"
        className="text-accent flex min-h-12 items-center font-bold"
      >
        {ptBR.categories.title}
      </Link>
      <Link
        to="/configuracoes/etiquetas"
        className="text-accent flex min-h-12 items-center font-bold"
      >
        {ptBR.tags.title}
      </Link>
    </main>
  );
}

/** The Finanças route, shown only to a signed-in member. */
export function FinancesPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <FinancesScreen me={state.me} />;
}
