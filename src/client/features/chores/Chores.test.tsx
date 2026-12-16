import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completionId } from '../../../shared/chores';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db, DOWNLOAD_COMPLETE_KEY, EPOCH_KEY } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';
import { markDone, undoDone } from './chores-data';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.chores;
const MEMBER = ME_REPLY.user.id;
const NOON = new Date('2026-03-10T15:00:00.000Z');
const TODAY = '2026-03-10';
const PLANTS = '0192f0a0-0000-7000-8000-0000000000a1';

/** Opens Afazeres on a phone that has no signal after the session check. */
function renderChores() {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={['/afazeres']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Saves a chore in the local database, as if it had been synced. */
function seedChore(title: string, overrides: Record<string, unknown> = {}) {
  return db.chores.put({
    id: PLANTS,
    title,
    due_date: null,
    recurrence: null,
    done_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** The rows of the list, as text, in the order they are shown. */
function rows(): string[] {
  return within(screen.getByRole('list', { name: copy.list }))
    .getAllByRole('listitem')
    .map((row) => row.textContent ?? '');
}

/** Waits for the check of a chore and taps it. */
async function tapDone(title: string) {
  await userEvent.click(await screen.findByRole('button', { name: copy.markDone(title) }));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOON });
  localStorage.clear();
  await resetLocalDatabase();
  await db.meta.bulkPut([
    { key: EPOCH_KEY, value: 'epoch-1' },
    { key: DOWNLOAD_COMPLETE_KEY, value: true },
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AF-01: create, edit and delete a chore', () => {
  /** Opens the form of a new chore and types its title. */
  async function startNew(title: string) {
    renderChores();
    await userEvent.click(await screen.findByRole('button', { name: copy.newChore }));
    if (title !== '') await userEvent.type(screen.getByLabelText(copy.title), title);
  }

  /** Sends the form. */
  function submit(label: string = copy.create) {
    return userEvent.click(screen.getByRole('button', { name: label }));
  }

  it('needs only a title, and works without signal', async () => {
    await startNew('Trocar a lâmpada');
    await submit();

    await waitFor(() => expect(rows()).toEqual(['Trocar a lâmpada']));
    const [saved] = await db.chores.toArray();
    expect(saved).toMatchObject({ due_date: null, recurrence: null, done_at: null });
    expect(await db.outbox.count()).toBe(1);
  });

  it('refuses a blank title and says why', async () => {
    await startNew('');
    await submit();

    expect((await screen.findByRole('alert')).textContent).toBe(copy.titleRequired);
    expect(await db.chores.count()).toBe(0);
  });

  it('refuses a date outside the supported years, which the server would refuse', async () => {
    await startNew('Regar');
    fireEvent.change(screen.getByLabelText(copy.date), { target: { value: '1999-12-31' } });
    await submit();

    expect((await screen.findByRole('alert')).textContent).toBe(copy.invalidDate);
    expect(await db.chores.count()).toBe(0);
  });

  it('AF-02: offers the repetition only once there is a date', async () => {
    await startNew('Regar');
    expect(screen.queryByLabelText(copy.recurrence)).toBeNull();

    fireEvent.change(screen.getByLabelText(copy.date), { target: { value: TODAY } });
    await userEvent.selectOptions(screen.getByLabelText(copy.recurrence), 'weekly');
    await submit();

    await waitFor(async () =>
      expect((await db.chores.toArray())[0]).toMatchObject({
        due_date: TODAY,
        recurrence: 'weekly',
      }),
    );
  });

  it('AF-02: taking the date away takes the repetition with it', async () => {
    await seedChore('Regar', { due_date: TODAY, recurrence: 'daily' });
    renderChores();
    await userEvent.click(await screen.findByRole('button', { name: copy.edit('Regar') }));

    fireEvent.change(screen.getByLabelText(copy.date), { target: { value: '' } });
    await submit(copy.save);

    await waitFor(async () =>
      expect(await db.chores.get(PLANTS)).toMatchObject({ due_date: null, recurrence: null }),
    );
  });

  it('edits the same chore instead of making another', async () => {
    await seedChore('Regar');
    renderChores();
    await userEvent.click(await screen.findByRole('button', { name: copy.edit('Regar') }));

    await userEvent.clear(screen.getByLabelText(copy.title));
    await userEvent.type(screen.getByLabelText(copy.title), 'Regar a horta');
    await submit(copy.save);

    await waitFor(() => expect(rows()).toEqual(['Regar a horta']));
    expect(await db.chores.count()).toBe(1);
  });

  it('cancelling changes nothing', async () => {
    await startNew('Regar');
    await userEvent.click(screen.getByRole('button', { name: copy.cancel }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await db.chores.count()).toBe(0);
  });

  it('deletes with an undo that brings the chore back', async () => {
    await seedChore('Regar');
    renderChores();
    await userEvent.click(await screen.findByRole('button', { name: copy.edit('Regar') }));
    await userEvent.click(screen.getByRole('button', { name: copy.delete }));

    await waitFor(() => expect(screen.queryByText('Regar')).toBeNull());
    expect(await screen.findByText(copy.deleted)).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: ptBR.common.undo }));

    await waitFor(() => expect(rows()).toEqual(['Regar']));
  });
});

describe('AF-03: the list', () => {
  it('shows overdue, today, future and undated in that order, with their dates', async () => {
    await seedChore('Sem pressa', { id: 'undated' });
    await seedChore('Dentista', { id: 'future', due_date: '2026-03-20' });
    await seedChore('Lixo', { id: 'today', due_date: TODAY, recurrence: 'daily' });
    await seedChore('Filtro', { id: 'overdue', due_date: '2026-03-02', recurrence: 'monthly' });
    renderChores();

    await waitFor(() =>
      expect(rows()).toEqual([
        'FiltroAtrasado · 02/03/2026 · Todo mês',
        'LixoHoje · Todo dia',
        'Dentista20/03/2026',
        'Sem pressa',
      ]),
    );
  });

  it('turns today into overdue when the app comes back to the screen on the next day', async () => {
    await seedChore('Lixo', { due_date: TODAY });
    renderChores();
    await waitFor(() => expect(rows()).toEqual(['LixoHoje']));

    vi.setSystemTime(new Date('2026-03-11T15:00:00.000Z'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(rows()).toEqual(['LixoAtrasado · 10/03/2026']));
  });

  it('says there is nothing to do when the household has no chore', async () => {
    renderChores();

    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('does not say so before the first download has finished', async () => {
    await db.meta.delete(DOWNLOAD_COMPLETE_KEY);
    renderChores();

    await screen.findByRole('button', { name: copy.newChore });
    expect(screen.queryByText(copy.empty)).toBeNull();
  });
});

describe('AF-04: marking a chore as done', () => {
  it('takes a chore that does not repeat off the list and records who did it', async () => {
    await seedChore('Lâmpada');
    renderChores();

    await tapDone('Lâmpada');

    expect(await screen.findByText(copy.empty)).toBeTruthy();
    expect(await screen.findByText(copy.done)).toBeTruthy();
    expect(await db.chore_completions.toArray()).toEqual([
      expect.objectContaining({
        id: completionId(PLANTS, null),
        chore_id: PLANTS,
        completed_by: MEMBER,
        completed_at: NOON.toISOString(),
        due_date: null,
        undone_at: null,
      }),
    ]);
  });

  it('brings it back on undo, keeping the completion marked as undone', async () => {
    await seedChore('Lâmpada');
    renderChores();
    await tapDone('Lâmpada');

    await userEvent.click(await screen.findByRole('button', { name: ptBR.common.undo }));

    await waitFor(() => expect(rows()).toEqual(['Lâmpada']));
    expect((await db.chore_completions.toArray())[0]?.undone_at).toBe(NOON.toISOString());
  });

  it('acceptance: marking, undoing and marking again leaves exactly one completion', async () => {
    await seedChore('Lâmpada');
    renderChores();
    await tapDone('Lâmpada');
    await userEvent.click(await screen.findByRole('button', { name: ptBR.common.undo }));
    await tapDone('Lâmpada');

    await waitFor(async () => {
      const completions = await db.chore_completions.toArray();
      expect(completions).toHaveLength(1);
      expect(completions[0]?.undone_at).toBeNull();
    });
  });

  it('brings a chore that repeats back with its next date, and says which', async () => {
    await seedChore('Lixo', { due_date: TODAY, recurrence: 'weekly' });
    renderChores();

    await tapDone('Lixo');

    await waitFor(() => expect(rows()).toEqual(['Lixo17/03/2026 · Toda semana']));
    expect(await screen.findByText(copy.doneNext('17/03/2026'))).toBeTruthy();
  });

  it('puts the date back when a repetition is undone', async () => {
    await seedChore('Lixo', { due_date: TODAY, recurrence: 'weekly' });
    renderChores();
    await tapDone('Lixo');

    await userEvent.click(await screen.findByRole('button', { name: ptBR.common.undo }));

    await waitFor(() => expect(rows()).toEqual(['LixoHoje · Toda semana']));
  });

  it('does nothing when the occurrence on the screen was already done', async () => {
    await seedChore('Lixo', { due_date: '2026-03-17', recurrence: 'weekly' });

    expect(await markDone({ id: PLANTS, due_date: TODAY }, MEMBER, NOON)).toBeNull();
    expect(await db.chore_completions.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it('does nothing when the chore was deleted meanwhile', async () => {
    await seedChore('Lixo', { deleted_at: NOON.toISOString() });

    expect(await markDone({ id: PLANTS, due_date: null }, MEMBER, NOON)).toBeNull();
    expect(await db.outbox.count()).toBe(0);
  });

  it('refuses to undo over a date that changed meanwhile', async () => {
    await seedChore('Lixo', { due_date: TODAY, recurrence: 'weekly' });
    const mark = await markDone({ id: PLANTS, due_date: TODAY }, MEMBER, NOON);
    await db.chores.update(PLANTS, { due_date: '2026-04-01' });

    expect(mark && (await undoDone(mark, NOON))).toBe(false);
    expect((await db.chores.get(PLANTS))?.due_date).toBe('2026-04-01');
    expect((await db.chore_completions.toArray())[0]?.undone_at).toBeNull();
  });

  it('keeps a title edited during the undo window', async () => {
    await seedChore('Lixo', { due_date: TODAY, recurrence: 'weekly' });
    const mark = await markDone({ id: PLANTS, due_date: TODAY }, MEMBER, NOON);
    await db.chores.update(PLANTS, { title: 'Lixo reciclável' });

    expect(mark && (await undoDone(mark, NOON))).toBe(true);
    expect(await db.chores.get(PLANTS)).toMatchObject({
      title: 'Lixo reciclável',
      due_date: TODAY,
    });
  });
});
