import { describe, expect, it } from 'vitest';
import { backoffDelayMs, BACKOFF_BASE_MS, BACKOFF_MAX_MS, nextClientUpdatedAt } from './sync-clock';

const NOW = new Date('2026-01-01T12:00:00.000Z');

describe('nextClientUpdatedAt', () => {
  it('SYNC-01: uses the device time for a new record', () => {
    expect(nextClientUpdatedAt(NOW, undefined)).toBe('2026-01-01T12:00:00.000Z');
  });

  it('SYNC-01: uses the device time when it is after the stored edit', () => {
    expect(nextClientUpdatedAt(NOW, '2026-01-01T11:59:59.999Z')).toBe('2026-01-01T12:00:00.000Z');
  });

  it('SYNC-01: is always 1 ms after the stored edit when the clock is behind', () => {
    expect(nextClientUpdatedAt(NOW, '2026-01-01T12:30:00.000Z')).toBe('2026-01-01T12:30:00.001Z');
  });

  it('SYNC-01: is 1 ms after the stored edit when both are the same instant', () => {
    expect(nextClientUpdatedAt(NOW, '2026-01-01T12:00:00.000Z')).toBe('2026-01-01T12:00:00.001Z');
  });

  it('SYNC-01: understands a stored time written without milliseconds', () => {
    expect(nextClientUpdatedAt(NOW, '2026-01-01T12:00:00Z')).toBe('2026-01-01T12:00:00.001Z');
  });
});

describe('backoffDelayMs', () => {
  it('SEG-08: starts at the base delay and doubles at each failed attempt', () => {
    expect(backoffDelayMs(0)).toBe(BACKOFF_BASE_MS);
    expect(backoffDelayMs(1)).toBe(BACKOFF_BASE_MS * 2);
    expect(backoffDelayMs(2)).toBe(BACKOFF_BASE_MS * 4);
  });

  it('SEG-08: never waits longer than the maximum, however many attempts failed', () => {
    expect(backoffDelayMs(20)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelayMs(1_000)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelayMs(Number.MAX_SAFE_INTEGER)).toBe(BACKOFF_MAX_MS);
  });

  it('SEG-08: treats a negative attempt like the first', () => {
    expect(backoffDelayMs(-3)).toBe(BACKOFF_BASE_MS);
  });

  it('SEG-08: reaches the maximum exactly when doubling passes it', () => {
    const attempts = Array.from({ length: 12 }, (_, attempt) => backoffDelayMs(attempt));

    expect(attempts).toEqual([...attempts].sort((a, b) => a - b));
    expect(attempts.at(-1)).toBe(BACKOFF_MAX_MS);
  });
});
