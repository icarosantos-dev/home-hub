/** Iterations under test: the maximum the Workers runtime accepts (docs/07 > Senhas). */
const MEASURED_ITERATIONS = 100_000;
const SALT_BYTES = 16;

/**
 * TEMPORARY (risk R-06): derives one PBKDF2-SHA-256 key from a fixed dummy value, so the CPU cost
 * can be read in production. Touches no data and no secret; removed as soon as the result is recorded.
 */
export async function runPbkdf2Measurement(): Promise<number> {
  const dummyPassword = new TextEncoder().encode('r06-dummy-value');
  const key = await crypto.subtle.importKey('raw', dummyPassword, 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(SALT_BYTES);
  await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: MEASURED_ITERATIONS },
    key,
    256,
  );
  return MEASURED_ITERATIONS;
}
