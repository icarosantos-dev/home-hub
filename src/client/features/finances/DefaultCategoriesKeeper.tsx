import { useAfterEachSync } from '../sync/useAfterEachSync';
import { ensureDefaultCategories } from './categories-data';

/** Renders nothing. When a sync finishes, creates the default categories this device still lacks (FIN-06). */
export function DefaultCategoriesKeeper() {
  useAfterEachSync(ensureDefaultCategories);
  return null;
}
