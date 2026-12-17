import { createMiddleware } from 'hono/factory';
import { CLIENT_SCHEMA_HEADER, MIN_CLIENT_SCHEMA } from '../../shared/schema-version';
import { ApiError } from '../errors';

/** Parses the app version header; anything that is not a plain positive integer counts as missing. */
export function readClientVersion(header: string | undefined): number {
  return header !== undefined && /^\d{1,6}$/.test(header) ? Number(header) : 0;
}

/**
 * An app older than the server's minimum (or one that does not say its version) gets 426, and keeps its queue:
 * it updates itself and tries again, instead of writing records the server cannot read (SYNC-01).
 */
export const requireCurrentClient = createMiddleware(async (context, next) => {
  if (readClientVersion(context.req.header(CLIENT_SCHEMA_HEADER)) < MIN_CLIENT_SCHEMA) {
    throw new ApiError(426, 'CLIENT_OUTDATED', 'Atualize o app para continuar sincronizando.');
  }
  await next();
});
