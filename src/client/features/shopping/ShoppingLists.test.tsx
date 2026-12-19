import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixedListId } from '../../../shared/shopping';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { resetLocalDatabase } from '../../test/reset-local-db';
import {
  HOUSEHOLD_ID,
  OWN_LIST_ID,
  offlineRoutes,
  renderShopping,
  seedItem,
  seedList,
} from './shopping-test-kit';

const copy = ptBR.shopping;

/** The names of the lists on screen, in order. */
function listNames(): string[] {
  const lists = screen.getByRole('list', { name: 'Listas' });
  return within(lists)
    .getAllByRole('link')
    .map((link) => link.getAttribute('aria-label') ?? '');
}

const FIRST_RENDER_TIMEOUT_MS = 4_000;

describe('shopping lists screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('COMP-01: shows Mercado and Farmácia after the first sync, then the own lists A-Z', async () => {
    await seedList('Viagem', '0192f0a0-0000-7000-8000-0000000000c2');
    await seedList('Churrasco');
    renderShopping('/compras');

    // The first render of the file also pays for loading the app, which takes over a second on a busy machine.
    await screen.findByRole('link', { name: 'Mercado' }, { timeout: FIRST_RENDER_TIMEOUT_MS });
    await screen.findByRole('link', { name: 'Farmácia' });

    expect(listNames()).toEqual(['Mercado', 'Farmácia', 'Churrasco', 'Viagem']);
    expect(await db.shopping_lists.get(fixedListId(HOUSEHOLD_ID, 'market'))).toBeDefined();
  });

  it('COMP-01: draws each list with the shopping icon, hidden from screen readers', async () => {
    renderShopping('/compras');

    const link = await screen.findByRole(
      'link',
      { name: 'Mercado' },
      { timeout: FIRST_RENDER_TIMEOUT_MS },
    );

    expect(link.parentElement?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('COMP-01: gives no rename or delete button to the fixed lists', async () => {
    await seedList();
    renderShopping('/compras');
    await screen.findByRole('link', { name: 'Mercado' });

    expect(screen.queryByRole('button', { name: copy.renameList('Mercado') })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.deleteList('Farmácia') })).toBeNull();
    expect(screen.getByRole('button', { name: copy.renameList('Churrasco') })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.deleteList('Churrasco') })).toBeTruthy();
  });

  it('COMP-01: shows how many pending items each list has', async () => {
    await seedList();
    await seedItem({ name: 'Carvão' });
    await seedItem({ name: 'Sal', checked_at: '2026-06-02T00:00:00.000Z' });
    renderShopping('/compras');

    const link = await screen.findByRole('link', { name: 'Churrasco' });

    // The items are read apart from the lists, so the count can arrive after the link.
    expect(await within(link).findByText(copy.itemsCount(1))).toBeTruthy();
  });

  it('COMP-01: creates an own list from the + button', async () => {
    const user = userEvent.setup();
    renderShopping('/compras');
    await screen.findByRole('link', { name: 'Mercado' });

    await user.click(screen.getByRole('button', { name: copy.newList }));
    await user.type(screen.getByLabelText(copy.listName), 'Festa');
    await user.click(screen.getByRole('button', { name: copy.createList }));

    expect(await screen.findByRole('link', { name: 'Festa' })).toBeTruthy();
    const queued = await db.outbox.toArray();
    expect(queued.some((entry) => entry.record?.name === 'Festa')).toBe(true);
  });

  it('COMP-01: does not create a list with a blank name', async () => {
    const user = userEvent.setup();
    renderShopping('/compras');
    await screen.findByRole('link', { name: 'Mercado' });

    await user.click(screen.getByRole('button', { name: copy.newList }));
    await user.type(screen.getByLabelText(copy.listName), '   ');
    await user.click(screen.getByRole('button', { name: copy.createList }));

    expect(await db.shopping_lists.count()).toBe(2);
  });

  it('COMP-01: renames an own list', async () => {
    const user = userEvent.setup();
    await seedList('Viagem');
    renderShopping('/compras');

    await user.click(await screen.findByRole('button', { name: copy.renameList('Viagem') }));
    const field = screen.getByLabelText(copy.listName);
    await user.clear(field);
    await user.type(field, 'Praia');
    await user.click(screen.getByRole('button', { name: copy.save }));

    expect(await screen.findByRole('link', { name: 'Praia' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Viagem' })).toBeNull();
  });

  it('COMP-01: asks before deleting an own list and says how many pending items it has', async () => {
    const user = userEvent.setup();
    await seedList('Viagem');
    await seedItem({ name: 'Protetor' });
    await seedItem({ name: 'Toalha' });
    renderShopping('/compras');

    await user.click(await screen.findByRole('button', { name: copy.deleteList('Viagem') }));

    expect(screen.getByText(copy.deleteListQuestion('Viagem', 2))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: copy.cancel }));
    expect(screen.getByRole('link', { name: 'Viagem' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: copy.deleteList('Viagem') }));
    await user.click(screen.getByRole('button', { name: copy.confirmDelete }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Viagem' })).toBeNull());
    expect((await db.shopping_lists.get(OWN_LIST_ID))?.deleted_at).toBeTruthy();
  });

  it('COMP-09: shows and creates lists with no connection at all', async () => {
    const user = userEvent.setup();
    await seedList();
    renderShopping('/compras', offlineRoutes());

    await screen.findByRole('link', { name: 'Churrasco' });
    await user.click(screen.getByRole('button', { name: copy.newList }));
    await user.type(screen.getByLabelText(copy.listName), 'Sem sinal');
    await user.click(screen.getByRole('button', { name: copy.createList }));

    expect(await screen.findByRole('link', { name: 'Sem sinal' })).toBeTruthy();
  });
});
