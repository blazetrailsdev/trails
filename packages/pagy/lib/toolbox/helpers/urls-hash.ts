import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Options, Pagy } from "../../pagy.js";

export function urlsHash(this: Pagy, options: Options = {}): Record<string, string> {
  const template = this.composePageUrl(TopLevel.Pagy!.PAGE_TOKEN, options);
  const sub = (page: unknown): string =>
    template.replace(String(TopLevel.Pagy!.PAGE_TOKEN), () => String(page));
  const urls: Record<string, string | null | undefined> = {
    first: this.composePageUrl(null, options),
    previous: this._previous != null ? sub(this._previous) : null,
    next: this._next != null && this._next !== false ? sub(this._next) : null,
    last: this._count != null ? sub(this._last) : null,
  };
  const compact = Object.fromEntries(Object.entries(urls).filter(([, v]) => v != null)) as Record<
    string,
    string
  >;
  return this._options.jsonapi != null && this._options.jsonapi !== false
    ? Object.fromEntries(
        Object.entries(compact).map(([k, v]) => [k === "previous" ? "prev" : k, v]),
      )
    : compact;
}
