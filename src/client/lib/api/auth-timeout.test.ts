import { afterEach, describe, expect, it, vi } from 'vitest';
import { FETCH_ME_TIMEOUT_MS, fetchMe } from './auth';

describe('fetchMe on a connection that never answers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('PWA-01: gives up after a few seconds and reports offline, so the app opens from the remembered member', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );

    const outcome = fetchMe();
    await vi.advanceTimersByTimeAsync(FETCH_ME_TIMEOUT_MS + 1);

    expect(await outcome).toEqual({ kind: 'offline' });
  });

  it('PWA-01: does not give up early while the server is still answering', async () => {
    vi.useFakeTimers();
    let aborted = false;
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
      init?.signal?.addEventListener('abort', () => {
        aborted = true;
      });
      return new Promise(() => undefined);
    });

    void fetchMe();
    await vi.advanceTimersByTimeAsync(FETCH_ME_TIMEOUT_MS - 1);

    expect(aborted).toBe(false);
  });
});
