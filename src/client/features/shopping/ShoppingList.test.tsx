import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { resetLocalDatabase } from '../../test/reset-local-db';
import {
  MEMBER_ID,
  OWN_LIST_ID,
  offlineRoutes,
  onlineRoutes,
  renderShopping,
  seedItem,
  seedList,
} from './shopping-test-kit';

const copy = ptBR.shopping;
const LIST_PATH = `/compras/${OWN_LIST_ID}`;
const DAY_MS = 86_400_000;

/** An ISO time `days` days ago, to seed history relative to the real clock the app uses. */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

/** The names of the items on screen, top to bottom. */
function itemNames(): string[] {
  const list = screen.getByRole('list', { name: 'Itens' });
  return within(list)
    .getAllByRole('listitem')
    .map((row) => within(row).getByRole('button', { name: /^Editar / }).textContent ?? '');
}

/** Opens the add form from the floating + button. */
async function openAddForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: copy.addItem }));
}

describe('shopping list screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedList();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('COMP-02: adds an item with name, quantity, unit and note in separate fields', async () => {
    const user = userEvent.setup();
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.type(screen.getByLabelText(copy.itemName), 'Arroz');
    await user.type(screen.getByLabelText(copy.quantity), '2');
    await user.type(screen.getByLabelText(copy.unit), 'cx');
    await user.type(screen.getByLabelText(copy.note), 'integral, marca X');
    await user.click(screen.getByRole('button', { name: copy.add }));

    const row = (await screen.findByRole('button', { name: copy.editItem('Arroz') })).closest('li');
    expect(within(row as HTMLElement).getByText('2 cx')).toBeTruthy();
    expect(within(row as HTMLElement).getByText('integral, marca X')).toBeTruthy();
    expect(await db.shopping_items.toArray()).toMatchObject([
      { name: 'Arroz', quantity: 2, unit: 'cx', note: 'integral, marca X', list_id: OWN_LIST_ID },
    ]);
  });

  it('COMP-02: needs a name, accepts a decimal comma and offers the suggested units', async () => {
    const user = userEvent.setup();
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.click(screen.getByRole('button', { name: copy.add }));
    expect(await db.shopping_items.count()).toBe(0);

    const units = document.querySelectorAll('datalist option');
    expect([...units].map((option) => option.getAttribute('value'))).toEqual([
      'un',
      'kg',
      'g',
      'L',
      'ml',
      'cx',
      'pct',
      'dz',
    ]);

    await user.type(screen.getByLabelText(copy.itemName), 'Queijo');
    await user.type(screen.getByLabelText(copy.quantity), '0,5');
    await user.type(screen.getByLabelText(copy.unit), 'kg');
    await user.click(screen.getByRole('button', { name: copy.add }));

    await screen.findByRole('button', { name: copy.editItem('Queijo') });
    expect((await db.shopping_items.toArray())[0]?.quantity).toBe(0.5);
  });

  it('COMP-03: shows pending items A-Z and bought items struck through at the end', async () => {
    await seedItem({ name: 'Zimbro' });
    await seedItem({ name: 'Cebola', checked_at: daysAgo(1) });
    await seedItem({ name: 'Alho', checked_at: daysAgo(1) });
    await seedItem({ name: 'Arroz' });
    renderShopping(LIST_PATH);
    await screen.findByRole('button', { name: copy.editItem('Arroz') });

    expect(itemNames()).toEqual(['Arroz', 'Zimbro', 'Alho', 'Cebola']);
    const bought = screen.getByRole('button', { name: copy.editItem('Alho') });
    expect(bought.className).toContain('line-through');
    expect(screen.getByRole('button', { name: copy.editItem('Arroz') }).className).not.toContain(
      'line-through',
    );
  });

  it('COMP-04: one tap marks as bought and another unmarks', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Leite' });
    renderShopping(LIST_PATH);

    await user.click(await screen.findByRole('button', { name: copy.markBought('Leite') }));
    await waitFor(async () =>
      expect((await db.shopping_items.toArray())[0]).toMatchObject({ checked_by: MEMBER_ID }),
    );
    expect((await db.shopping_items.toArray())[0]?.checked_at).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: copy.unmark('Leite') }));
    await waitFor(async () =>
      expect((await db.shopping_items.toArray())[0]?.checked_at ?? null).toBeNull(),
    );
  });

  it('COMP-05: clears the bought items, says how many and brings them back with desfazer', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Pão', checked_at: daysAgo(1) });
    await seedItem({ name: 'Ovo', checked_at: daysAgo(1) });
    await seedItem({ name: 'Mel' });
    renderShopping(LIST_PATH);

    await user.click(await screen.findByRole('button', { name: copy.clearBought(2) }));

    expect(await screen.findByText(copy.cleared(2))).toBeTruthy();
    await waitFor(() => expect(itemNames()).toEqual(['Mel']));

    await user.click(screen.getByRole('button', { name: copy.undo }));
    await waitFor(() => expect(itemNames()).toEqual(['Mel', 'Ovo', 'Pão']));
  });

  it('COMP-05: hides the clear button when nothing is bought and keeps cleared items as history', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Pão', checked_at: daysAgo(1) });
    renderShopping(LIST_PATH);
    await user.click(await screen.findByRole('button', { name: copy.clearBought(1) }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Limpar comprados/ })).toBeNull(),
    );
    expect(await db.shopping_items.count()).toBe(1);
    expect((await db.shopping_items.toArray())[0]?.cleared_at).toBeTruthy();
  });

  it('COMP-06: suggests names used on this list and fills the last quantity, unit and note', async () => {
    const user = userEvent.setup();
    await seedItem({
      name: 'Arroz',
      quantity: 1,
      unit: 'kg',
      note: 'integral',
      cleared_at: daysAgo(30),
      checked_at: daysAgo(30),
    });
    await seedItem({ name: 'Açúcar', cleared_at: daysAgo(5), checked_at: daysAgo(5) });
    await seedItem({ name: 'Leite', cleared_at: daysAgo(5), checked_at: daysAgo(5) });
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.type(screen.getByLabelText(copy.itemName), 'a');
    const suggestions = screen.getByRole('list', { name: copy.suggestions });
    expect(
      within(suggestions)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Açúcar', 'Arroz']);

    await user.click(within(suggestions).getByRole('button', { name: 'Arroz' }));
    expect((screen.getByLabelText(copy.itemName) as HTMLInputElement).value).toBe('Arroz');
    expect((screen.getByLabelText(copy.quantity) as HTMLInputElement).value).toBe('1');
    expect((screen.getByLabelText(copy.unit) as HTMLInputElement).value).toBe('kg');
    expect((screen.getByLabelText(copy.note) as HTMLInputElement).value).toBe('integral');
  });

  it('COMP-06: suggests nothing from other lists', async () => {
    const user = userEvent.setup();
    await seedList('Outra', '0192f0a0-0000-7000-8000-0000000000c9');
    await seedItem({
      name: 'Arroz',
      list_id: '0192f0a0-0000-7000-8000-0000000000c9',
      cleared_at: daysAgo(3),
      checked_at: daysAgo(3),
    });
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.type(screen.getByLabelText(copy.itemName), 'ar');

    expect(screen.queryByRole('list', { name: copy.suggestions })).toBeNull();
  });

  it('COMP-07: shows the most bought items that are not pending, and one tap adds one', async () => {
    const user = userEvent.setup();
    await seedItem({
      name: 'Café',
      created_at: daysAgo(3),
      cleared_at: daysAgo(3),
      checked_at: daysAgo(3),
      quantity: 1,
      unit: 'kg',
    });
    await seedItem({
      name: 'Café',
      created_at: daysAgo(10),
      cleared_at: daysAgo(10),
      checked_at: daysAgo(10),
    });
    await seedItem({ name: 'Leite', cleared_at: daysAgo(4), checked_at: daysAgo(4) });
    await seedItem({ name: 'Leite' });
    await seedItem({ name: 'Mel', cleared_at: daysAgo(120), checked_at: daysAgo(120) });
    renderShopping(LIST_PATH);

    const area = await screen.findByRole('region', { name: copy.frequentHeading });
    expect(
      within(area)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Café']);

    await user.click(within(area).getByRole('button', { name: copy.frequentAdd('Café') }));

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: copy.frequentHeading })).toBeNull(),
    );
    const pending = (await db.shopping_items.toArray()).filter(
      (item) => item.name === 'Café' && item.cleared_at == null,
    );
    expect(pending).toMatchObject([{ quantity: 1, unit: 'kg' }]);
  });

  it('COMP-08: offers to sum when the pending item has the same unit', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Leite', quantity: 2, unit: 'L' });
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.type(screen.getByLabelText(copy.itemName), 'LEITE');
    await user.type(screen.getByLabelText(copy.quantity), '3');
    await user.type(screen.getByLabelText(copy.unit), 'l');
    await user.click(screen.getByRole('button', { name: copy.add }));

    expect(screen.getByText(copy.duplicateHere('Leite', '2 L'))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: copy.sumTo('5 L') }));

    await waitFor(async () => expect((await db.shopping_items.toArray())[0]?.quantity).toBe(5));
    expect(await db.shopping_items.count()).toBe(1);
  });

  it('COMP-08: only warns when there is no quantity, and adding anyway makes a second item', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Pão' });
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.type(screen.getByLabelText(copy.itemName), 'pao');
    await user.click(screen.getByRole('button', { name: copy.add }));

    expect(screen.getByText(copy.duplicateHere('Pão', ''))).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Somar/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: copy.addAnyway }));

    await waitFor(async () => expect(await db.shopping_items.count()).toBe(2));
  });

  it('COMP-08: cancel adds nothing', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Pão' });
    renderShopping(LIST_PATH);
    await openAddForm(user);
    await user.type(screen.getByLabelText(copy.itemName), 'Pão');
    await user.click(screen.getByRole('button', { name: copy.add }));

    await user.click(screen.getByRole('button', { name: copy.cancel }));

    expect(await db.shopping_items.count()).toBe(1);
  });

  it('COMP-11: tapping an item opens the edit form and saves the changes', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Leite', quantity: 1, unit: 'L' });
    renderShopping(LIST_PATH);

    await user.click(await screen.findByRole('button', { name: copy.editItem('Leite') }));
    const dialog = screen.getByRole('dialog', { name: copy.editTitle });
    const name = within(dialog).getByLabelText(copy.itemName);
    await user.clear(name);
    await user.type(name, 'Café');
    const quantity = within(dialog).getByLabelText(copy.quantity);
    await user.clear(quantity);
    await user.type(quantity, '3');
    await user.click(within(dialog).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editItem('Café') });
    expect((await db.shopping_items.toArray())[0]).toMatchObject({
      name: 'Café',
      name_key: 'cafe',
      quantity: 3,
    });
  });

  it('COMP-11: deletes from the edit form, with desfazer', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Leite' });
    renderShopping(LIST_PATH);

    await user.click(await screen.findByRole('button', { name: copy.editItem('Leite') }));
    await user.click(screen.getByRole('button', { name: copy.deleteItem }));

    expect(await screen.findByText(copy.itemDeleted)).toBeTruthy();
    // The toast can show before the live query has redrawn the list.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.editItem('Leite') })).toBeNull(),
    );
    await user.click(screen.getByRole('button', { name: copy.undo }));
    expect(await screen.findByRole('button', { name: copy.editItem('Leite') })).toBeTruthy();
  });

  it('COMP-11: says so when the delete can no longer be undone, instead of failing silently', async () => {
    const user = userEvent.setup();
    await seedItem({ name: 'Leite' });
    renderShopping(LIST_PATH);
    await user.click(await screen.findByRole('button', { name: copy.editItem('Leite') }));
    await user.click(screen.getByRole('button', { name: copy.deleteItem }));
    await screen.findByText(copy.itemDeleted);

    await db.outbox.clear();
    await user.click(screen.getByRole('button', { name: copy.undo }));

    expect(await screen.findByText(copy.undoTooLate)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.undo })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.editItem('Leite') })).toBeNull();
  });

  it('COMP-02: refuses a name made only of combining marks, which has no comparable key', async () => {
    const user = userEvent.setup();
    renderShopping(LIST_PATH);
    await openAddForm(user);

    await user.type(screen.getByLabelText(copy.itemName), '\u0301');
    await user.click(screen.getByRole('button', { name: copy.add }));

    expect(await db.shopping_items.count()).toBe(0);
  });

  it('COMP-11: dragging an item to the side deletes it, pending or bought', async () => {
    await seedItem({ name: 'Leite' });
    await seedItem({ name: 'Pão', checked_at: daysAgo(1) });
    renderShopping(LIST_PATH);
    const row = (await screen.findByRole('button', { name: copy.editItem('Leite') })).closest(
      'li',
    ) as HTMLElement;

    fireEvent.pointerDown(row, { pointerId: 1, clientX: 300, clientY: 10 });
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 120, clientY: 12 });
    fireEvent.pointerUp(row, { pointerId: 1, clientX: 120, clientY: 12 });

    expect(await screen.findByText(copy.itemDeleted)).toBeTruthy();
    // The toast can show before the live query has redrawn the list.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.editItem('Leite') })).toBeNull(),
    );

    const bought = screen
      .getByRole('button', { name: copy.editItem('Pão') })
      .closest('li') as HTMLElement;
    fireEvent.pointerDown(bought, { pointerId: 2, clientX: 100, clientY: 10 });
    fireEvent.pointerMove(bought, { pointerId: 2, clientX: 280, clientY: 10 });
    fireEvent.pointerUp(bought, { pointerId: 2, clientX: 280, clientY: 10 });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.editItem('Pão') })).toBeNull(),
    );
  });

  it('COMP-11: a short drag or a vertical scroll does not delete', async () => {
    await seedItem({ name: 'Leite' });
    renderShopping(LIST_PATH);
    const row = (await screen.findByRole('button', { name: copy.editItem('Leite') })).closest(
      'li',
    ) as HTMLElement;

    fireEvent.pointerDown(row, { pointerId: 1, clientX: 300, clientY: 10 });
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 270, clientY: 10 });
    fireEvent.pointerUp(row, { pointerId: 1, clientX: 270, clientY: 10 });
    fireEvent.pointerDown(row, { pointerId: 2, clientX: 300, clientY: 10 });
    fireEvent.pointerMove(row, { pointerId: 2, clientX: 100, clientY: 400 });
    fireEvent.pointerUp(row, { pointerId: 2, clientX: 100, clientY: 400 });

    expect(screen.queryByText(copy.itemDeleted)).toBeNull();
    expect(screen.getByRole('button', { name: copy.editItem('Leite') })).toBeTruthy();
  });

  it("COMP-10: pulling the screen down fetches the other member's changes, and so does the refresh button", async () => {
    const user = userEvent.setup();
    const spy = renderShopping(LIST_PATH);
    await screen.findByRole('button', { name: copy.addItem });
    const syncCalls = () =>
      spy.mock.calls.filter(([url]) => String(url).startsWith('/api/sync')).length;
    const before = syncCalls();

    const area = screen.getByTestId('pull-area');
    fireEvent.touchStart(area, { touches: [{ clientX: 100, clientY: 20 }] });
    fireEvent.touchMove(area, { touches: [{ clientX: 100, clientY: 200 }] });
    fireEvent.touchEnd(area);

    await waitFor(() => expect(syncCalls()).toBeGreaterThan(before));
    const afterPull = syncCalls();
    await user.click(screen.getByRole('button', { name: copy.refresh }));
    await waitFor(() => expect(syncCalls()).toBeGreaterThan(afterPull));
  });

  it('COMP-10: a short pull does not sync', async () => {
    const spy = renderShopping(LIST_PATH);
    await screen.findByRole('button', { name: copy.addItem });
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    const before = spy.mock.calls.length;

    const area = screen.getByTestId('pull-area');
    fireEvent.touchStart(area, { touches: [{ clientX: 100, clientY: 20 }] });
    fireEvent.touchMove(area, { touches: [{ clientX: 100, clientY: 40 }] });
    fireEvent.touchEnd(area);

    expect(spy.mock.calls).toHaveLength(before);
  });

  it('COMP-09: a whole trip to the market works with no signal: add, check, clear and undo', async () => {
    const user = userEvent.setup();
    renderShopping(LIST_PATH, offlineRoutes());
    await openAddForm(user);
    await user.type(screen.getByLabelText(copy.itemName), 'Banana');
    await user.click(screen.getByRole('button', { name: copy.add }));

    await user.click(await screen.findByRole('button', { name: copy.markBought('Banana') }));
    await user.click(await screen.findByRole('button', { name: copy.clearBought(1) }));

    expect(await screen.findByText(copy.cleared(1))).toBeTruthy();
    expect(await db.outbox.count()).toBeGreaterThan(0);
    expect(await db.unsent.count()).toBe(0);
  });

  it('SYNC-01: a change made on the list is sent to the server about a second later, with no button to press', async () => {
    const user = userEvent.setup();
    const spy = renderShopping(LIST_PATH);
    await openAddForm(user);
    await user.type(screen.getByLabelText(copy.itemName), 'Banana');
    await user.click(screen.getByRole('button', { name: copy.add }));

    await waitFor(
      () => {
        const sent = spy.mock.calls.filter(
          ([url, init]) => String(url) === '/api/sync' && init?.method === 'POST',
        );
        expect(sent.length).toBeGreaterThan(0);
      },
      { timeout: 4000 },
    );
  });

  it('COMP-01: says the list is gone when it does not exist', async () => {
    renderShopping('/compras/0192f0a0-0000-7000-8000-0000000000ff', onlineRoutes());

    expect(await screen.findByText(copy.listGone)).toBeTruthy();
  });
});
