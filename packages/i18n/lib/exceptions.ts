import { EMPTY_HASH, normalizeKeys } from "./i18n.js";
import type { Locale, TranslationKey } from "./i18n.js";
import { ArgumentError as RubyArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { include } from "@blazetrails/ruby-compat/include";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbInspect, toSym } from "@blazetrails/ruby-compat/object";

export { NoMethodError };

function deepSymbolizeKeys(object: unknown): unknown {
  if (Array.isArray(object)) return object.map(deepSymbolizeKeys);
  if (typeof object !== "object" || object === null) return object;
  const proto: unknown = Object.getPrototypeOf(object);
  if (proto !== Object.prototype && proto !== null) return object;
  return Object.fromEntries(
    Object.entries(object).map(([key, value]) => [toSym(key), deepSymbolizeKeys(value)]),
  );
}

export class ArgumentError extends RubyArgumentError {
  constructor(message?: string) {
    super(message);
    this.name = "ArgumentError";
  }
}

export class Disabled extends ArgumentError {
  constructor(method: string) {
    super(`I18n.${method} is currently disabled, likely because your application is still in its loading phase.

This method is meant to display text in the user locale, so calling it before the user locale has
been set is likely to display text from the wrong locale to some users.

If you have a legitimate reason to access i18n data outside of the user flow, you can do so by passing
the desired locale explicitly with the \`locale\` argument, e.g. \`I18n.${method}(..., locale: :en)\`
`);
    this.name = "Disabled";
  }
}

export class InvalidLocale extends ArgumentError {
  readonly locale: unknown;

  constructor(locale: unknown) {
    super(
      `${rbInspect(typeof locale === "string" ? toSym(locale) : locale)} is not a valid locale`,
    );
    this.name = "InvalidLocale";
    this.locale = locale;
  }
}

export class InvalidLocaleData extends ArgumentError {
  readonly filename: string;

  constructor(filename: string, exceptionMessage: string) {
    super(`can not load translations from ${filename}: ${exceptionMessage}`);
    this.name = "InvalidLocaleData";
    this.filename = filename;
  }
}

export interface MissingTranslationOptions {
  scope?: TranslationKey | TranslationKey[];
  default?: unknown;
  [key: string]: unknown;
}

interface BaseHost extends Base {
  /** @internal */
  _keys?: TranslationKey[];
}

export interface Base {
  locale: Locale;
  key: TranslationKey;
  options: MissingTranslationOptions;
  keys(): TranslationKey[];
  message: string;
  normalizedOption(key: TranslationKey): string;
  toString(): string;
  toException(): MissingTranslationData;
}

