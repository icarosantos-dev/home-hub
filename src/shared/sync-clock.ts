/** First wait after a failed sync attempt, in milliseconds. */
export const BACKOFF_BASE_MS = 2_000;
/** Longest wait between sync attempts, in milliseconds: the queue keeps trying, never gives up (SEG-08). */
export const BACKOFF_MAX_MS = 5 * 60_000;
const MAX_DOUBLINGS = 30;

/**
 * The `client_updated_at` of an edit: the device time, but always at least 1 ms after the edit the device already
 * knows, so editing something just seen wins even when the clock is a bit behind (docs/04 › Relógio do aparelho).
 */
export function nextClientUpdatedAt(now: Date, currentClientUpdatedAt: string | undefined): string {
  const known =
    currentClientUpdatedAt === undefined ? -Infinity : Date.parse(currentClientUpdatedAt);
  return new Date(Math.max(now.getTime(), known + 1)).toISOString();
}

/** How long to wait before the next sync attempt after `failedAttempts` failures in a row: doubles up to a limit. */
export function backoffDelayMs(failedAttempts: number): number {
  const doublings = Math.min(Math.max(failedAttempts, 0), MAX_DOUBLINGS);
  return Math.min(BACKOFF_BASE_MS * 2 ** doublings, BACKOFF_MAX_MS);
}

/** `client_updated_at` of a record the app generates, so any human edit of it wins (docs/04). */
export const GENERATED_CLIENT_UPDATED_AT = '1970-01-01T00:00:00Z';
