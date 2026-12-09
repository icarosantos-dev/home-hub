/**
 * Hostile inputs shared by every security test (SEG-01, SEG-02, SEG-03). All fictional.
 * Each list is meant for `it.each`: a text field must store them as plain text or refuse them, never act on them.
 */

/** Text that tries to change a SQL statement; must be stored literally (SEG-01). No control characters inside. */
export const SQL_INJECTION_PAYLOADS: readonly string[] = [
  "'; DROP TABLE shopping_items; --",
  "' OR '1'='1",
  '" OR ""="',
  "Robert'); DELETE FROM users; --",
  '1; UPDATE users SET must_change_password = 0 --',
  "' UNION SELECT password_hash FROM users --",
  '%',
  '_',
  '\\',
  "'",
  "''",
  '`',
  "x' || (SELECT value FROM sync_counter) || '",
];

/** Text that tries to run script when shown; must stay inert text (SEG-03). */
export const XSS_PAYLOADS: readonly string[] = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '"><svg onload=alert(1)>',
  "javascript:alert('x')",
  '<iframe srcdoc="<script>alert(1)</script>">',
  '{{constructor.constructor("alert(1)")()}}',
];

/** Unicode that breaks naive code: right-to-left override, zero width, combining marks, emoji, lone surrogates' lookalikes. */
export const WEIRD_UNICODE_PAYLOADS: readonly string[] = [
  '‮abc',
  'a​b',
  'á́́́́',
  '🛒🍚🥛',
  '﻿inicio',
  'ｆｕｌｌｗｉｄｔｈ',
];

/** Control characters that must never be stored in a name (SEG-02). */
export const CONTROL_CHARACTER_PAYLOADS: readonly string[] = [
  'a\u0000b',
  'a\nb',
  'a\tb',
  'a\u007Fb',
  'a\u0085b',
];

/** Builds a text of exactly `length` characters. */
export function textOfLength(length: number): string {
  return 'a'.repeat(length);
}

/** Numbers outside what a quantity can be, written as JSON text because JSON.stringify cannot write most of them. */
export const OUT_OF_RANGE_NUMBER_JSON: readonly string[] = [
  '-1',
  '-0.0001',
  '1000000.01',
  '1e308',
  '1e999',
  '-1e999',
  '"2"',
  'true',
  '[]',
  '{}',
];

/** Keys that try to reach the prototype or add columns. */
export const FORBIDDEN_KEYS: readonly string[] = [
  '__proto__',
  'constructor',
  'prototype',
  'household_id_override',
  'deleted_at_override',
];
