import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('GET /api/r06-measurement (temporary, risk R-06)', () => {
  it('R-06: runs PBKDF2-SHA-256 with 100000 iterations on a fixed dummy value and answers ok', async () => {
    const response = await exports.default.fetch('https://app.example.com/api/r06-measurement');

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true, iterations: 100000 });
  });
});
