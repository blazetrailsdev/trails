/** The app the page's URL names, as `#app=<id>` or the older `?example=<id>`. */
export function requestedApp(): string | null {
  const id =
    new URLSearchParams(location.hash.slice(1)).get("app") ??
    new URLSearchParams(location.search).get("example");
  return id !== null && /^[\w-]+$/.test(id) ? id : null;
}

/** The app this page opened, and whether the page is unloading, when its URL must not be rewritten. */
export const opened = { app: "", leaving: false };

/** Reloads the page for the app its URL now names, or for the splash. */
export function reopen(): void {
  opened.leaving = true;
  location.reload();
}
