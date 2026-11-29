import { isPlainObject } from "@blazetrails/activesupport/hash-utils";
import { rbFSend } from "@blazetrails/ruby-compat";

type Format = string | ((value: string, ...params: unknown[]) => string);

export class KeyFormatter {
  private _formats: Format[];
  private _formatsWithOptions: Record<string, unknown>;
  private _cache: Map<unknown, string>;

  constructor(...formats: unknown[]) {
    const formatsWithOptions = isPlainObject(formats.at(-1))
      ? (formats.pop() as Record<string, unknown>)
      : {};
    this._formats = formats as Format[];
    this._formatsWithOptions = formatsWithOptions;
    this._cache = new Map();
  }

  /** @missingRailsCall synchronize — PERMANENT */
  format(key: unknown): string {
    if (!this._cache.has(key)) {
      let value = String(key);

      this._formats.forEach((func) => {
        value = typeof func === "function" ? func(value) : (rbFSend(value, func) as string);
      });

      for (const [func, params] of Object.entries(this._formatsWithOptions)) {
        const args = Array.isArray(params) ? params : [params];
        value = rbFSend(value, func, ...args) as string;
      }

      this._cache.set(key, value);
    }
    return this._cache.get(key)!;
  }
}
