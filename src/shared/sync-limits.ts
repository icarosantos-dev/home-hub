/** Rows read per table in one GET /api/sync page (SYNC-01). */
export const SYNC_PAGE_SIZE = 200;

/** Most mutations accepted in one POST /api/sync (SEG-02); the client splits its outbox into batches this size. */
export const MAX_MUTATIONS_PER_BATCH = 10;

/** Largest request body accepted by any write route, in bytes (SEG-02). */
export const MAX_BODY_BYTES = 64 * 1024;

/** How long a delete waits in the outbox so the member can still undo it, in milliseconds (COMP-05, COMP-11). */
export const UNDO_WINDOW_MS = 5000;

/** Largest manual position of an account or category (SEG-02). */
export const MAX_SORT_ORDER = 10_000;
