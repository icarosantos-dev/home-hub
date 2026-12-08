import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { EmptyModule } from '../../components/layout/EmptyModule';

/** Início: greets the member; the month summary arrives with the finance phase. */
export function HomePage() {
  const { state } = useAuth();
  const name = state.status === 'authenticated' ? state.me.user.displayName : '';
  return (
    <>
      <p className="font-heading mb-4 text-2xl font-semibold">
        {ptBR.home.greeting} {name}
      </p>
      <EmptyModule title={ptBR.nav.home} />
    </>
  );
}
