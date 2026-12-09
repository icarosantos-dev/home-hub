import { Hono } from 'hono';
import { handleNotFound, handleUnexpectedError } from './errors';
import { securityHeaders } from './middleware/security-headers';
import { writeGuards } from './middleware/write-guards';
import { authRouter } from './routes/auth';
import { meRouter } from './routes/me';
import { syncRouter } from './routes/sync';

const app = new Hono();

app.use('/api/*', securityHeaders);
app.use('/api/*', ...writeGuards);

/** Smoke-test endpoint: static answer, never touches the database (SEG-07). */
app.get('/api/health', (context) => context.json({ status: 'ok' }));

app.route('/', authRouter);
app.route('/', meRouter);
app.route('/', syncRouter);

app.notFound(handleNotFound);
app.onError(handleUnexpectedError);

export default app;
