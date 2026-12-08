/** Asks the browser not to clear the local data when space runs low; failure is harmless (docs/06). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
