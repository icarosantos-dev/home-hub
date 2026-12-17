import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tagId } from '../../../shared/tags';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { SYNC_TABLES } from '../../../shared/schemas/sync';
import { CURSOR_TABLES_KEY, db, DOWNLOAD_COMPLETE_KEY, EPOCH_KEY } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.tags;
const HOUSEHOLD = ME_REPLY.household.id;
const TYPO = tagId(HOUSEHOLD, 'viajem');
const TRIP = tagId(HOUSEHOLD, 'viagem');
const WORKS = tagId(HOUSEHOLD, 'reforma');

/** Starts the app on a route, with a phone that has no signal after the session check. */
function renderAt(path: string) {
  mockApi({ 'GET /api/me': { status: 200, body: ME_REPLY } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** A tag saved directly in the local database, as if it had been synced. */
function seedTag(id: string, name: string, key: string, overrides: Record<string, unknown> = {}) {
  return db.tags.put({
    id,
    name,
    name_key: key,
    color: '#00796b',
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** Opens the page and the form of one tag. */
async function openTag(name: string) {
  renderAt('/configuracoes/etiquetas');
  await userEvent.click(await screen.findByRole('button', { name: copy.editTag(name) }));
  return screen.getByRole('dialog', { name: copy.editTitle });
}

/** Replaces the name in the open form. */
async function typeName(form: HTMLElement, name: string) {
  const field = within(form).getByLabelText(copy.name);
  await userEvent.clear(field);
  if (name !== '') await userEvent.type(field, name);
}

beforeEach(async () => {
  localStorage.clear();
  await resetLocalDatabase();
  await seedTag(TYPO, 'Viajem', 'viajem');
  await seedTag(WORKS, 'Reforma', 'reforma');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('FIN-07: the tags screen', () => {
  it.each(['/financas', '/configuracoes'])('is reached from %s', async (path) => {
    renderAt(path);

    await userEvent.click(await screen.findByRole('link', { name: copy.title }));

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
  });

  it('lists the tags in use by name, and not the archived ones', async () => {
    await seedTag('old', 'Antiga', 'antiga', { archived_at: '2026-03-02T00:00:00.000Z' });
    renderAt('/configuracoes/etiquetas');

    const list = await screen.findByRole('list', { name: copy.title });
    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('listitem')
          .map((row) => row.textContent),
      ).toEqual(['Reforma', 'Viajem']),
    );
  });

  it('changes the color', async () => {
    const form = await openTag('Reforma');

    await userEvent.click(within(form).getByRole('radio', { name: ptBR.memberColors['#1565c0'] }));
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () => expect((await db.tags.get(WORKS))?.color).toBe('#1565c0'));
  });

  it('renames: the list shows the new name and not the old one', async () => {
    const form = await openTag('Viajem');

    await typeName(form, 'Viagem');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(await screen.findByRole('button', { name: copy.editTag('Viagem') })).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.editTag('Viajem') })).toBeNull(),
    );
  });

  it('asks before joining two tags, and does nothing until the second tap', async () => {
    await seedTag(TRIP, 'Viagem', 'viagem');
    const form = await openTag('Viajem');

    await typeName(form, 'viagem');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByText(copy.willJoin('Viagem'))).toBeTruthy();
    expect(await db.outbox.count()).toBe(0);
    await userEvent.click(within(form).getByRole('button', { name: copy.join }));
    await waitFor(async () => expect((await db.tags.get(TYPO))?.archived_at).not.toBeNull());
  });

  it('does not offer a color while joining, since the tag that is joined keeps its own', async () => {
    await seedTag(TRIP, 'Viagem', 'viagem');
    const form = await openTag('Viajem');

    await typeName(form, 'viagem');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).queryByRole('radio')).toBeNull();
  });

  it('keeps the form open and says so when the local save fails', async () => {
    const form = await openTag('Viajem');
    await typeName(form, 'Viagem');
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('quota'));

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect((await within(form).findByRole('alert')).textContent).toBe(copy.saveFailed);
    expect(screen.getByRole('dialog', { name: copy.editTitle })).toBeTruthy();
  });

  it('typing another name after being asked takes the question back', async () => {
    await seedTag(TRIP, 'Viagem', 'viagem');
    const form = await openTag('Viajem');
    await typeName(form, 'viagem');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await typeName(form, 'Reforma');

    expect(within(form).queryByRole('button', { name: copy.join })).toBeNull();
  });

  it.each([
    ['', copy.problems.blank],
    ['   ', copy.problems.blank],
  ])('SEG-02: refuses %j and keeps the form open', async (typed, message) => {
    const form = await openTag('Viajem');

    await typeName(form, typed);
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(message);
    expect(await db.outbox.count()).toBe(0);
  });

  it('archives, saying what that does, and reactivates from the archived list', async () => {
    const form = await openTag('Reforma');
    expect(within(form).getByText(copy.archiveHint)).toBeTruthy();

    await userEvent.click(within(form).getByRole('button', { name: copy.archive }));
    await userEvent.click(await screen.findByRole('button', { name: copy.unarchive('Reforma') }));

    expect(await screen.findByRole('button', { name: copy.editTag('Reforma') })).toBeTruthy();
  });

  it('says where tags come from when there are none', async () => {
    await db.tags.clear();
    await db.meta.bulkPut([
      { key: EPOCH_KEY, value: 'epoch-1' },
      { key: DOWNLOAD_COMPLETE_KEY, value: true },
      { key: CURSOR_TABLES_KEY, value: [...SYNC_TABLES] },
    ]);
    renderAt('/configuracoes/etiquetas');

    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('SEG-03: shows a name as text, never as markup', async () => {
    await seedTag('markup', '<img src=x>', '<img src=x>');
    renderAt('/configuracoes/etiquetas');

    expect(await screen.findByText('<img src=x>')).toBeTruthy();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});
