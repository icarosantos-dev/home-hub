import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { handleUnexpectedError } from './errors';

describe('handleUnexpectedError', () => {
  it('SEG-11: unexpected errors answer a generic 500 without message or stack', async () => {
    const app = new Hono();
    app.onError(handleUnexpectedError);
    app.get('/boom', () => {
      throw new Error('secret detail membro-a@example.com');
    });

    const response = await app.request('/boom');

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: 'INTERNAL_ERROR' });
  });
});
