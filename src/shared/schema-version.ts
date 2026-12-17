/**
 * Version of the data contract this app build speaks. The server refuses (426) clients older than its own
 * minimum, so a stale installed app updates itself instead of writing records the server cannot read (SYNC-01).
 * Bump it only when an old client would write something wrong.
 */
export const CLIENT_SCHEMA_VERSION = 2;

/** First version that knows planned transactions; the download leaves them out for an older app (FIN-17). */
export const PLANNED_SINCE_SCHEMA = 2;

/** Oldest app version the server still accepts; a lower one gets 426 CLIENT_OUTDATED (SYNC-01). */
export const MIN_CLIENT_SCHEMA = 1;

/** Request header that carries {@link CLIENT_SCHEMA_VERSION} on every /api/sync call. */
export const CLIENT_SCHEMA_HEADER = 'X-Client-Schema';