export const Base = {
  PERMITTED_KEYS: Object.freeze(["scope", "default"]),

  keys(this: BaseHost): TranslationKey[] {
    if (!this._keys) {
      const keys = normalizeKeys(this.locale, this.key, this.options.scope);
      if (keys.length < 2) keys.push("no key");
      this._keys = keys;
    }
    return this._keys;
  },

  get message(): string {
    const self = this as unknown as Base;
    const fallbacks = self.options.default;
    if (Array.isArray(fallbacks) && fallbacks.length > 0) {
      const otherOptions = [self.key, ...fallbacks]
        .map((k) => `- ${self.normalizedOption(k as TranslationKey)}`)
        .join("\n");
      return `Translation missing. Options considered were:\n${otherOptions}`;
    }
    return `Translation missing: ${self.keys().join(".")}`;
  },

  normalizedOption(this: Base, key: TranslationKey): string {
    return normalizeKeys(this.locale, key, this.options.scope).join(".");
  },

  toString(this: Base): string {
    return this.message;
  },

  toException(this: Base): MissingTranslationData {
    return new MissingTranslationData(this.locale, this.key, this.options);
  },
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the merge is `include Base` on the type side.
export interface MissingTranslation extends Base {}

export class MissingTranslation extends ArgumentError {
  declare options: MissingTranslationOptions;

  static readonly Base = Base;

  /**
   * `Exception.new` takes no backtrace in Ruby (`exc_init`,
   * `vendor/ruby/v3.3.11/error.c:1402`); only `raise` seats one. Translate
   * builds one of these per missing key and never raises it, so V8's stack
   * capture is turned off for the construction.
   *
   * @perf 30% — PERMANENT
   */
  constructor(
    locale: Locale,
    key: TranslationKey,
    options: MissingTranslationOptions = EMPTY_HASH,
  ) {
    const v8 = Error as { stackTraceLimit?: number };
    const stackTraceLimit = v8.stackTraceLimit;
    v8.stackTraceLimit = 0;
    try {
      super();
    } finally {
      v8.stackTraceLimit = stackTraceLimit;
    }
    this.name = "MissingTranslation";
    this.key = key;
    this.locale = locale;
    this.options = {};
    const slice = this.options as Record<string, unknown>;
    for (const permitted of Base.PERMITTED_KEYS) {
      if (permitted in options) slice[permitted] = options[permitted];
    }
    for (const [k, v] of Object.entries(options)) {
      if (typeof v === "function") slice[k] = rbInspect(v);
    }
  }
}
include(MissingTranslation, Base);

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the merge is `include MissingTranslation::Base` on the type side.
export interface MissingTranslationData extends Base {}

export class MissingTranslationData extends ArgumentError {
  declare options: MissingTranslationOptions;

  constructor(
    locale: Locale,
    key: TranslationKey,
    options: MissingTranslationOptions = EMPTY_HASH,
  ) {
    super();
    this.name = "MissingTranslationData";
    this.key = key;
    this.locale = locale;
    this.options = {};
    const slice = this.options as Record<string, unknown>;
    for (const permitted of Base.PERMITTED_KEYS) {
      if (permitted in options) slice[permitted] = options[permitted];
    }
    for (const [k, v] of Object.entries(options)) {
      if (typeof v === "function") slice[k] = rbInspect(v);
    }
  }
}
include(MissingTranslationData, Base);

export class InvalidPluralizationData extends ArgumentError {
  readonly entry: unknown;
  readonly count: unknown;
  readonly key: TranslationKey;

  constructor(entry: unknown, count: unknown, key: TranslationKey) {
    super(
      `translation data ${rbInspect(deepSymbolizeKeys(entry))} can not be used with :count => ${count}. key '${isSymbol(key) ? symbolToS(key) : key}' is missing.`,
    );
    this.name = "InvalidPluralizationData";
    this.entry = entry;
    this.count = count;
    this.key = key;
  }
}

export class MissingInterpolationArgument extends ArgumentError {
  readonly key: string;
  readonly values: Record<string, unknown>;
  readonly string: string;

  constructor(key: string, values: Record<string, unknown>, string: string) {
    super(
      `missing interpolation argument ${rbInspect(key)} in ${rbInspect(string)} (${rbInspect(deepSymbolizeKeys(values))} given)`,
    );
    this.name = "MissingInterpolationArgument";
    this.key = key;
    this.values = values;
    this.string = string;
  }
}

export class ReservedInterpolationKey extends ArgumentError {
  readonly key: string;
  readonly string: string;

  constructor(key: string, string: string) {
    super(`reserved key ${rbInspect(key)} used in ${rbInspect(string)}`);
    this.name = "ReservedInterpolationKey";
    this.key = key;
    this.string = string;
  }
}

export class UnknownFileType extends ArgumentError {
  readonly type: string;
  readonly filename: string;

  constructor(type: string, filename: string) {
    super(`can not load translations from ${filename}, the file type ${type} is not known`);
    this.name = "UnknownFileType";
    this.type = type;
    this.filename = filename;
  }
}

type BackendKlass = (abstract new (...args: never[]) => unknown) & { name: string };

export class UnsupportedMethod extends ArgumentError {
  readonly method: string;
  readonly backendKlass: BackendKlass;
  readonly msg: string;

  constructor(method: string, backendKlass: BackendKlass, msg: string) {
    super(`${backendKlass.name} does not support the #${method} method. ${msg}`);
    this.name = "UnsupportedMethod";
    this.method = method;
    this.backendKlass = backendKlass;
    this.msg = msg;
  }
}

export class InvalidFilenames extends ArgumentError {
  static readonly NUMBER_OF_ERRORS_SHOWN = 20;

  constructor(fileErrors: Error[]) {
    super(`Found ${fileErrors.length} error(s).
The first ${Math.min(fileErrors.length, InvalidFilenames.NUMBER_OF_ERRORS_SHOWN)} error(s):
${fileErrors
  .map((e) => e.message)
  .slice(0, InvalidFilenames.NUMBER_OF_ERRORS_SHOWN)
  .join("\n")}

To use the LazyLoadable backend:
1. Filenames must start with the locale.
2. An underscore must separate the locale with any optional text that follows.
3. The file must only contain translation data for the single locale.

Example:
"/config/locales/fr.yml" which contains:
\`\`\`yml
  fr:
    dog:
      chien
\`\`\`
`);
    this.name = "InvalidFilenames";
  }
}

export class ExceptionHandler {
  call(exception: Error, _locale: Locale, _key: TranslationKey, _options: unknown): string {
    if (exception instanceof MissingTranslation) {
      return exception.message;
    }
    throw exception;
  }
}
