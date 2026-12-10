import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backoffDelayMs } from '../../../shared/sync-clock';
import { HomeHubDatabase } from '../db/database';
import { SYNC_DEBOUNCE_MS, SYNC_SINGLE_AFTER_SERVER_ERRORS, SyncManager } from './sync-manager';
import type { SyncResult } from './sync-engine';

let database: HomeHubDatabase;
let databaseNumber = 0;
let results: SyncResult[];
let calls: { batchSize?: number }[];
let events: EventTarget;
let clock = new Date('2026-01-01T12:00:00.000Z');

/** A manager whose runs answer from `results`, in order (the last one repeats). */
function makeManager(onOutdated = vi.fn()) {
  const run = vi.fn((_deps: unknown, options?: { batchSize?: number }) => {
    calls.push({ batchSize: options?.batchSize });
    return Promise.resolve(
      results.length > 1 ? (results.shift() as SyncResult) : (results[0] as SyncResult),
    );
  });
  const manager = new SyncManager({
    database,
    api: { getSync: vi.fn(), postSync: vi.fn() },
    now: () => clock,
    run,
    events,
    onOutdated,
  });
  return { manager, run, onOutdated };
}

/** Lets pending promises and local database work settle without moving the fake clock. */
async function settle() {
  for (let turn = 0; turn < 5; turn += 1) {
    await vi.advanceTimersByTimeAsync(0);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe('SyncManager', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    databaseNumber += 1;
    database = new HomeHubDatabase(`manager-${databaseNumber}`);
    results = [{ kind: 'done' }];
    calls = [];
    events = new EventTarget();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await database.delete();
  });

  it('SYNC-01: syncs when it starts', async () => {
    const { manager, run } = makeManager();

    manager.start();
    await settle();

    expect(run).toHaveBeenCalledTimes(1);
    expect(manager.status).toBe('idle');
    manager.stop();
  });

  it('GER-05: asking for a sync while one is running waits for it and for the pass that follows', async () => {
    const { manager, run } = makeManager();
    const releases: ((value: SyncResult) => void)[] = [];
    run.mockImplementationOnce(() => new Promise<SyncResult>((resolve) => releases.push(resolve)));
    manager.start();
    await settle();
    expect(manager.status).toBe('syncing');

    let finished = false;
    const waiting = manager.syncNow().then(() => (finished = true));
    await settle();
    expect(finished).toBe(false);
    releases[0]?.({ kind: 'done' });
    await waiting;

    expect(finished).toBe(true);
    expect(manager.status).toBe('idle');
    expect(run).toHaveBeenCalledTimes(2);
    manager.stop();
  });

  it('SYNC-01: a request that arrives while the run is wrapping up is not dropped', async () => {
    const { manager, run } = makeManager();
    const heldDeletes = database.outbox.filter.bind(database.outbox);
    // Asks for a sync exactly while the run looks for held deletes, its last step.
    vi.spyOn(database.outbox, 'filter').mockImplementationOnce((matches) => {
      void manager.syncNow();
      return heldDeletes(matches);
    });

    manager.start();
    await settle();

    expect(run).toHaveBeenCalledTimes(2);
    manager.stop();
  });

  it('SYNC-01: waits 1 s after a change, and many changes in a row make one run', async () => {
    const { manager, run } = makeManager();
    manager.start();
    await settle();
    run.mockClear();

    manager.notifyChange();
    await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS - 1);
    manager.notifyChange();
    await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS - 1);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(run).toHaveBeenCalledTimes(1);
    manager.stop();
  });

  it('SYNC-01: syncs when the connection comes back and when the app gets focus again', async () => {
    const { manager, run } = makeManager();
    manager.start();
    await settle();
    run.mockClear();

    events.dispatchEvent(new Event('online'));
    await settle();
    events.dispatchEvent(new Event('focus'));
    await settle();

    expect(run).toHaveBeenCalledTimes(2);
    manager.stop();
  });

  it('SYNC-01: never runs two syncs at once; a request during a run runs again right after it', async () => {
    const releases: ((value: SyncResult) => void)[] = [];
    const run = vi.fn(() => new Promise<SyncResult>((resolve) => releases.push(resolve)));
    const manager = new SyncManager({
      database,
      api: { getSync: vi.fn(), postSync: vi.fn() },
      now: () => clock,
      run,
      events,
      onOutdated: vi.fn(),
    });

    void manager.syncNow();
    await settle();
    void manager.syncNow();
    await settle();
    expect(run).toHaveBeenCalledTimes(1);
    releases.at(-1)?.({ kind: 'done' });
    await settle();

    expect(run).toHaveBeenCalledTimes(2);
    releases.at(-1)?.({ kind: 'done' });
    await settle();
    manager.stop();
  });

  it('SEG-08: after a failure it tries again later, waiting longer each time, and shows offline', async () => {
    results = [{ kind: 'offline', failedOn: 'push', status: 503 }];
    const { manager, run } = makeManager();

    manager.start();
    await settle();
    expect(manager.status).toBe('offline');
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(backoffDelayMs(0) - 1);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(backoffDelayMs(1) - 1);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(3);
    manager.stop();
  });

  it('SEG-08: a success clears the failures and shows synced again', async () => {
    results = [{ kind: 'offline', failedOn: 'push' }, { kind: 'done' }];
    const { manager } = makeManager();

    manager.start();
    await settle();
    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));

    expect(manager.status).toBe('idle');
    manager.stop();
  });

  it('SEG-08: coming back online skips the wait', async () => {
    results = [{ kind: 'offline', failedOn: 'push' }, { kind: 'done' }];
    const { manager, run } = makeManager();
    manager.start();
    await settle();

    events.dispatchEvent(new Event('online'));
    await settle();

    expect(run).toHaveBeenCalledTimes(2);
    expect(manager.status).toBe('idle');
    manager.stop();
  });

  it('SYNC-01: after repeated server errors on a send it sends one mutation at a time', async () => {
    results = [{ kind: 'offline', failedOn: 'push', status: 500 }];
    const { manager } = makeManager();
    manager.start();
    await settle();

    for (let attempt = 0; attempt < SYNC_SINGLE_AFTER_SERVER_ERRORS; attempt += 1) {
      await vi.advanceTimersByTimeAsync(backoffDelayMs(attempt));
    }

    expect(calls[0]?.batchSize).toBeUndefined();
    expect(calls.at(-1)?.batchSize).toBe(1);
    manager.stop();
  });

  it('SYNC-01: an expired session stops the retries and asks to sign in; resume goes on', async () => {
    results = [{ kind: 'unauthorized' }, { kind: 'done' }];
    const { manager, run } = makeManager();

    manager.start();
    await settle();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(manager.status).toBe('signin-required');
    expect(run).toHaveBeenCalledTimes(1);
    manager.resume();
    await settle();
    expect(run).toHaveBeenCalledTimes(2);
    expect(manager.status).toBe('idle');
    manager.stop();
  });

  it('SYNC-01: an old app asks to update once, and the second time shows the button without reloading', async () => {
    results = [{ kind: 'outdated' }];
    const onOutdated = vi.fn();
    const { manager } = makeManager(onOutdated);

    manager.start();
    await settle();
    expect(onOutdated).toHaveBeenCalledTimes(1);
    expect(manager.status).toBe('updating');

    await manager.syncNow();
    await manager.syncNow();

    expect(onOutdated).toHaveBeenCalledTimes(1);
    expect(manager.status).toBe('outdated');
    manager.stop();
  });

  it('COMP-11: a delete held for the undo window is sent as soon as the window ends', async () => {
    const { manager, run } = makeManager();
    await database.outbox.add({
      id: 'm1',
      table: 'shopping_items',
      op: 'delete',
      recordId: 'x',
      holdUntil: clock.getTime() + 5_000,
    });
    manager.start();
    await settle();
    run.mockClear();

    clock = new Date(clock.getTime() + 5_000);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(run).toHaveBeenCalledTimes(1);
    manager.stop();
  });

  it('SYNC-01: tells listeners when the status changes, and stops after unsubscribing', async () => {
    results = [{ kind: 'offline', failedOn: 'push' }];
    const { manager } = makeManager();
    const seen: string[] = [];
    const unsubscribe = manager.subscribe((status) => seen.push(status));

    manager.start();
    await settle();
    unsubscribe();
    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));

    expect(seen).toEqual(['syncing', 'offline']);
    manager.stop();
  });

  it('SEG-08: a failure inside the run is not an unhandled error: it counts as a failed attempt and is retried', async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('local database closed'))
      .mockResolvedValue({ kind: 'done' });
    const manager = new SyncManager({
      database,
      api: { getSync: vi.fn(), postSync: vi.fn() },
      now: () => clock,
      run,
      events,
      onOutdated: vi.fn(),
    });

    manager.start();
    await settle();
    expect(manager.status).toBe('offline');
    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));
    await settle();

    expect(manager.status).toBe('idle');
    manager.stop();
  });

  it('SYNC-01: stop removes the listeners and the timers', async () => {
    const { manager, run } = makeManager();
    manager.start();
    await settle();
    manager.stop();
    run.mockClear();

    events.dispatchEvent(new Event('online'));
    manager.notifyChange();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(run).not.toHaveBeenCalled();
  });
});
