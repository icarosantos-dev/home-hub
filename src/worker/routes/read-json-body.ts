import type { Context } from 'hono';
import type { z } from 'zod';
import { ApiError } from '../errors';

/** Reads the JSON body and validates it with a strict schema; failures never echo the input (SEG-02). */
export async function readJsonBody<Schema extends z.ZodType>(
  context: Context,
  schema: Schema,
): Promise<z.infer<Schema>> {
  let raw: unknown;
  try {
    raw = await context.req.json();
  } catch {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  return parsed.data;
}
