import { SYNC_TABLES } from '../../../shared/schemas/sync';
import {
  CURSOR_KEY,
  CURSOR_TABLES_KEY,
  db,
  DOWNLOAD_COMPLETE_KEY,
  EPOCH_KEY,
  recordsOf,
  type HomeHubDatabase,
} from './database';
import { pendingCount } from './outbox';

const OWNER_KEY = 'ownerUserId';
const SYNC_META_KEYS = [CURSOR_KEY, EPOCH_KEY, CURSOR_TABLES_KEY, DOWNLOAD_COMPLETE_KEY];

export type ClaimOutcome = { kind: 'ok' } | { kind: 'blocked'; pending: number };
export type SignOutOutcome = { kind: 'cleared' } | { kind: 'blocked'; pending: number };

/**
 * Empties the synced copy, the cursor and the epoch. Only called when the queue and the not-sent list are empty,
 * and it never touches them (CLAUDE.md rule 8).
 */
async function clearSyncedCopy(database: HomeHubDatabase): Promise<void> {
  await Promise.all(SYNC_TABLES.map((table) => recordsOf(table, database).clear()));
  await database.meta.bulkDelete(SYNC_META_KEYS);
}

/**
 * One member per device (docs/06): the first to sign in owns it. Another member is refused, with nothing discarded,
 * while changes still wait in the queue or in the not-sent list; with nothing pending they start from a clean copy.
 */
export async function claimDevice(
  userId: string,
  database: HomeHubDatabase = db,
): Promise<ClaimOutcome> {
  return database.transaction('rw', database.tables, async () => {
    const owner = (await database.meta.get(OWNER_KEY))?.value;
    if (owner !== undefined && owner !== userId) {
      const { total } = await pendingCount(database);
      if (total > 0) return { kind: 'blocked', pending: total } as const;
      await clearSyncedCopy(database);
    }
    await database.meta.put({ key: OWNER_KEY, value: userId });
    return { kind: 'ok' } as const;
  });
}

/**
 * Signing out: clears the member's data only when nothing is pending. Otherwise it clears nothing and says how many
 * changes still wait, so the screen can ask the member to connect (AUTH-03).
 */
export async function clearDeviceForSignOut(
  database: HomeHubDatabase = db,
): Promise<SignOutOutcome> {
  return database.transaction('rw', database.tables, async () => {
    const { total } = await pendingCount(database);
    if (total > 0) return { kind: 'blocked', pending: total } as const;
    await clearSyncedCopy(database);
    await database.meta.delete(OWNER_KEY);
    return { kind: 'cleared' } as const;
  });
}
