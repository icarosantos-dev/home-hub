import { getSync, postSync } from '../api/sync';
import { db } from '../db/database';
import { SyncManager } from './sync-manager';

/** Who to tell when the server says this app is too old; set by the component that can update the service worker. */
export const outdatedHandler: { current: (() => void) | null } = { current: null };

/** The one sync manager of the app: screens, sign-out and the provider all talk to it (SYNC-01). */
export const appSync = new SyncManager({
  database: db,
  api: { getSync, postSync },
  now: () => new Date(),
  events: window,
  onOutdated: () => outdatedHandler.current?.(),
});

// Every change saved on this device wakes the sync, which waits a moment so a burst of taps is one request.
db.outbox.hook('creating', () => {
  appSync.notifyChange();
});
