import { rbObjAsString } from "@blazetrails/ruby-compat/object";

import type { Options, Pagy } from "../../pagy.js";

export const DEFAULT_HEADERS_MAP: Readonly<Record<string, string | null>> = Object.freeze({
  page: "current-page",
  limit: "page-limit",
  count: "total-count",
  pages: "total-pages",
});

export function headersHash(this: Pagy, options: Options = {}): Record<string, string> {
  const {
    headersMap = this._options.headersMap != null && this._options.headersMap !== false
      ? this._options.headersMap
      : DEFAULT_HEADERS_MAP,
    ...rest
  } = options;
  const links = Object.entries(this.urlsHash({ ...rest, absolute: true }))
    .map(([key, url]) => `<${url}>; rel="${key === "previous" ? "prev" : key}"`)
    .join(", ");
  const hash: Record<string, string> = { link: links };
  for (const [key, name] of Object.entries(headersMap as Record<string, string | null>)) {
    if (name == null || (name as unknown) === false) continue;

    let value: unknown = null;
    switch (key) {
      case "page":
        value = this._page;
        break;
      case "limit":
        if (!this.isCalendar()) value = this._limit;
        break;
      case "pages":
        if (this._count != null) value = this._last;
        break;
      case "count":
        value = this._count;
        break;
    }
    if (value != null && value !== false) hash[name] = rbObjAsString(value);
  }
  return hash;
}
