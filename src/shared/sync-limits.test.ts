import { describe, expect, it } from 'vitest';
import { CLIENT_SCHEMA_HEADER, CLIENT_SCHEMA_VERSION } from './schema-version';
import {
  MAX_BODY_BYTES,
  MAX_MUTATIONS_PER_BATCH,
  SYNC_PAGE_SIZE,
  UNDO_WINDOW_MS,
} from './sync-limits';

describe('sync limits', () => {
  it('SYNC-01: pages by 200 rows per table and batches by 10 mutations', () => {
    expect(SYNC_PAGE_SIZE).toBe(200);
    expect(MAX_MUTATIONS_PER_BATCH).toBe(10);
  });

  it('SEG-02: caps the request body at 64 KB', () => {
    expect(MAX_BODY_BYTES).toBe(64 * 1024);
  });

  it('COMP-05: keeps deletes in the outbox for 5 seconds so they can be undone', () => {
    expect(UNDO_WINDOW_MS).toBe(5000);
  });

  it('SYNC-01: the app schema version is a positive integer', () => {
    expect(Number.isInteger(CLIENT_SCHEMA_VERSION)).toBe(true);
    expect(CLIENT_SCHEMA_VERSION).toBeGreaterThan(0);
  });
});

describe('schema header', () => {
  it('SYNC-01: the header that carries the client schema version is X-Client-Schema', () => {
    expect(CLIENT_SCHEMA_HEADER).toBe('X-Client-Schema');
  });
});
