import { backoffDelayMs } from '../../../shared/sync-clock';
import { syncOnce, type SyncDeps, type SyncOptions, type SyncResult } from './sync-engine';

/** Wait after a change before syncing, so a burst of taps is one request (docs/06). */
export const SYNC_DEBOUNCE_MS = 1_000;
/** After this many server errors in a row on a send, mutations go one at a time so one cannot block the rest. */
export const SYNC_SINGLE_AFTER_SERVER_ERRORS = 3;
const SERVER_ERROR_FROM = 500;

/** What the member sees: synced, working, away, signed out, updating or too old. */
export type SyncStatus =
  'idle' | 'syncing' | 'offline' | 'signin-required' | 'updating' | 'outdated';

type Listener = (status: SyncStatus) => void;

export interface SyncManagerOptions extends SyncDeps {
  /** The engine; replaced in tests. */
  run?: (deps: SyncDeps, options?: SyncOptions) => Promise<SyncResult>;
  /** Where `online`, `focus` and `visibilitychange` arrive; the window in the app. */
  events: EventTarget;
  /** Called once per app open when the server says this app is too old: update the service worker and reload. */
  onOutdated: () => void;
}

/**
 * Decides when to sync (SYNC-01): on open, when the connection returns, when the app gets focus, 1 s after a
 * change and when a held delete's undo window ends. Never two runs at once; failures retry with a growing wait and
 * never give up, and nothing here can lose the queue (SEG-08).
 */
export class SyncManager {
  status: SyncStatus = 'idle';
  private readonly options: SyncManagerOptions;
  private readonly listeners = new Set<Listener>();
  private running = false;
  private current: Promise<void> | null = null;
  private again = false;
  private stopped = true;
  private failures = 0;
  private serverErrors = 0;
  private updateTried = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  /** Keeps the dependencies; nothing runs until `start`. */
  constructor(options: SyncManagerOptions) {
    this.options = options;
  }

  /** Starts listening and syncs once. */
  start(): void {
    this.stopped = false;
    this.options.events.addEventListener('online', this.onOnline);
    this.options.events.addEventListener('focus', this.onFocus);
    this.options.events.addEventListener('visibilitychange', this.onVisible);
    void this.syncNow();
  }

  /** Stops listening and cancels every timer; the queue is untouched. */
  stop(): void {
    this.stopped = true;
    this.again = false;
    this.options.events.removeEventListener('online', this.onOnline);
    this.options.events.removeEventListener('focus', this.onFocus);
    this.options.events.removeEventListener('visibilitychange', this.onVisible);
    this.clearTimers();
  }

  /** Calls `listener` whenever the status changes; returns the function that stops it. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A local change was saved: sync soon, once for a burst of changes. */
  notifyChange(): void {
    if (this.stopped) return;
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => void this.syncNow(), SYNC_DEBOUNCE_MS);
  }

  /** Signed in again after an expired session: the retained queue goes out. */
  resume(): void {
    void this.syncNow();
  }

  /** Runs a sync now, or right after the one in progress; resolves when that whole run, extra pass included, is over. */
  syncNow(): Promise<void> {
    if (this.running && this.current !== null) {
      this.again = true;
      return this.current;
    }
    this.running = true;
    this.clearTimers();
    this.current = this.runUntilQuiet();
    return this.current;
  }

  /**
   * Runs the engine and plans the held deletes, again for as long as someone asked for another pass: a request
   * that arrives during either step must not be lost.
   */
  private async runUntilQuiet(): Promise<void> {
    try {
      do {
        this.again = false;
        await this.runOnce();
        await this.scheduleHeldDeletes();
      } while (this.again);
    } catch {
      // A local database failure must not become an unhandled error: it counts as a failed attempt, tried again later.
      if (!this.stopped) this.handle({ kind: 'offline', failedOn: 'push' });
    } finally {
      this.running = false;
      this.current = null;
    }
  }

  /** The connection came back: forget the failures so far and sync now. */
  private readonly onOnline = (): void => {
    this.failures = 0;
    void this.syncNow();
  };

  /** The app got focus: sync, unless the member still has to sign in. */
  private readonly onFocus = (): void => {
    if (this.status !== 'signin-required') void this.syncNow();
  };

  /** The tab became visible again: same as getting focus. */
  private readonly onVisible = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') this.onFocus();
  };

  /** One engine run and what to do next. */
  private async runOnce(): Promise<void> {
    this.setStatus('syncing');
    const run = this.options.run ?? syncOnce;
    const batchSize = this.serverErrors >= SYNC_SINGLE_AFTER_SERVER_ERRORS ? 1 : undefined;
    this.handle(await run(this.options, { batchSize }));
  }

  /** Moves the status and the retry plan from the result of a run. */
  private handle(result: SyncResult): void {
    if (result.kind === 'done') {
      this.failures = 0;
      this.serverErrors = 0;
      this.setStatus('idle');
    } else if (result.kind === 'offline') {
      this.serverErrors =
        result.failedOn === 'push' && (result.status ?? 0) >= SERVER_ERROR_FROM
          ? this.serverErrors + 1
          : 0;
      this.setStatus('offline');
      this.scheduleRetry();
    } else if (result.kind === 'unauthorized') {
      this.setStatus('signin-required');
    } else {
      this.handleOutdated();
    }
  }

  /** The app is too old: update once, then only show the button (no reload loop, docs/06). */
  private handleOutdated(): void {
    if (this.updateTried) {
      this.setStatus('outdated');
      return;
    }
    this.updateTried = true;
    this.setStatus('updating');
    this.options.onOutdated();
  }

  /** Tries again after a wait that grows with each failure. */
  private scheduleRetry(): void {
    const delay = backoffDelayMs(this.failures);
    this.failures += 1;
    if (this.stopped) return;
    this.retryTimer = setTimeout(() => void this.syncNow(), delay);
  }

  /** If a delete is waiting out its undo window, syncs when the window ends. */
  private async scheduleHeldDeletes(): Promise<void> {
    if (this.stopped) return;
    const nowMs = this.options.now().getTime();
    const held = await this.options.database.outbox
      .filter((entry) => entry.holdUntil !== null && entry.holdUntil > nowMs)
      .toArray();
    if (held.length === 0 || this.stopped) return;
    const next = Math.min(...held.map((entry) => entry.holdUntil as number));
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => void this.syncNow(), next - nowMs);
  }

  /** Cancels the timers that would start a run. */
  private clearTimers(): void {
    clearTimeout(this.retryTimer);
    clearTimeout(this.debounceTimer);
    clearTimeout(this.holdTimer);
  }

  /** Changes the status and tells the listeners, only when it really changed. */
  private setStatus(status: SyncStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }
}
