import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";

import { OptionError } from "../../classes/exceptions.js";
import type { Options, Pagy } from "../../pagy.js";

export const DEFAULT_DATA_KEYS: readonly string[] = Object.freeze([
  "urlTemplate",
  "firstUrl",
  "previousUrl",
  "currentUrl",
  "pageUrl",
  "nextUrl",
  "lastUrl",
  "count",
  "page",
  "limit",
  "last",
  "in",
  "from",
  "to",
  "previous",
  "next",
  "options",
  "series",
]);

export function dataHash(this: Pagy, options: Options = {}): Record<string, unknown> {
  const { dataKeys: optionDataKeys, ...rest } = options as Options & {
    dataKeys?: readonly string[];
  };
  let dataKeys =
    optionDataKeys !== undefined
      ? optionDataKeys
      : this._options.dataKeys != null && this._options.dataKeys !== false
        ? (this._options.dataKeys as string[])
        : DEFAULT_DATA_KEYS;
  const template = this.composePageUrl(TopLevel.Pagy!.PAGE_TOKEN, rest);
  const toUrl = (page: unknown): string | null =>
    page != null && page !== false
      ? template.replace(String(TopLevel.Pagy!.PAGE_TOKEN), () => String(page))
      : null;
  if (this.isCalendar()) dataKeys = dataKeys.filter((k) => k !== "count" && k !== "limit");

  const data: Record<string, unknown> = {};
  for (const key of dataKeys) {
    let value: unknown;
    try {
      switch (key) {
        case "urlTemplate":
          value = template;
          break;
        case "firstUrl":
          value = this.composePageUrl(null, rest);
          break;
        case "previousUrl":
          value = toUrl(this._previous);
          break;
        case "currentUrl":
        case "pageUrl":
          value = toUrl(this._page);
          break;
        case "nextUrl":
          value = toUrl(this._next);
          break;
        case "lastUrl":
          value = toUrl(this._last);
          break;
        default:
          value = rbFSend(this, key);
      }
    } catch (error) {
      if (error instanceof NoMethodError) {
        throw new OptionError(this, "dataKeys", "to contain known keys/methods", key);
      }
      throw error;
    }
    if (value != null && value !== false) data[key] = value;
  }
  return data;
}
