/**
 * Byte encodings and SHA-256 shared by the Worker. The three output formats are already stored in
 * production (password salts and hashes, session ids, attempt keys): changing one would lock everyone out,
 * so `crypto.test.ts` pins each with fixed vectors.
 */

/** Encodes bytes as standard base64 with padding: the format of stored password salts and hashes. */
export function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

/** Decodes standard base64 text back into bytes; throws on text that is not base64. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** Encodes bytes as base64url without padding: the format of session tokens and session ids. */
export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Encodes bytes as lowercase hexadecimal: the format of the attempt keys. */
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 of the UTF-8 bytes of a text. */
export async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
