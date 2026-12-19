import { useState, type FormEvent } from 'react';
import { MAX_EMAIL_LENGTH, MAX_PASSWORD_LENGTH } from '../../../shared/schemas/auth';
import { ptBR } from '../../i18n/pt-BR';
import { login, type LoginOutcome } from '../../lib/api/auth';
import { Icon } from '../../theme/Icon';
import { useAuth } from './AuthProvider';

const MESSAGES: Record<Exclude<LoginOutcome['kind'], 'ok'>, string> = {
  invalid: ptBR.login.invalid,
  busy: ptBR.login.busy,
  offline: ptBR.login.offline,
};

/** Login screen (AUTH-01): same generic message for every wrong credential. */
export function LoginPage({ appName }: { appName: string }) {
  const { state, reload } = useAuth();
  const blockedPending = state.status === 'anonymous' ? state.blockedPending : undefined;
  const blockedMessage =
    blockedPending === undefined ? null : ptBR.sync.blockedByPending(blockedPending);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  /** Sends the credentials and either opens the app or explains what went wrong. */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError(null);
    const outcome = await login(email, password);
    if (outcome.kind === 'ok') {
      await reload();
    } else {
      setError(MESSAGES[outcome.kind]);
    }
    setSending(false);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <div className="bg-surface shadow-card rounded-card p-8">
        <div className="bg-icon-bg text-accent mb-4 flex size-14 items-center justify-center rounded-pill">
          <Icon name="lock" className="size-7" />
        </div>
        <h1 className="font-heading mb-6 text-3xl font-semibold">{appName}</h1>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {ptBR.login.email}
            <input
              type="email"
              autoComplete="username"
              required
              maxLength={MAX_EMAIL_LENGTH}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="border-theme bg-bg min-h-11 rounded-control px-4 text-base font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {ptBR.login.password}
            <input
              type="password"
              autoComplete="current-password"
              required
              maxLength={MAX_PASSWORD_LENGTH}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="border-theme bg-bg min-h-11 rounded-control px-4 text-base font-normal"
            />
          </label>
          {(error ?? blockedMessage) !== null && (
            <p role="alert" className="text-attention text-sm font-semibold">
              {error ?? blockedMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={sending}
            className="bg-accent text-on-accent min-h-12 rounded-control px-6 text-base font-bold disabled:opacity-60"
          >
            {sending ? ptBR.login.sending : ptBR.login.submit}
          </button>
        </form>
      </div>
    </main>
  );
}
