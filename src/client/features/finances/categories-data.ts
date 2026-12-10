import {
  DEFAULT_CATEGORIES,
  defaultCategoryId,
  type Category,
  type CategoryKind,
} from '../../../shared/categories';
import { GENERATED_CLIENT_UPDATED_AT } from '../../../shared/sync-clock';
import { db, type HomeHubDatabase } from '../../lib/db/database';
import { newId } from '../../lib/db/new-id';
import { saveGeneratedRecord, saveRecord } from '../../lib/db/outbox';
import { hasDownloaded } from '../../lib/sync/sync-engine';

/** What the category form saves (FIN-06). */
export type CategoryDraft = Pick<Category, 'name' | 'icon' | 'color'>;

/**
 * Creates the default categories this device lacks (FIN-06). It does nothing until a download that included the
 * categories finished, so the ones the other phone made or changed are already here and an older server never gets
 * them; it runs in one transaction with that check, so a sign-out at the same moment leaves nothing behind.
 */
export async function ensureDefaultCategories(
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.categories, database.outbox, database.unsent, database.meta],
    async () => {
      if (!(await hasDownloaded('categories', database))) return;
      for (const { key, ...category } of DEFAULT_CATEGORIES) {
        await saveGeneratedRecord(
          'categories',
          {
            ...category,
            id: defaultCategoryId(householdId, { kind: category.kind, key }),
            archived_at: null,
          },
          now,
          GENERATED_CLIENT_UPDATED_AT,
          database,
        );
      }
    },
  );
}

/** Creates a category of a kind; it works offline (FIN-06). */
export async function createCategory(
  kind: CategoryKind,
  draft: CategoryDraft,
  now: Date,
): Promise<void> {
  const record = { id: newId(now), kind, ...draft, sort_order: 0, archived_at: null };
  await saveRecord('categories', record, now);
}

/** Changes name, icon or color; the kind never changes (FIN-06). */
export async function editCategory(
  categoryId: string,
  draft: CategoryDraft,
  now: Date,
): Promise<void> {
  await saveRecord('categories', { id: categoryId, ...draft }, now);
}

/** Puts a category away without touching what already uses it (FIN-06). */
export async function archiveCategory(categoryId: string, now: Date): Promise<void> {
  await saveRecord('categories', { id: categoryId, archived_at: now.toISOString() }, now);
}

/** Brings an archived category back (FIN-06). */
export async function unarchiveCategory(categoryId: string, now: Date): Promise<void> {
  await saveRecord('categories', { id: categoryId, archived_at: null }, now);
}
