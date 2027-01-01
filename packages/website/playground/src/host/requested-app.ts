/** The app the page's URL names, as `#app=<id>` or the older `?example=<id>`. */
export function requestedApp(): string | null {
  const id =
    new URLSearchParams(location.hash.slice(1)).get("app") ??
    new URLSearchParams(location.search).get("example");
  return id !== null && /^[\w-]+$/.test(id) ? id : null;
}
