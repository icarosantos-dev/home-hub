import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ME_REPLY, mockApi, type MockReply } from '../test/mock-api';
import { App } from './App';

const SAMPLE_PHRASE = 'frase-de-exemplo';
const NEW_PHRASE = 'nova-frase-bem-longa';

/** Renders the app at a route, as the browser router would. */
function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** A `/api/me` answer for a member, optionally with a temporary password or another theme. */
function meReply(overrides: { mustChangePassword?: boolean; themeId?: string } = {}): MockReply {
  return {
    status: 200,
    body: {
      ...ME_REPLY,
      user: {
        ...ME_REPLY.user,
        mustChangePassword: overrides.mustChangePassword ?? false,
        theme: { themeId: overrides.themeId ?? 'tema-a' },
      },
    },
  };
}

/** Fills the login form and submits it. */
async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('E-mail'), 'membro-a@example.com');
  await user.type(screen.getByLabelText('Senha'), SAMPLE_PHRASE);
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('GER-06: the login screen shows the configured app name as the heading', async () => {
    mockApi({ 'GET /api/me': { status: 401 } });
    renderApp();

    expect(await screen.findByRole('heading', { level: 1, name: 'Casa' })).toBeTruthy();
  });

  it('AUTH-01: without a session the login form asks for e-mail and a hidden password', async () => {
    mockApi({ 'GET /api/me': { status: 401 } });
    renderApp();

    const email = await screen.findByLabelText('E-mail');
    const password = screen.getByLabelText('Senha');

    expect(email.getAttribute('type')).toBe('email');
    expect(email.getAttribute('autocomplete')).toBe('username');
    expect(password.getAttribute('type')).toBe('password');
    expect(password.getAttribute('autocomplete')).toBe('current-password');
  });

  it('AUTH-01: wrong credentials show one generic message and keep the form', async () => {
    mockApi({
      'GET /api/me': { status: 401 },
      'POST /api/auth/login': { status: 401, body: { error: { code: 'INVALID_CREDENTIALS' } } },
    });
    const user = userEvent.setup();
    renderApp();

    await signIn(user);

    expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos.');
    expect(screen.getByLabelText('E-mail')).toBeTruthy();
  });

  it('SEG-05: a rate-limited answer asks the person to wait', async () => {
    mockApi({ 'GET /api/me': { status: 401 }, 'POST /api/auth/login': { status: 429 } });
    const user = userEvent.setup();
    renderApp();

    await signIn(user);

    expect((await screen.findByRole('alert')).textContent).toContain('Aguarde');
  });

  it('AUTH-01: a successful login opens Início with the four-tab navigation', async () => {
    let signedIn = false;
    mockApi({
      'GET /api/me': () => (signedIn ? meReply() : { status: 401 }),
      'POST /api/auth/login': () => {
        signedIn = true;
        return { status: 200, body: { mustChangePassword: false } };
      },
    });
    const user = userEvent.setup();
    renderApp();

    await signIn(user);

    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    const labels = Array.from(nav.querySelectorAll('a'), (link) => link.textContent);
    expect(labels).toEqual(['Início', 'Finanças', 'Compras', 'Afazeres']);
    expect(screen.getByRole('link', { name: 'Início' }).getAttribute('aria-current')).toBe('page');
  });

  it('TEMA-01: the member theme from the server is applied to the page', async () => {
    mockApi({ 'GET /api/me': meReply({ themeId: 'tema-b' }) });
    renderApp();

    await screen.findByRole('navigation', { name: 'Principal' });

    expect(document.documentElement.dataset.theme).toBe('tema-b');
  });

  it('AUTH-04: each tab opens its own empty module page', async () => {
    mockApi({ 'GET /api/me': meReply() });
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('link', { name: 'Finanças' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Finanças' })).toBeTruthy();

    await user.click(screen.getByRole('link', { name: 'Compras' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Compras' })).toBeTruthy();

    await user.click(screen.getByRole('link', { name: 'Afazeres' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Afazeres' })).toBeTruthy();
  });

  it('AUTH-05: with a temporary password only the change-password screen is shown, without navigation', async () => {
    mockApi({ 'GET /api/me': meReply({ mustChangePassword: true }) });
    renderApp();

    expect(await screen.findByRole('heading', { name: 'Crie sua senha' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Principal' })).toBeNull();
  });

  it('AUTH-05: a short or mismatched new password is refused on the screen, with no request', async () => {
    const spy = mockApi({ 'GET /api/me': meReply({ mustChangePassword: true }) });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('heading', { name: 'Crie sua senha' });

    await user.type(screen.getByLabelText('Senha atual (temporária)'), SAMPLE_PHRASE);
    await user.type(screen.getByLabelText('Nova senha'), 'curta');
    await user.type(screen.getByLabelText('Repita a nova senha'), 'curta');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect((await screen.findByRole('alert')).textContent).toContain('12 caracteres');

    await user.clear(screen.getByLabelText('Nova senha'));
    await user.type(screen.getByLabelText('Nova senha'), NEW_PHRASE);
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect((await screen.findByRole('alert')).textContent).toContain('não conferem');

    expect(spy.mock.calls.some(([path]) => path === '/api/me/password')).toBe(false);
  });

  it('AUTH-05: saving a valid new password opens the app', async () => {
    let changed = false;
    mockApi({
      'GET /api/me': () => meReply({ mustChangePassword: !changed }),
      'POST /api/me/password': () => {
        changed = true;
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('heading', { name: 'Crie sua senha' });

    await user.type(screen.getByLabelText('Senha atual (temporária)'), SAMPLE_PHRASE);
    await user.type(screen.getByLabelText('Nova senha'), NEW_PHRASE);
    await user.type(screen.getByLabelText('Repita a nova senha'), NEW_PHRASE);
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));

    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeTruthy();
  });

  it('AUTH-03: Configurações (from the avatar) has the logout button, which returns to the login', async () => {
    let signedIn = true;
    mockApi({
      'GET /api/me': () => (signedIn ? meReply() : { status: 401 }),
      'POST /api/auth/logout': () => {
        signedIn = false;
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('link', { name: 'Configurações' }));
    await user.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(screen.getByLabelText('E-mail')).toBeTruthy());
  });

  it('SEG-08: when the server cannot be reached the app says so and lets the person retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('network'))),
    );
    renderApp();

    expect(await screen.findByText('Sem conexão com o servidor.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});
