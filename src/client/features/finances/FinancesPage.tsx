import { Link } from 'react-router';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { AccountsSection } from './components/AccountsSection';
import { CardsSection } from './components/CardsSection';
import { TransactionsSection } from './components/TransactionsSection';
import { useAccounts } from './hooks/useAccounts';
import { useCards } from './hooks/useCards';
import { useCategories } from './hooks/useCategories';
import { useTags } from './hooks/useTags';
import { useTransactions } from './hooks/useTransactions';

/** Finanças: the accounts with their balances, the latest transactions and the way to add one (FIN-01..05). */
export function FinancesPage() {
  const { state } = useAuth();
  const accounts = useAccounts();
  const cards = useCards();
  const categories = useCategories();
  const tags = useTags();
  const transactions = useTransactions();
  if (state.status !== 'authenticated') return null;
  const { me } = state;

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-6 pb-20">
      <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.finances}</h2>
      <AccountsSection
        accounts={accounts}
        transactions={transactions ?? []}
        timeZone={me.household.timezone}
      />
      <CardsSection
        cards={cards}
        accounts={accounts ?? []}
        transactions={transactions ?? []}
        me={me}
      />
      <TransactionsSection
        accounts={accounts ?? []}
        cards={cards ?? []}
        categories={categories ?? []}
        tags={tags ?? []}
        transactions={transactions ?? []}
        me={me}
      />
      <Link
        to="/configuracoes/categorias"
        className="text-accent flex min-h-12 items-center font-bold"
      >
        {ptBR.categories.title}
      </Link>
    </main>
  );
}
