import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { ME_REPLY, mockApi, type MockReply } from '../../test/mock-api';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const OTHER_MEMBER = { ...ME_REPLY.user, id: 'u2', displayName: 'Membro B', color: '#00796b' };

/** A `/api/me` answer for Membro A with the given changes and a second member who already has a color. */
function meReply(changes: Partial<typeof ME_REPLY.user> = {}): MockReply {
  const user = { ...ME_REPLY.user, ...changes };
  return { status: 200, body: { ...ME_REPLY, user, members: [user, OTHER_MEMBER] } };
}

/** Opens the app on the Settings screen with a signed-in member. */
async function openSettings(routes: Parameters<typeof mockApi>[0]) {
  const spy = mockApi({ 'GET /api/me': meReply(), ...routes });
  render(
    <MemoryRouter initialEntries={['/configuracoes']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Configurações' });
  return spy;
}

/** The JSON bodies sent with PATCH /api/me, in order. */
function patchBodies(spy: ReturnType<typeof mockApi>): unknown[] {
  return spy.mock.calls
    .filter(([url, init]) => String(url) === '/api/me' && init?.method === 'PATCH')
    .map(([, init]) => JSON.parse(String(init?.body)));
}

describe('SettingsPage profile', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('AUTH-04: saves a new display name and shows the saved name', async () => {
    const user = userEvent.setup();
    const spy = await openSettings({
      'PATCH /api/me': meReply({ displayName: 'Nome Novo' }),
    });

    const field = screen.getByLabelText('Nome');
    await user.clear(field);
    await user.type(field, 'Nome Novo');
    await user.click(screen.getByRole('button', { name: 'Salvar nome' }));

    await waitFor(() => expect(patchBodies(spy)).toEqual([{ displayName: 'Nome Novo' }]));
    expect(await screen.findByText('Salvo.')).toBeTruthy();
    expect(screen.getByText('Nome Novo', { selector: 'strong' })).toBeTruthy();
  });

  it('AUTH-04: the save button waits until the name actually changed', async () => {
    await openSettings({});

    expect(
      (screen.getByRole('button', { name: 'Salvar nome' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('AUTH-04, TEMA-03: offers the 8 colors, marks yours and disables the one another member has', async () => {
    await openSettings({});

    const colors = within(
      screen.getByRole('radiogroup', { name: 'Cor de identificação' }),
    ).getAllByRole('radio');
    expect(colors).toHaveLength(8);
    expect(colors.filter((color) => (color as HTMLInputElement).checked)).toHaveLength(1);
    expect((screen.getByRole('radio', { name: 'Verde-água' }) as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole('radio', { name: 'Magenta' }) as HTMLInputElement).checked).toBe(true);
  });

  it('AUTH-04: choosing a free color saves it', async () => {
    const user = userEvent.setup();
    const spy = await openSettings({ 'PATCH /api/me': meReply({ color: '#1565c0' }) });

    await user.click(screen.getByRole('radio', { name: 'Azul' }));

    await waitFor(() => expect(patchBodies(spy)).toEqual([{ color: '#1565c0' }]));
    expect(((await screen.findByRole('radio', { name: 'Azul' })) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('TEMA-01: choosing a theme applies it at once and saves it in the account', async () => {
    const user = userEvent.setup();
    const spy = await openSettings({
      'PATCH /api/me': meReply({ theme: { themeId: 'tema-b' } }),
    });
    expect(document.documentElement.dataset.theme).toBe('tema-a');

    await user.click(screen.getByRole('radio', { name: 'Grafite' }));

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('tema-b'));
    expect(patchBodies(spy)).toEqual([{ theme: { themeId: 'tema-b' } }]);
    expect(localStorage.getItem('home-hub-theme')).toBe('tema-b');
  });

  it('TEMA-01: if the server refuses, the theme goes back to what the account has', async () => {
    const user = userEvent.setup();
    await openSettings({ 'PATCH /api/me': { status: 400 } });

    await user.click(screen.getByRole('radio', { name: 'Grafite' }));

    expect(await screen.findByText('Não foi possível salvar. Tente de novo.')).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('tema-a');
    expect((screen.getByRole('radio', { name: 'Rosa' }) as HTMLInputElement).checked).toBe(true);
  });

  it('AUTH-04: without a connection it says so and changes nothing', async () => {
    const user = userEvent.setup();
    await openSettings({});
    vi.stubGlobal('fetch', () => Promise.reject(new Error('down')));

    await user.click(screen.getByRole('radio', { name: 'Azul' }));

    expect(await screen.findByText('Sem conexão. Conecte-se para salvar.')).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Magenta' }) as HTMLInputElement).checked).toBe(true);
  });
});
