import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { CURSOR_TABLES_KEY, db, DOWNLOAD_COMPLETE_KEY, EPOCH_KEY } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.chores;
const NOON = new Date('2026-03-10T15:00:00.000Z');
const TODAY = '2026-03-10';
const STAMPS = {
  created_at: '2026-03-01T00:00:00.000Z',
  client_updated_at: '2026-03-01T00:00:00.000Z',
  deleted_at: null,
};

/** Opens the app on a route, on a phone that has no signal after the session check. */
function renderAt(path: string) {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Saves a chore in the local database, as if it had been synced. */
function seedChore(id: string, overrides: Record<string, unknown> = {}) {
  return db.chores.put({
    ...STAMPS,
    id,
    title: id,
    due_date: null,
    recurrence: null,
    done_at: null,
    ...overrides,
  });
}

/** Saves a completion in the local database, as if it had been synced. */
function seedCompletion(id: string, overrides: Record<string, unknown> = {}) {
  return db.chore_completions.put({
    ...STAMPS,
    id,
    chore_id: 'Lixo',
    completed_by: ME_REPLY.user.id,
    completed_at: NOON.toISOString(),
    due_date: TODAY,
    undone_at: null,
    ...overrides,
  });
}

/** Gives the local queries time to answer, so that an absence is not just "not rendered yet". */
function settle() {
  return act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOON });
  localStorage.clear();
  await resetLocalDatabase();
  await db.meta.bulkPut([
    { key: EPOCH_KEY, value: 'epoch-1' },
    { key: DOWNLOAD_COMPLETE_KEY, value: true },
    { key: CURSOR_TABLES_KEY, value: ['chores', 'chore_completions'] },
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AF-05: the screen "Feitos"', () => {
  /** The rows of the history, as text, in the order they are shown. */
  function rows(): string[] {
    return within(screen.getByRole('list', { name: copy.history.list }))
      .getAllByRole('listitem')
      .map((row) => row.textContent ?? '');
  }

  it('opens from Afazeres and leads back', async () => {
    renderAt('/afazeres');

    await userEvent.click(await screen.findByRole('link', { name: copy.history.title }));
    expect(await screen.findByRole('heading', { level: 2, name: copy.history.title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.newChore })).toBeNull();

    await userEvent.click(screen.getByRole('link', { name: copy.history.back }));
    expect(await screen.findByRole('heading', { level: 2, name: ptBR.nav.chores })).toBeTruthy();
  });

  it('AF-04: a chore marked by mistake can still be undone after opening Feitos to check', async () => {
    await seedChore('Lixo');
    renderAt('/afazeres');
    await userEvent.click(await screen.findByRole('button', { name: copy.markDone('Lixo') }));
    await screen.findByText(copy.done);

    await userEvent.click(screen.getByRole('link', { name: copy.history.title }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: ptBR.common.undo }));

    expect(await screen.findByText(copy.history.empty)).toBeTruthy();
    expect((await db.chores.get('Lixo'))?.done_at).toBeNull();
  });

  it('shows what was done, by whom and when on the household clock, most recent first', async () => {
    await seedChore('Lixo');
    await seedChore('Regar', { deleted_at: NOON.toISOString() });
    await seedCompletion('older', { completed_at: '2026-03-09T01:30:00.000Z' });
    await seedCompletion('newer', { chore_id: 'Regar' });
    renderAt('/afazeres/feitos');

    await waitFor(() =>
      expect(rows()).toEqual([
        'RegarMembro A · 10/03/2026 às 12:00',
        'LixoMembro A · 08/03/2026 às 22:30',
      ]),
    );
  });

  it('leaves out what was undone', async () => {
    await seedChore('Lixo');
    await seedCompletion('counts');
    await seedCompletion('undone', { undone_at: NOON.toISOString() });
    renderAt('/afazeres/feitos');

    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it('never shows the id of a member or of a chore this phone does not know', async () => {
    await seedCompletion('orphan', { chore_id: 'not-here', completed_by: 'u-unknown' });
    renderAt('/afazeres/feitos');

    await waitFor(() =>
      expect(rows()).toEqual([
        `${copy.history.unknownChore}${copy.history.unknownMember} · 10/03/2026 às 12:00`,
      ]),
    );
  });

  it('shows the most recent 50 and the rest on request', async () => {
    await seedChore('Lixo');
    for (let index = 0; index < 60; index += 1) await seedCompletion(`done-${index}`);
    renderAt('/afazeres/feitos');
    await waitFor(() => expect(rows()).toHaveLength(50));

    await userEvent.click(screen.getByRole('button', { name: copy.history.showMore }));

    expect(rows()).toHaveLength(60);
    expect(screen.queryByRole('button', { name: copy.history.showMore })).toBeNull();
  });

  it('says so when nothing was done yet', async () => {
    renderAt('/afazeres/feitos');

    expect(await screen.findByText(copy.history.empty)).toBeTruthy();
  });

  it('does not say so before the completions were ever downloaded', async () => {
    await db.meta.put({ key: CURSOR_TABLES_KEY, value: ['chores'] });
    renderAt('/afazeres/feitos');

    await screen.findByRole('heading', { level: 2, name: copy.history.title });
    await settle();
    expect(screen.queryByText(copy.history.empty)).toBeNull();
  });
});

describe('AF-06: the number on the Afazeres tab', () => {
  /** The link of the tab, found by the name it must keep with or without a number. */
  function tab() {
    return screen.findByRole('link', { name: ptBR.nav.chores });
  }

  it('counts the overdue and the ones for today, and tells a screen reader', async () => {
    await seedChore('atrasado', { due_date: '2026-03-02' });
    await seedChore('hoje', { due_date: TODAY });
    await seedChore('futuro', { due_date: '2026-03-20' });
    await seedChore('sem data');
    renderAt('/compras');

    const link = await tab();

    await waitFor(() => expect(within(link).getByTestId('chores-badge').textContent).toBe('2'));
    const description = document.getElementById(link.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe(copy.attention(2));
  });

  it('shows no number when nothing asks for attention', async () => {
    await seedChore('futuro', { due_date: '2026-03-20' });
    renderAt('/compras');

    const link = await tab();
    await settle();

    expect(within(link).queryByTestId('chores-badge')).toBeNull();
    expect(link.hasAttribute('aria-describedby')).toBe(false);
  });

  it('stops growing at 9+, so the tabs still fit', async () => {
    for (let index = 0; index < 12; index += 1) await seedChore(`c${index}`, { due_date: TODAY });
    renderAt('/');

    const link = await tab();

    await waitFor(() => expect(within(link).getByTestId('chores-badge').textContent).toBe('9+'));
  });

  it('follows what is marked as done', async () => {
    await seedChore('hoje', { due_date: TODAY });
    renderAt('/afazeres');
    const link = await tab();
    await waitFor(() => expect(within(link).queryByTestId('chores-badge')).not.toBeNull());

    await userEvent.click(await screen.findByRole('button', { name: copy.markDone('hoje') }));

    await waitFor(() => expect(within(link).queryByTestId('chores-badge')).toBeNull());
  });

  it('counts a chore that becomes due when the day turns', async () => {
    await seedChore('amanhã', { due_date: '2026-03-11' });
    renderAt('/');
    const link = await tab();
    await settle();
    expect(within(link).queryByTestId('chores-badge')).toBeNull();

    vi.setSystemTime(new Date('2026-03-11T15:00:00.000Z'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(within(link).getByTestId('chores-badge').textContent).toBe('1'));
  });
});

describe('AF-06: the block on Início', () => {
  /** The block, which is the way to Afazeres from Início. */
  function block(text: string) {
    return screen.findByRole('link', { name: `${ptBR.nav.chores} ${text}` });
  }

  it.each([
    [1, '1 atrasado ou para hoje'],
    [3, '3 atrasados ou para hoje'],
  ])('says how many are overdue or for today (%i), and leads to them', async (count, text) => {
    for (let index = 0; index < count; index += 1)
      await seedChore(`c${index}`, { due_date: TODAY });
    renderAt('/');

    expect((await block(text)).getAttribute('href')).toBe('/afazeres');
  });

  it('says there is nothing for today when that is so', async () => {
    await seedChore('futuro', { due_date: '2026-03-20' });
    renderAt('/');

    expect(await block(copy.attention(0))).toBeTruthy();
  });

  it('does not say so before the chores were ever downloaded', async () => {
    await db.meta.put({ key: CURSOR_TABLES_KEY, value: ['shopping_lists'] });
    renderAt('/');

    await screen.findByText(`${ptBR.home.greeting} Membro A`);
    await settle();
    expect(screen.queryByText(copy.attention(0))).toBeNull();
  });
});
