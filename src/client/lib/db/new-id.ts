import { uuidV7 } from '../../../shared/uuid';

const UUID_RANDOM_BYTES = 10;

/** A new record id: time-ordered and made on the device, so offline records never collide (docs/04). */
export function newId(now: Date): string {
  return uuidV7(now.getTime(), crypto.getRandomValues(new Uint8Array(UUID_RANDOM_BYTES)));
}
