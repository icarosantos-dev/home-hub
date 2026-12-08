import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { ApiError } from '../errors';

/** Largest request body accepted (SEG-02, docs/07). */
export const MAX_BODY_BYTES = 64 * 1024;
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** CSRF defence: a write needs `Origin` equal to this host and a JSON content type (SEG-04). */
const requireSameOriginJson = createMiddleware(async (context, next) => {
  if (WRITE_METHODS.has(context.req.method)) {
    const origin = context.req.header('Origin');
    if (origin === undefined || origin !== new URL(context.req.url).origin) {
      throw new ApiError(403, 'FORBIDDEN_ORIGIN', 'Origem não permitida.');
    }
    const contentType = context.req.header('Content-Type') ?? '';
    if (!contentType.toLowerCase().startsWith('application/json')) {
      throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Envie os dados em JSON.');
    }
  }
  await next();
});

/** Refuses oversized bodies before they are read (SEG-02). */
const limitBodySize = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Pedido grande demais.');
  },
});

/** Guards every write: same origin, JSON only, bounded size (SEG-02, SEG-04). */
export const writeGuards = [requireSameOriginJson, limitBodySize];
