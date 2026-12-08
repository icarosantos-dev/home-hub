import { Hono } from 'hono';
import { handleUnexpectedError } from './errors';

const app = new Hono();

/** Smoke-test endpoint: static answer, never touches the database (SEG-07). */
app.get('/api/health', (context) => {
  context.header('Cache-Control', 'no-store');
  return context.json({ status: 'ok' });
});

/** Generic 404 for any other API route: no internals leaked (SEG-11). */
app.notFound((context) => context.json({ code: 'NOT_FOUND' }, 404));

app.onError(handleUnexpectedError);

export default app;
