import { Link } from 'react-router';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { AccountsSection } from './components/AccountsSection';
import { TransactionsSection } from './components/TransactionsSection';
import { useAccounts } from './hooks/useAccounts';
import { useCategories } from './hooks/useCategories';
import { useTransactions } from './hooks/useTransactions';

/** Finanças: the accounts with their balances, the latest transactions and the way to add one (FIN-01..05). */
export function FinancesPage() {
  const { state } = useAuth();
  const accounts = useAccounts();
  const categories = useCategories();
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
      <TransactionsSection
        accounts={accounts ?? []}
        categories={categories ?? []}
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
