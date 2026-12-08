import { z } from 'zod';

/** Shortest password accepted; it compensates for the PBKDF2 iteration cap (SEG-05). */
export const MIN_PASSWORD_LENGTH = 12;
/** Longest password accepted: bounds the CPU spent hashing hostile input (SEG-02). */
export const MAX_PASSWORD_LENGTH = 200;
/** Longest e-mail address allowed by the standard (SEG-02). */
export const MAX_EMAIL_LENGTH = 254;

/** Body of POST /api/auth/login: strict, bounded, e-mail normalized to lowercase (AUTH-01). */
export const loginSchema = z.strictObject({
  email: z.string().max(MAX_EMAIL_LENGTH).trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

/** Body of POST /api/me/password: the new password must be long enough (AUTH-05, SEG-05). */
export const changePasswordSchema = z.strictObject({
  current: z.string().min(1).max(MAX_PASSWORD_LENGTH),
  next: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
});
