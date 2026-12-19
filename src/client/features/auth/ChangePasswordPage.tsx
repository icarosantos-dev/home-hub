import { useState, type FormEvent } from 'react';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../../../shared/schemas/auth';
import { ptBR } from '../../i18n/pt-BR';
import { changePassword } from '../../lib/api/auth';
import { useAuth } from './AuthProvider';

/** Forced screen while the password is temporary: nothing else opens until it is changed (AUTH-05). */
export function ChangePasswordPage() {
  const { reload } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  /** Checks the new password on the device first, so a typo never costs a request. */
  function validate(): string | null {
    if (next.length < MIN_PASSWORD_LENGTH) return ptBR.changePassword.tooShort;
    if (next !== repeat) return ptBR.changePassword.mismatch;
    return null;
  }

  /** Saves the new password and reloads who is signed in, which opens the app. */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = validate();
    if (problem !== null) {
      setError(problem);
      return;
    }
    setSending(true);
    setError(null);
    const outcome = await changePassword(current, next);
    if (outcome.kind === 'ok') {
      await reload();
      return;
    }
    const messages = {
      'wrong-current': ptBR.changePassword.wrongCurrent,
      busy: ptBR.changePassword.busy,
      invalid: ptBR.changePassword.failed,
      offline: ptBR.changePassword.offline,
    };
    setError(messages[outcome.kind]);
    setSending(false);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <div className="bg-surface shadow-card rounded-card p-8">
        <h1 className="font-heading mb-2 text-3xl font-semibold">{ptBR.changePassword.title}</h1>
        <p className="text-muted mb-6 text-sm">{ptBR.changePassword.hint}</p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <PasswordField
            label={ptBR.changePassword.current}
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
          <PasswordField
            label={ptBR.changePassword.next}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
          />
          <PasswordField
            label={ptBR.changePassword.repeat}
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
          />
          {error !== null && (
            <p role="alert" className="text-attention text-sm font-semibold">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={sending}
            className="bg-accent text-on-accent min-h-12 rounded-control px-6 text-base font-bold disabled:opacity-60"
          >
            {ptBR.changePassword.submit}
          </button>
        </form>
      </div>
    </main>
  );
}

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
}

/** A labelled password input with the shared look. */
function PasswordField({ label, value, onChange, autoComplete }: PasswordFieldProps) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <input
        type="password"
        autoComplete={autoComplete}
        required
        maxLength={MAX_PASSWORD_LENGTH}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="border-theme bg-bg min-h-11 rounded-control px-4 text-base font-normal"
      />
    </label>
  );
}
