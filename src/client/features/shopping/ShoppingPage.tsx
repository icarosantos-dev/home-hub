import { EmptyModule } from '../../components/layout/EmptyModule';
import { ptBR } from '../../i18n/pt-BR';

/** Compras: empty until phase 2b. */
export function ShoppingPage() {
  return <EmptyModule title={ptBR.nav.shopping} />;
}
