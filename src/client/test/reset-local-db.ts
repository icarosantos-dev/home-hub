import { db } from '../lib/db/database';

/** Test only: gives the next test an empty local database. The app itself never deletes it (docs/06). */
export async function resetLocalDatabase(): Promise<void> {
  db.close();
  await db.delete();
  await db.open();
}
