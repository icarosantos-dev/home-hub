import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** An error that is safe to show: fixed code and message, never internals (SEG-11). */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;

  /** Builds an error with its HTTP status and a stable machine-readable code. */
  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Answers with the documented error shape (docs/05): `{ error: { code, message } }`. */
export function errorResponse(
  context: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
): Response {
  return context.json({ error: { code, message } }, status);
}

/** Answers an ApiError as is and any other error with a generic 500: no message, stack or SQL (SEG-11). */
export function handleUnexpectedError(error: Error, context: Context): Response {
  if (error instanceof ApiError) {
    return errorResponse(context, error.status, error.code, error.message);
  }
  return errorResponse(context, 500, 'INTERNAL_ERROR', 'Algo deu errado. Tente novamente.');
}

/** Generic 404 for any unknown API route (SEG-11). */
export function handleNotFound(context: Context): Response {
  return errorResponse(context, 404, 'NOT_FOUND', 'Não encontrado.');
}
