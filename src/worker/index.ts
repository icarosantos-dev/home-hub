import { Hono } from 'hono';
import { handleUnexpectedError } from './errors';
import { runPbkdf2Measurement } from './r06-measurement';

const app = new Hono();

/** Smoke-test endpoint: static answer, never touches the database (SEG-07). */
app.get('/api/health', (context) => {
  context.header('Cache-Control', 'no-store');
  return context.json({ status: 'ok' });
});

/** TEMPORARY (R-06): one PBKDF2 run so the CPU cost can be measured in production. */
app.get('/api/r06-measurement', async (context) => {
  context.header('Cache-Control', 'no-store');
  return context.json({ ok: true, iterations: await runPbkdf2Measurement() });
});

/** Generic 404 for any other API route: no internals leaked (SEG-11). */
app.notFound((context) => context.json({ code: 'NOT_FOUND' }, 404));

app.onError(handleUnexpectedError);

export default app;
