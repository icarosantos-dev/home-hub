import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_COLUMNS } from '../../../shared/backup-format';
import { HomeHubDatabase } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import type { SyncStatus } from '../../lib/sync/sync-manager';
import { collectBackup } from './collect-backup';

const NOW = new Date('2026-03-01T12:00:00.000Z');
const ME = {
  user: {
    id: 'u1',
    email: 'membro-a@example.com',
    displayName: 'Membro A',
    color: '#c2185b',
    theme: { themeId: 'tema-a' },
    mustChangePassword: false,
  },
  household: { id: 'h1', name: 'Casa', currency: 'BRL', timezone: 'America/Sao_Paulo' },
  members: [
    {
      id: 'u1',
      email: 'membro-a@example.com',
      displayName: 'Membro A',
      color: '#c2185b',
      theme: { themeId: 'tema-a' },
      mustChangePassword: false,
    },
  ],
};

let database: HomeHubDatabase;

/** A row as the server sends it: every column of the table filled. */
function serverRow(table: 'shopping_lists' | 'shopping_items', id: string, seq: number) {
  const row: Record<string, string | number | null> = {};
  for (const column of BACKUP_COLUMNS[table]) row[column] = null;
  return {
    ...row,
    id,
    household_id: 'h1',
    created_by: 'u1',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    server_seq: seq,
    name: id,
    kind: 'custom',
    list_id: 'l1',
    name_key: id,
  };
}

/** The dependencies of the collector for a device that syncs fine. */
function deps(overrides: { status?: SyncStatus; onSync?: () => void } = {}) {
  return {
    database,
    me: ME,
    now: NOW,
    syncNow: () => {
      overrides.onSync?.();
      return Promise.resolve();
    },
    status: () => overrides.status ?? 'idle',
  };
}

describe('collectBackup', () => {
  beforeEach(async () => {
    database = new HomeHubDatabase('collect-backup');
    await database.shopping_lists.put(serverRow('shopping_lists', 'l1', 1) as never);
    await database.shopping_items.bulkPut([
      serverRow('shopping_items', 'i1', 2),
      { ...serverRow('shopping_items', 'i2', 3), deleted_at: '2026-02-01T00:00:00.000Z' },
    ] as never);
  });
  afterEach(async () => {
    await database.delete();
  });

  it('GER-05: syncs first, then exports every record of the device, deleted ones included', async () => {
    let synced = false;

    const outcome = await collectBackup(deps({ onSync: () => (synced = true) }));

    expect(synced).toBe(true);
    expect(outcome.kind).toBe('ready');
    if (outcome.kind !== 'ready') return;
    expect(outcome.file.counts).toEqual({
      shopping_lists: 1,
      shopping_items: 2,
      accounts: 0,
      categories: 0,
      credit_cards: 0,
      tags: 0,
      recurring_rules: 0,
      transactions: 0,
      chores: 0,
      chore_completions: 0,
    });
    expect(outcome.file.household.id).toBe('h1');
    expect(outcome.file.members.map((member) => member.email)).toEqual(['membro-a@example.com']);
    expect(JSON.stringify(outcome.file)).not.toContain('mustChangePassword');
  });

  it('GER-05: with changes still waiting to be sent it does not export, so the file is never incomplete', async () => {
    await saveRecord(
      'shopping_items',
      { id: 'i9', list_id: 'l1', name: 'Novo', name_key: 'novo' },
      NOW,
      database,
    );

    expect(await collectBackup(deps())).toEqual({ kind: 'not-synced' });
  });

  it.each<SyncStatus>(['offline', 'syncing', 'signin-required', 'outdated', 'updating'])(
    'GER-05: with the sync in state %s it does not export',
    async (status) => {
      expect(await collectBackup(deps({ status }))).toEqual({ kind: 'not-synced' });
    },
  );

  it('GER-05: a record that lacks columns the server fills is reported, never exported half-empty', async () => {
    await database.shopping_items.put({
      id: 'i8',
      list_id: 'l1',
      name: 'Sem servidor',
      created_at: '2026-01-01T00:00:00.000Z',
      client_updated_at: '2026-01-01T00:00:00.000Z',
    });

    expect(await collectBackup(deps())).toEqual({ kind: 'incomplete' });
  });
});
