import { useAfterEachSync } from '../sync/useAfterEachSync';
import { ensureFixedLists } from './shopping-data';

/**
 * Renders nothing. When a sync finishes, creates Mercado and Farmácia if this device still lacks them, so the lists
 * the other phone made are already here and the app never makes a competing copy (COMP-01, docs/04).
 */
export function FixedListsKeeper() {
  useAfterEachSync(ensureFixedLists);
  return null;
}
