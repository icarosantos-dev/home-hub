import { BACKUP_COLUMNS } from '../../shared/backup-format';
import { fixedListId, type FixedListKey } from '../../shared/shopping';
import { db } from '../lib/db/database';

const FIXED: readonly { key: FixedListKey; name: string; serverSeq: number }[] = [
  { key: 'market', name: 'Mercado', serverSeq: 901 },
  { key: 'pharmacy', name: 'Farmácia', serverSeq: 902 },
];

/**
 * Test only: puts Mercado and Farmácia in the local database exactly as a synced household has them (every server
 * column filled), so tests that are not about shopping do not find the app creating them, and queueing two
 * changes, after the first sync.
 */
export async function seedFixedLists(householdId: string): Promise<void> {
  const rows = FIXED.map(({ key, name, serverSeq }) => {
    const row: Record<string, string | number | null> = {};
    for (const column of BACKUP_COLUMNS.shopping_lists) row[column] = null;
    return {
      ...row,
      id: fixedListId(householdId, key),
      household_id: householdId,
      created_by: 'u1',
      created_at: '1970-01-01T00:00:00.000Z',
      updated_at: '1970-01-01T00:00:00.000Z',
      client_updated_at: '1970-01-01T00:00:00Z',
      server_seq: serverSeq,
      name,
      kind: 'fixed',
      fixed_key: key,
    };
  });
  await db.shopping_lists.bulkPut(rows as never);
}
