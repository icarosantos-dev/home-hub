import { Hono } from 'hono';
import { z } from 'zod';
import { postSyncBodySchema } from '../../shared/schemas/sync';
import { ApiError } from '../errors';
import { CLIENT_SCHEMA_HEADER } from '../../shared/schema-version';
import { readClientVersion, requireCurrentClient } from '../middleware/client-version';
import { requireSession, type SessionEnv } from '../middleware/session';
import { applyMutations } from '../services/sync/apply-mutations';
import { readChanges } from '../services/sync/read-changes';
import { readJsonBody } from './read-json-body';

export const syncRouter = new Hono<SessionEnv>();
syncRouter.use('/api/sync', requireSession);
syncRouter.use('/api/sync', requireCurrentClient);

/** The cursor of GET /api/sync: a whole number, absent meaning the initial load. */
const sinceSchema = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/** GET /api/sync?since=N: the household's changes after the cursor, one page at a time (SYNC-01). */
syncRouter.get('/api/sync', async (context) => {
  const rawSince = context.req.query('since');
  const since =
    rawSince === undefined ? { success: true, data: 0 } : sinceSchema.safeParse(rawSince);
  if (!since.success || rawSince === '') {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  const { householdId } = context.get('session');
  const clientSchema = readClientVersion(context.req.header(CLIENT_SCHEMA_HEADER));
  return context.json(
    await readChanges(context.env.DB, householdId, since.data as number, { clientSchema }),
  );
});

/** POST /api/sync: applies up to 10 mutations of the outbox and answers each one (SYNC-01). */
syncRouter.post('/api/sync', async (context) => {
  const { householdId, userId } = context.get('session');
  const body = await readJsonBody(context, postSyncBodySchema);
  const outcome = await applyMutations(
    context.env.DB,
    { householdId, userId },
    body.mutations,
    new Date(),
  );
  return context.json(outcome);
});
