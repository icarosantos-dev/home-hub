import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('GET /api/health', () => {
  it('SEG-07: health responds 200 with a static ok payload and no data access', async () => {
    const response = await exports.default.fetch('https://app.example.com/api/health');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('SEG-07: health is not cacheable, so the smoke test always hits the Worker', async () => {
    const response = await exports.default.fetch('https://app.example.com/api/health');

    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('SEG-11: unknown API routes answer a generic 404 without internals', async () => {
    const response = await exports.default.fetch('https://app.example.com/api/nope');

    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe('NOT_FOUND');
  });
});
