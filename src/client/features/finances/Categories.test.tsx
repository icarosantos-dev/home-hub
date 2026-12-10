import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.categories;

/** Starts the app at a route with a phone that has no signal after the session check. */
function renderAt(path = '/configuracoes/categorias') {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Saves a category directly in the local database, as if it had been synced. */
function seed(overrides: Record<string, unknown> = {}) {
  return db.categories.put({
    id: '0192f0a0-0000-7000-8000-0000000000e1',
    name: 'Mercado',
    kind: 'expense',
    icon: 'market',
    color: '#00796b',
    sort_order: 0,
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

const stored = () => db.categories.toArray();
const editButton = (name: string) => screen.findByRole('button', { name: copy.editCategory(name) });

describe('categories screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['/configuracoes', '/financas'])('FIN-06: is reached from %s', async (from) => {
    renderAt(from);

    await userEvent.click(await screen.findByRole('link', { name: copy.title }));

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
  });

  it('FIN-06: shows expenses first and incomes on the other tab', async () => {
    await seed();
    await seed({ id: '0192f0a0-0000-7000-8000-0000000000e2', name: 'Salário', kind: 'income' });
    renderAt();
    await editButton('Mercado');
    expect(screen.queryByRole('button', { name: copy.editCategory('Salário') })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: copy.kinds.income }));

    await editButton('Salário');
    expect(screen.queryByRole('button', { name: copy.editCategory('Mercado') })).toBeNull();
  });

  it('FIN-06: creates a category of the open tab with an icon and a color, without signal', async () => {
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: copy.kinds.income }));
    await userEvent.click(screen.getByRole('button', { name: copy.newCategory }));
    const form = screen.getByRole('dialog', { name: copy.newCategory });

    await userEvent.type(within(form).getByLabelText(copy.name), '  Freela  ');
    await userEvent.click(within(form).getByRole('radio', { name: copy.icons.salary }));
    await userEvent.click(within(form).getByRole('radio', { name: ptBR.memberColors['#1565c0'] }));
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    await editButton('Freela');
    expect(await stored()).toMatchObject([
      { name: 'Freela', kind: 'income', icon: 'salary', color: '#1565c0', archived_at: null },
    ]);
  });

  it('SEG-02: does not save a blank name', async () => {
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: copy.newCategory }));
    const form = screen.getByRole('dialog', { name: copy.newCategory });

    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidName);
    expect(await stored()).toEqual([]);
  });

  it('FIN-06: renames a category and changes its icon and color', async () => {
    await seed();
    renderAt();
    await userEvent.click(await editButton('Mercado'));
    const form = screen.getByRole('dialog', { name: copy.editTitle });
    expect(
      within(form).getByRole<HTMLInputElement>('radio', { name: copy.icons.market }).checked,
    ).toBe(true);

    await userEvent.clear(within(form).getByLabelText(copy.name));
    await userEvent.type(within(form).getByLabelText(copy.name), 'Feira');
    await userEvent.click(within(form).getByRole('radio', { name: copy.icons.leisure }));
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await editButton('Feira');
    expect(await stored()).toMatchObject([
      { name: 'Feira', icon: 'leisure', color: '#00796b', kind: 'expense' },
    ]);
  });

  it('FIN-06: archives and reactivates, never deleting', async () => {
    await seed();
    renderAt();
    await userEvent.click(await editButton('Mercado'));

    await userEvent.click(screen.getByRole('button', { name: copy.archive }));

    const archived = await screen.findByRole('list', { name: copy.archived });
    expect((await stored())[0]).toMatchObject({ deleted_at: null });
    await userEvent.click(
      within(archived).getByRole('button', { name: copy.unarchive('Mercado') }),
    );
    await editButton('Mercado');
    await waitFor(async () => expect((await stored())[0]?.archived_at).toBeNull());
  });
});
