/**
 * Opens a page with a full load instead of a client-side navigation, so nothing
 * from the previous session stays in memory after logging in or out.
 */
export function openFresh(path: string) {
  window.location.assign(path);
}
