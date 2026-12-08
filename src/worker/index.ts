import { Hono } from 'hono';
import { handleNotFound, handleUnexpectedError } from './errors';
import { securityHeaders } from './middleware/security-headers';
import { writeGuards } from './middleware/write-guards';
import { authRoutes } from './routes/auth';
import { meRoutes } from './routes/me';

const app = new Hono();

app.use('/api/*', securityHeaders);
app.use('/api/*', ...writeGuards);

/** Smoke-test endpoint: static answer, never touches the database (SEG-07). */
app.get('/api/health', (context) => context.json({ status: 'ok' }));

app.route('/', authRoutes);
app.route('/', meRoutes);

app.notFound(handleNotFound);
app.onError(handleUnexpectedError);

export default app;
