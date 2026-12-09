const REVOKE_AFTER_MS = 10_000;

/**
 * Hands a file to the browser's download, from memory. The link joins the page for the click and the blob address
 * lives a few seconds more: some browsers start the download only after the click handler returns.
 */
export function downloadFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
