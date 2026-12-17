import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '../../../shared/date';
import { tagId } from '../../../shared/tags';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.transactions;
const tagCopy = copy.tags;
const WALLET = '0192f0a0-0000-7000-8000-0000000000a1';
const MARKET = '0192f0a0-0000-7000-8000-0000000000c1';
const TRIP = tagId(ME_REPLY.household.id, 'viagem');
const WORKS = tagId(ME_REPLY.household.id, 'reforma');
const OLD = tagId(ME_REPLY.household.id, 'antiga');
const TODAY = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
const TRANSACTION = '0192f0a0-0000-7000-8000-000000000f01';

/** Starts the app on Finanças with a phone that has no signal after the session check. */
function renderFinances() {
  mockApi({ 'GET /api/me': { status: 200, body: ME_REPLY } });
  render(
    <MemoryRouter initialEntries={['/financas']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Saves a tag directly in the local database, as if it had been synced. */
function seedTag(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return db.tags.put({
    id,
    name,
    name_key: name.toLowerCase(),
    color: '#00796b',
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** An account, an expense category and, if asked, tags already on the device. */
async function seedHousehold() {
  await db.accounts.put({
    id: WALLET,
    name: 'Carteira',
    type: 'wallet',
    opening_balance_cents: 10_000,
    opening_date: '2026-03-01',
    color: null,
    sort_order: 0,
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
  });
  await db.categories.put({
    id: MARKET,
    name: 'Mercado',
    kind: 'expense',
    icon: 'other',
    color: '#455a64',
    sort_order: 0,
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
  });
}

/** Saves a transaction directly in the local database, with the given tag ids. */
function seedTransaction(tagIds: string[]) {
  return db.transactions.put({
    id: TRANSACTION,
    kind: 'expense',
    amount_cents: 2_590,
    date: TODAY,
    account_id: WALLET,
    to_account_id: null,
    category_id: MARKET,
    member_id: 'u1',
    description: 'Feira',
    notes: null,
    status: 'confirmed',
    tag_ids: JSON.stringify(tagIds),
    created_at: '2026-03-10T10:00:00.000Z',
    client_updated_at: '2026-03-10T10:00:00.000Z',
    deleted_at: null,
  });
}

/** Opens the form of a new expense with the amount and the category filled, ready for tags. */
async function openFilledForm() {
  await userEvent.click(await screen.findByRole('button', { name: copy.newTransaction }));
  const form = screen.getByRole('dialog', { name: copy.newTransaction });
  await userEvent.type(within(form).getByLabelText(copy.amount), '25,90');
  await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);
  return form;
}

/** Types in the tags field of the form. */
const typeTag = (form: HTMLElement, text: string) =>
  userEvent.type(within(form).getByLabelText(tagCopy.label), text);

/** The tag ids a stored transaction cites. */
async function savedTagIds(): Promise<unknown> {
  const [transaction] = await db.transactions.toArray();
  return JSON.parse((transaction?.tag_ids as string | undefined) ?? 'null');
}

describe('FIN-07: tags on the transaction form', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedHousehold();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates a tag by typing its name and pressing Enter, without sending the form', async () => {
    renderFinances();
    const form = await openFilledForm();

    await typeTag(form, 'Viagem{Enter}');

    expect(screen.getByRole('dialog', { name: copy.newTransaction })).toBeTruthy();
    expect(within(form).getByRole('button', { name: tagCopy.remove('Viagem') })).toBeTruthy();
    expect(await db.transactions.count()).toBe(0);
  });

  it('saves the tag and the transaction that cites it, and shows the tag in the list', async () => {
    renderFinances();
    const form = await openFilledForm();
    await typeTag(form, 'Viagem{Enter}');

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    const row = await screen.findByRole('button', { name: copy.editTransaction('Mercado') });
    expect(within(row).getByText('Viagem')).toBeTruthy();
    expect(await savedTagIds()).toEqual([TRIP]);
    expect(await db.tags.get(TRIP)).toMatchObject({ name: 'Viagem', name_key: 'viagem' });
  });

  it('does not lose a tag that was typed but not confirmed when saving', async () => {
    renderFinances();
    const form = await openFilledForm();
    await typeTag(form, 'Reforma');

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction('Mercado') });
    expect(await savedTagIds()).toEqual([WORKS]);
  });

  it('adds a tag with the add button and with a comma, and removes one with its chip', async () => {
    renderFinances();
    const form = await openFilledForm();

    await typeTag(form, 'Viagem,');
    await typeTag(form, 'Reforma');
    await userEvent.click(within(form).getByRole('button', { name: tagCopy.add }));
    await userEvent.click(within(form).getByRole('button', { name: tagCopy.remove('Viagem') }));
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction('Mercado') });
    expect(await savedTagIds()).toEqual([WORKS]);
  });

  it('suggests the tags that already exist while typing, and a tap chooses one', async () => {
    await seedTag(TRIP, 'Viagem');
    await seedTag(WORKS, 'Reforma');
    renderFinances();
    const form = await openFilledForm();

    await typeTag(form, 'vi');
    const suggestions = within(form).getByRole('group', { name: tagCopy.suggestions });

    expect(
      within(suggestions)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Viagem']);
    await userEvent.click(within(suggestions).getByRole('button', { name: 'Viagem' }));
    expect(within(form).getByRole('button', { name: tagCopy.remove('Viagem') })).toBeTruthy();
    expect(within(form).getByLabelText<HTMLInputElement>(tagCopy.label).value).toBe('');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction('Mercado') });
    expect(await savedTagIds()).toEqual([TRIP]);
    expect(await db.tags.count()).toBe(2);
  });

  it('does not suggest an archived tag nor one already chosen', async () => {
    await seedTag(TRIP, 'Viagem');
    await seedTag(OLD, 'Antiga', { archived_at: '2026-03-02T00:00:00.000Z' });
    renderFinances();
    const form = await openFilledForm();

    expect(within(form).queryByRole('button', { name: 'Antiga' })).toBeNull();
    await userEvent.click(within(form).getByRole('button', { name: 'Viagem' }));

    expect(
      within(within(form).queryByRole('group', { name: tagCopy.suggestions }) ?? form).queryByRole(
        'button',
        { name: 'Viagem' },
      ),
    ).toBeNull();
  });

  it('typing an existing tag with another case uses the same tag', async () => {
    await seedTag(TRIP, 'Viagem');
    renderFinances();
    const form = await openFilledForm();

    await typeTag(form, 'VIAGEM{Enter}');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction('Mercado') });
    expect(await savedTagIds()).toEqual([TRIP]);
    expect(await db.tags.count()).toBe(1);
  });

  it('SEG-02: says when a name is too long and keeps the form open', async () => {
    renderFinances();
    const form = await openFilledForm();

    await typeTag(form, `${'x'.repeat(31)}{Enter}`);

    expect((await within(form).findByRole('alert')).textContent).toBe(tagCopy.tooLong);
    expect(within(form).queryByRole('button', { name: /^Remover a etiqueta/u })).toBeNull();
  });

  it('SEG-02: stops at ten tags', async () => {
    renderFinances();
    const form = await openFilledForm();

    for (let index = 0; index < 11; index += 1) await typeTag(form, `tag ${index}{Enter}`);

    expect((await within(form).findByRole('alert')).textContent).toBe(tagCopy.tooMany);
    expect(within(form).getAllByRole('button', { name: /^Remover a etiqueta/u })).toHaveLength(10);
  });

  it('shows the tags of a transaction when editing, and an edit can remove one', async () => {
    await seedTag(TRIP, 'Viagem');
    await seedTag(WORKS, 'Reforma');
    await seedTransaction([TRIP, WORKS]);
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: copy.editTransaction('Feira') }),
    );
    const form = screen.getByRole('dialog', { name: copy.editTitle });
    expect(within(form).getByRole('button', { name: tagCopy.remove('Reforma') })).toBeTruthy();
    await userEvent.click(within(form).getByRole('button', { name: tagCopy.remove('Viagem') }));
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () => expect(await savedTagIds()).toEqual([WORKS]));
  });

  it('an edit that does not touch the tags keeps the archived ones the transaction cites', async () => {
    await seedTag(TRIP, 'Viagem');
    await seedTag(OLD, 'Antiga', { archived_at: '2026-03-02T00:00:00.000Z' });
    await seedTransaction([TRIP, OLD]);
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: copy.editTransaction('Feira') }),
    );
    const form = screen.getByRole('dialog', { name: copy.editTitle });
    await userEvent.clear(within(form).getByLabelText(copy.amount));
    await userEvent.type(within(form).getByLabelText(copy.amount), '30');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () => expect(await savedTagIds()).toEqual([TRIP, OLD]));
  });

  it('the list ignores archived and unknown tags of a transaction', async () => {
    await seedTag(TRIP, 'Viagem');
    await seedTag(OLD, 'Antiga', { archived_at: '2026-03-02T00:00:00.000Z' });
    await seedTransaction([TRIP, OLD, tagId(ME_REPLY.household.id, 'sumiu')]);
    renderFinances();

    const row = await screen.findByRole('button', { name: copy.editTransaction('Feira') });

    // The tags are read apart from the transactions; once one shows, the absence of the other means something.
    expect(await within(row).findByText('Viagem')).toBeTruthy();
    expect(within(row).queryByText('Antiga')).toBeNull();
  });

  it('SEG-03: shows a tag name as text, never as markup', async () => {
    await seedTag(TRIP, '<img src=x onerror=alert(1)>');
    await seedTransaction([TRIP]);
    renderFinances();

    // The transaction and the tags load in separate reads, so wait for the tag itself.
    await screen.findByText('<img src=x onerror=alert(1)>');
    const row = screen.getByRole('button', { name: copy.editTransaction('Feira') });

    expect(row.querySelector('img')).toBeNull();
    expect(row.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
