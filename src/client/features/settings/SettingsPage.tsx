import { ptBR } from '../../i18n/pt-BR';
import { Icon } from '../../theme/Icon';
import { InstallButton } from '../../pwa/InstallButton';
import { useAuth } from '../auth/AuthProvider';

/** Configurações: who is signed in and the logout button (AUTH-03). Profile and theme choice come next. */
export function SettingsPage() {
  const { state, signOut } = useAuth();
  const member = state.status === 'authenticated' ? state.me.user : null;
  return (
    <section className="bg-surface shadow-card rounded-card flex flex-col gap-4 p-6">
      <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.settings}</h2>
      {member !== null && (
        <p className="text-muted text-sm">
          {ptBR.settings.signedInAs} <strong className="text-ink">{member.displayName}</strong>
        </p>
      )}
      <InstallButton />
      <button
        type="button"
        onClick={() => void signOut()}
        className="bg-icon-bg text-accent flex min-h-12 items-center justify-center gap-2 rounded-full px-6 font-bold"
      >
        <Icon name="logout" className="size-5" />
        {ptBR.settings.signOut}
      </button>
    </section>
  );
}
