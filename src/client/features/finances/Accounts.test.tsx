import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '../../../shared/date';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.finances;

/** Starts the app on Finanças with a phone that has no signal after the session check. */
function renderFinances() {
  mockApi({
    'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } },
  });
  render(
    <MemoryRouter initialEntries={['/financas']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Saves an account directly in the local database, as if it had been synced. */
function seedAccount(overrides: Record<string, unknown> = {}) {
  return db.accounts.put({
    id: '0192f0a0-0000-7000-8000-0000000000a1',
    name: 'Carteira',
    type: 'wallet',
    opening_balance_cents: 5000,
    opening_date: '2026-03-01',
    color: null,
    sort_order: 0,
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** Opens the form of a new account. */
async function openNewAccount() {
  await userEvent.click(await screen.findByRole('button', { name: copy.newAccount }));
  return screen.getByRole('dialog', { name: copy.newAccount });
}

/** The records of the local database. */
const stored = () => db.accounts.toArray();

describe('accounts screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('FIN-01: the section heading has the way to create an account right beside it', async () => {
    renderFinances();

    const heading = await screen.findByRole('heading', { name: copy.accounts });
    expect(
      within(heading.parentElement!).getByRole('button', { name: copy.newAccount }),
    ).toBeTruthy();
  });

  it('FIN-01: invites to create the first account', async () => {
    renderFinances();

    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('FIN-01: creates an account with name, type, opening balance and today, without signal', async () => {
    renderFinances();
    const form = await openNewAccount();

    await userEvent.type(within(form).getByLabelText(copy.name), '  Conta   do dia ');
    await userEvent.selectOptions(within(form).getByLabelText(copy.type), 'savings');
    await userEvent.type(within(form).getByLabelText(copy.openingBalance), '1.234,56');
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    const row = await screen.findByRole('button', { name: copy.editAccount('Conta do dia') });
    expect(plain(row)).toContain('R$ 1.234,56');
    expect(plain(row)).toContain(copy.types.savings);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await stored()).toMatchObject([
      {
        name: 'Conta do dia',
        type: 'savings',
        opening_balance_cents: 123456,
        opening_date: todayInTimeZone(new Date(), ME_REPLY.household.timezone),
        archived_at: null,
      },
    ]);
    expect(await db.outbox.where('recordId').above('').count()).toBe(1);
  });

  it('FIN-01: takes a negative opening balance without needing a minus key', async () => {
    renderFinances();
    const form = await openNewAccount();

    await userEvent.type(within(form).getByLabelText(copy.name), 'Corrente');
    await userEvent.type(within(form).getByLabelText(copy.openingBalance), '10');
    await userEvent.click(within(form).getByLabelText(copy.negative));
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    await waitFor(async () => expect(await stored()).toHaveLength(1));
    expect((await stored())[0]?.opening_balance_cents).toBe(-1000);
  });

  it.each(['', 'dez', '10,999'])(
    'FIN-01: does not save the balance %j and says why',
    async (typed) => {
      renderFinances();
      const form = await openNewAccount();
      await userEvent.type(within(form).getByLabelText(copy.name), 'Corrente');
      if (typed !== '') {
        await userEvent.type(within(form).getByLabelText(copy.openingBalance), typed);
      }

      await userEvent.click(within(form).getByRole('button', { name: copy.create }));

      expect(within(form).getByRole('alert').textContent).toBe(copy.invalidBalance);
      expect(await stored()).toEqual([]);
    },
  );

  it('FIN-01: does not save a blank name or an empty date', async () => {
    renderFinances();
    const form = await openNewAccount();
    await userEvent.type(within(form).getByLabelText(copy.name), '   ');
    await userEvent.type(within(form).getByLabelText(copy.openingBalance), '1');
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));
    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidName);

    await userEvent.type(within(form).getByLabelText(copy.name), 'Corrente');
    await userEvent.clear(within(form).getByLabelText(copy.openingDate));
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidDate);
    expect(await stored()).toEqual([]);
  });

  it('SEG-02: does not save a name the server would refuse', async () => {
    renderFinances();
    const form = await openNewAccount();
    await userEvent.click(within(form).getByLabelText(copy.name));
    await userEvent.paste('Corrente\u007f');
    await userEvent.type(within(form).getByLabelText(copy.openingBalance), '1');

    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidName);
    expect(await stored()).toEqual([]);
  });

  it('FIN-01: reads the balance, type and date of a row to a screen reader', async () => {
    await seedAccount();
    renderFinances();

    const row = await screen.findByRole('button', { name: copy.editAccount('Carteira') });
    const described = (row.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => plain(document.getElementById(id) as HTMLElement))
      .join(' ');

    expect(described).toContain(copy.types.wallet);
    expect(described).toContain('01/03/2026');
    expect(described).toContain('R$ 50,00');
  });

  it('FIN-01: does not invite to create the first account when there are only archived ones', async () => {
    await seedAccount({ archived_at: '2026-03-02T00:00:00.000Z' });
    renderFinances();

    await screen.findByRole('list', { name: copy.archived });

    expect(screen.queryByText(copy.empty)).toBeNull();
  });

  it('FIN-01: archiving keeps what was changed in the form', async () => {
    await seedAccount();
    renderFinances();
    await userEvent.click(
      await screen.findByRole('button', { name: copy.editAccount('Carteira') }),
    );
    const form = screen.getByRole('dialog', { name: copy.editTitle });
    await userEvent.clear(within(form).getByLabelText(copy.openingBalance));
    await userEvent.type(within(form).getByLabelText(copy.openingBalance), '75');

    await userEvent.click(within(form).getByRole('button', { name: copy.archive }));

    await screen.findByRole('list', { name: copy.archived });
    expect((await stored())[0]).toMatchObject({ opening_balance_cents: 7500 });
    expect((await stored())[0]?.archived_at).not.toBeNull();
  });

  it('FIN-01: shows each balance with its date and the total of the active accounts', async () => {
    await seedAccount();
    await seedAccount({
      id: '0192f0a0-0000-7000-8000-0000000000a2',
      name: 'Corrente',
      type: 'checking',
      opening_balance_cents: -1500,
    });
    await seedAccount({
      id: '0192f0a0-0000-7000-8000-0000000000a3',
      name: 'Antiga',
      archived_at: '2026-03-02T00:00:00.000Z',
    });
    renderFinances();

    const wallet = await screen.findByRole('button', { name: copy.editAccount('Carteira') });

    expect(plain(wallet)).toContain('01/03/2026');
    expect(plain(screen.getByTestId('accounts-total'))).toContain('R$ 35,00');
    expect(screen.queryByRole('button', { name: copy.editAccount('Antiga') })).toBeNull();
  });

  it('FIN-01: edits an account, keeping what was not changed', async () => {
    await seedAccount({ opening_balance_cents: -5000 });
    renderFinances();
    await userEvent.click(
      await screen.findByRole('button', { name: copy.editAccount('Carteira') }),
    );
    const form = screen.getByRole('dialog', { name: copy.editTitle });
    expect(within(form).getByLabelText<HTMLInputElement>(copy.openingBalance).value).toBe('50,00');
    expect(within(form).getByLabelText<HTMLInputElement>(copy.negative).checked).toBe(true);

    await userEvent.clear(within(form).getByLabelText(copy.name));
    await userEvent.type(within(form).getByLabelText(copy.name), 'Dinheiro');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editAccount('Dinheiro') });
    expect(await stored()).toMatchObject([
      {
        name: 'Dinheiro',
        type: 'wallet',
        opening_balance_cents: -5000,
        opening_date: '2026-03-01',
      },
    ]);
  });

  it('FIN-01: archives an account without losing it and brings it back', async () => {
    await seedAccount();
    renderFinances();
    await userEvent.click(
      await screen.findByRole('button', { name: copy.editAccount('Carteira') }),
    );

    await userEvent.click(screen.getByRole('button', { name: copy.archive }));

    const archived = await screen.findByRole('list', { name: copy.archived });
    expect(plain(archived)).toContain('Carteira');
    expect((await stored())[0]).toMatchObject({ deleted_at: null });
    expect((await stored())[0]?.archived_at).not.toBeNull();

    await userEvent.click(
      within(archived).getByRole('button', { name: copy.unarchive('Carteira') }),
    );

    await screen.findByRole('button', { name: copy.editAccount('Carteira') });
    expect((await stored())[0]?.archived_at).toBeNull();
  });
});
