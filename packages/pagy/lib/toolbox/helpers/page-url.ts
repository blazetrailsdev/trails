import type { Options, Pagy } from "../../pagy.js";

export function pageUrl(this: Pagy, page: unknown, options: Options = {}): string | null {
  let target: unknown;
  switch (page) {
    case "first":
      target = null;
      break;
    case "current":
    case "page":
      target = this._page;
      break;
    case "previous":
      target = this._previous;
      break;
    case "next":
      target = this._next;
      break;
    case "last":
      target = this._last;
      break;
    default:
      target = page;
  }
  if ((target != null && target !== false) || page === "first") {
    return this.composePageUrl(target ?? null, options);
  }
  return null;
}
