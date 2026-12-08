import type { Context } from 'hono';

/** Answers any unexpected error with a generic body: no message, stack or SQL reaches the client (SEG-11). */
export function handleUnexpectedError(_error: Error, context: Context): Response {
  return context.json({ code: 'INTERNAL_ERROR' }, 500);
}
