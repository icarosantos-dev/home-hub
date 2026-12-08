import { z } from 'zod';
import { MEMBER_COLORS } from '../member-colors';
import { THEME_IDS } from '../theme-ids';

/** Longest display name accepted (SEG-02). */
export const MAX_DISPLAY_NAME_LENGTH = 60;
const CONTROL_CHARACTERS = /\p{Cc}/u;

/** A display name: trimmed, 1 to 60 characters, no control characters (AUTH-04). */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_DISPLAY_NAME_LENGTH)
  .refine((name) => !CONTROL_CHARACTERS.test(name));

/**
 * Body of PATCH /api/me: strict (no ids, no password fields), every field optional but at least one present.
 * Color is one of the 8 fixed ones and the theme one of the shipped ids, so nothing free-form is stored (AUTH-04, TEMA-01).
 */
export const updateProfileSchema = z
  .strictObject({
    displayName: displayNameSchema.optional(),
    color: z.enum(MEMBER_COLORS).optional(),
    theme: z.strictObject({ themeId: z.enum(THEME_IDS) }).optional(),
  })
  .refine((body) => Object.keys(body).length > 0);

export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;
