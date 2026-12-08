import { EmptyModule } from '../../components/layout/EmptyModule';
import { ptBR } from '../../i18n/pt-BR';

/** Finanças: empty until phase 3. */
export function FinancesPage() {
  return <EmptyModule title={ptBR.nav.finances} />;
}
