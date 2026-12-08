import { ptBR } from '../../i18n/pt-BR';
import { Icon } from '../../theme/Icon';
import { InstallButton } from '../../pwa/InstallButton';
import { useAuth } from '../auth/AuthProvider';
import { ColorPicker } from './ColorPicker';
import { NameField } from './NameField';
import { ThemePicker } from './ThemePicker';
import { useProfileSave } from './useProfileSave';

/** Configurações: profile (name, color, theme), install button and logout (AUTH-03, AUTH-04, TEMA-01). */
export function SettingsPage() {
  const { state, signOut } = useAuth();
  const { save, saving, message } = useProfileSave();
  const me = state.status === 'authenticated' ? state.me : null;
  const member = me?.user ?? null;
  return (
    <section className="bg-surface shadow-card rounded-card flex flex-col gap-4 p-6">
      <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.settings}</h2>
      {member !== null && (
        <p className="text-muted text-sm">
          {ptBR.settings.signedInAs} <strong className="text-ink">{member.displayName}</strong>
        </p>
      )}
      {me !== null && member !== null && (
        <>
          <NameField
            key={member.displayName}
            savedName={member.displayName}
            saving={saving}
            onSave={(displayName) => void save({ displayName })}
          />
          <ColorPicker
            current={member.color}
            takenByOthers={me.members
              .filter((other) => other.id !== member.id)
              .map((other) => other.color)}
            disabled={saving}
            onPick={(color) => void save({ color })}
          />
          <ThemePicker
            currentId={member.theme.themeId ?? ''}
            disabled={saving}
            onPick={(themeId) => void save({ theme: { themeId } })}
          />
          {message !== null && (
            <p
              role={message.kind === 'error' ? 'alert' : 'status'}
              className={`text-sm font-semibold ${message.kind === 'error' ? 'text-attention' : 'text-success'}`}
            >
              {message.text}
            </p>
          )}
        </>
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
