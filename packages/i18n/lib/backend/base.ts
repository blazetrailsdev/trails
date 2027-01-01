import {
  ArgumentError,
  InvalidLocale,
  InvalidLocaleData,
  InvalidPluralizationData,
  MissingTranslation,
  MissingTranslationData,
  ReservedInterpolationKey,
  UnknownFileType,
} from "../exceptions.js";
import {
  EMPTY_HASH,
  RESERVED_KEYS,
  config,
  reservedKeysPattern,
  t,
  translate,
  tBang,
  type Locale,
  type TranslationKey,
} from "../i18n.js";
import { Hash, hasKey, hashAref } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { kernelCatchSync, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbInspect, rbObjAsString, toSym } from "@blazetrails/ruby-compat/object";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";
import { classModule } from "@blazetrails/ruby-compat/class-module";
import { include } from "@blazetrails/ruby-compat/include";
import { File, rbGetPath } from "@blazetrails/ruby-compat/file";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { compiledFileEvaluation } from "@blazetrails/ruby-compat/load";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { strftime } from "@blazetrails/date";
import { interpolate as interpolateString } from "../interpolate/ruby.js";
import {
  Transliterator,
  type HashTransliterator,
  type ProcTransliterator,
} from "./transliterator.js";
import type { ExceptionHandlerLike } from "../config.js";
import { except, type TranslationData } from "../utils.js";

/** @perf 400x — PERMANENT */
let reservedOptionKeys: string[] = [];
let reservedOptionKeysFor: RegExp | undefined;

export type TranslateOptions = {
  locale?: Locale | false | null;
  throw?: boolean | null;
  raise?: boolean | ":strict" | null;
  default?: unknown;
  scope?: TranslationKey | TranslationKey[] | null;
  separator?: string | false | null;
  count?: unknown;
  exceptionHandler?: ExceptionHandlerLike | false | null;
  deepInterpolation?: boolean | null;
  skipInterpolation?: boolean | null;
  resolve?: boolean | null;
  fallback?: boolean | null;
  cascade?: unknown;
  object?: unknown;
  format?: unknown;
  [key: string]: unknown;
};

export type LocalizeOptions = {
  locale?: Locale | false | null;
  format?: unknown;
  default?: unknown;
  [key: string]: unknown;
};

export type FileReader = (filename: string) => Promise<string>;

let fileReader: FileReader | undefined;
const fileContents = new Map<string, string>();
const fileMtimes = new Map<string, Date | { error: unknown }>();
const localeModules = new Map<string, unknown>();

/** @noRailsEquivalent PERMANENT */
export function registerFileReader(reader: FileReader): void {
  fileReader = reader;
}

/** @noRailsEquivalent PERMANENT */
export function registerLocaleModule(filename: string, translations: unknown): void {
  localeModules.set(filename, translations);
}

/** @noRailsEquivalent PERMANENT */
export async function preloadTranslationFiles(...filenames: (string | string[])[]): Promise<void> {
  const paths = filenames.length === 0 ? config().loadPath : filenames;
  for (const filename of paths.flat()) {
    if (localeModules.has(filename)) continue;
    if ([".js", ".ts"].includes(File.extname(filename))) {
      localeModules.set(filename, {
        ...((await (compiledFileEvaluation(File.expandPath(filename))?.() ??
          import(getPath().pathToFileURL?.(filename).href ?? filename))) as object),
      });
      continue;
    }
    fileContents.set(filename, await readTranslationFile(filename));
    fileMtimes.set(
      filename,
      await File.mtimeAsync(filename).catch((error: unknown) => ({ error })),
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export async function reloadTranslationFiles(): Promise<void> {
  if (!fileReader) {
    return preloadTranslationFiles(
      config()
        .loadPath.flat()
        .filter((filename) => [".js", ".ts"].includes(File.extname(filename))),
    );
  }
  fileContents.clear();
  fileMtimes.clear();
  await preloadTranslationFiles();
}

async function readTranslationFile(filename: string): Promise<string> {
  const compiled = compiledFileEvaluation(File.expandPath(filename));
  if (compiled !== undefined) return ((await compiled()) as { source: string }).source;
  if (!fileReader) {
    throw new Error(
      "I18n cannot read translation files: register a reader with registerFileReader().",
    );
  }
  return fileReader(rbGetPath(filename));
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _readFile(filename: string): string {
  const contents = fileContents.get(filename);
  if (contents === undefined) {
    throw new Error(
      `I18n cannot read ${filename}: reading translation files is async, so await I18n.preloadTranslationFiles() after setting I18n.load_path.`,
    );
  }
  return contents;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _readMtime(filename: string): Date {
  const mtime = fileMtimes.get(filename);
  if (mtime !== undefined && !(mtime instanceof Date)) throw mtime.error;
  if (mtime === undefined) {
    throw new Error(
      `I18n cannot stat ${filename}: reading translation files is async, so await I18n.preloadTranslationFiles() after setting I18n.load_path.`,
    );
  }
  return mtime;
}

function extname(filename: string): string {
  const path = rbGetPath(filename);
  const base = path.slice(path.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot);
}

function inspectError(e: unknown): string {
  return e instanceof Error ? `#<${e.name}: ${e.message}>` : String(e);
}

function isNil(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value !== "object") return false;
  const nil = (value as { isNil?: unknown }).isNil;
  return typeof nil === "function" && (nil as () => boolean).call(value) === true;
}

function truthy(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false;
}

function isHash(value: unknown): value is TranslationData {
  return value instanceof Map;
}

function isPlainHash(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function toS(subject: unknown): string {
  if (subject == null) return "";
  return isSymbol(subject) ? symbolToS(subject) : rbObjAsString(subject);
}

function respondTo(object: unknown, name: string): boolean {
  return (
    object != null && (typeof object === "object" || typeof object === "function") && name in object
  );
}

interface Localizable {
  strftime(format: string): string;
  wday: number;
  mon: number;
  hour?: number;
  sec?: number;
}

/** @internal */
function temporalLocalizable(
  object: Temporal.PlainDate | Temporal.PlainDateTime | Temporal.ZonedDateTime | Temporal.Instant,
): Localizable {
  const plain =
    object instanceof Temporal.Instant
      ? object.toZonedDateTimeISO("UTC").toPlainDateTime()
      : object instanceof Temporal.ZonedDateTime
        ? object.toPlainDateTime()
        : object;
  const localizable: Localizable = {
    strftime: (format: string) => strftime(object, format),
    wday: plain.dayOfWeek % 7,
    mon: plain.month,
  };
  if (!(object instanceof Temporal.PlainDate)) {
    localizable.hour = (plain as Temporal.PlainDateTime).hour;
    localizable.sec = (plain as Temporal.PlainDateTime).second;
  }
  return localizable;
}

/** @internal */
function localizable(object: unknown): unknown {
  if (
    object instanceof Temporal.PlainDate ||
    object instanceof Temporal.PlainDateTime ||
    object instanceof Temporal.ZonedDateTime ||
    object instanceof Temporal.Instant
  ) {
    return temporalLocalizable(object);
  }
  return object;
}

export abstract class Base {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  declare transliterate: typeof Transliterator.transliterate;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  transliterators?: Record<Locale, HashTransliterator | ProcTransliterator>;

  declare private _eagerLoaded?: boolean;

  loadTranslations(...filenames: unknown[]): void {
    const block =
      typeof filenames[filenames.length - 1] === "function"
        ? (filenames.pop() as (
            filename: string,
            loadedTranslations: TranslationData | Record<string, unknown>,
          ) => void)
        : undefined;
    if (filenames.length === 0) filenames = config().loadPath;
    for (const filename of (filenames as (string | string[])[]).flat()) {
      const loadedTranslations = this.loadFile(filename);
      if (block) block(filename, loadedTranslations);
    }
  }

  storeTranslations(
    _locale: Locale,
    _data: TranslationData | Record<string, unknown>,
    _options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    throw new NotImplementedError();
  }

  translate(
    locale: Locale | null | undefined,
    key: TranslationKey | null | undefined,
    options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    if (key === "") throw new ArgumentError();
    if (!truthy(locale)) throw new InvalidLocale(locale);
    if (key == null && !("default" in options)) return null;

    let entry: unknown =
      key == null ? null : (this.lookup(locale!, key, options.scope, options) ?? null);

    if (isNil(entry) && "default" in options) {
      entry = this.default(locale!, key, options.default, options);
    } else {
      entry = this.resolveEntry(locale!, key, entry, options);
    }

    const count = options.count;

    if (isNil(entry) && (this.subtrees() || !truthy(count))) {
      if (("default" in options && options.default != null) || !("default" in options)) {
        kernelThrow(":exception", new MissingTranslation(locale!, key as TranslationKey, options));
      }
    }

    if (truthy(count)) entry = this.pluralize(locale!, entry, count);

    if (isNil(entry) && !this.subtrees()) {
      kernelThrow(":exception", new MissingTranslation(locale!, key as TranslationKey, options));
    }

    const deepInterpolation = options.deepInterpolation;
    const skipInterpolation = options.skipInterpolation;
    if (reservedOptionKeysFor !== reservedKeysPattern()) {
      reservedOptionKeys = RESERVED_KEYS.map((key) =>
        key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      );
      reservedOptionKeysFor = reservedKeysPattern();
    }
    const values =
      Object.keys(options).length > 0 ? except(options, ...reservedOptionKeys) : undefined;
    if (!truthy(skipInterpolation) && values && Object.keys(values).length > 0) {
      entry = truthy(deepInterpolation)
        ? this.deepInterpolate(locale!, entry, values)
        : this.interpolate(locale!, entry, values);
    } else if (typeof entry === "string") {
      const reserved = reservedKeysPattern().exec(entry);
      if (reserved) throw new ReservedInterpolationKey(toSym(reserved[1]), entry);
    }
    return entry;
  }

  exists(locale: Locale, key: TranslationKey, options: TranslateOptions = EMPTY_HASH): boolean {
    return this.lookup(locale, key, options.scope) != null;
  }

  localize(
    locale: Locale,
    object: unknown,
    format: unknown = ":default",
    options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    if (object == null && "default" in options) {
      return options.default;
    }
    object = localizable(object);
    if (!respondTo(object, "strftime")) {
      throw new ArgumentError(
        `Object must be a Date, DateTime or Time object. ${rbInspect(object)} given.`,
      );
    }

    if (isSymbol(format)) {
      const key = format;
      const type = respondTo(object, "sec") ? "time" : "date";
      options = { ...options, raise: true, object, locale };
      format = t(`:${type}.formats.${symbolToS(key)}`, options);
    }

    format = this.translateLocalizationFormat(locale, object as Localizable, format, options);
    return (object as Localizable).strftime(format as string);
  }

  availableLocales(): Locale[] {
    throw new NotImplementedError();
  }

  async reloadBang(): Promise<void> {
    await reloadTranslationFiles();
    if (this.eagerLoaded()) await this.eagerLoadBang();
  }

  async eagerLoadBang(): Promise<void> {
    this._eagerLoaded = true;
  }

  protected eagerLoaded(): boolean {
    return (this._eagerLoaded ||= false);
  }

  protected lookup(
    _locale: Locale,
    _key: TranslationKey,
    _scope: unknown = [],
    _options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    throw new NotImplementedError();
  }

  protected subtrees(): boolean {
    return true;
  }

  protected default(
    locale: Locale,
    object: TranslationKey | null | undefined,
    subject: unknown,
    options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    options =
      Object.keys(options).length === 1 && "default" in options ? {} : except(options, "default");

    if (Array.isArray(subject)) {
      for (const item of subject) {
        const result = this.resolve(
          locale,
          object,
          isSymbol(item) ? Symbol.for(symbolToS(item)) : item,
          options,
        );
        if (result != null) return result;
      }
      return null;
    }
    return this.resolve(
      locale,
      object,
      isSymbol(subject) ? Symbol.for(symbolToS(subject)) : subject,
      options,
    );
  }

  protected resolve(
    locale: Locale,
    object: TranslationKey | null | undefined,
    subject: unknown,
    options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    if (options.resolve === false) return subject;
    const result = kernelCatchSync(":exception", () => {
      if (typeof subject === "symbol") {
        return translate(toSym(subject), {
          ...options,
          locale,
          throw: true,
          skipInterpolation: true,
        });
      }
      if (typeof subject === "function") {
        const dateOrTime =
          options.object != null && options.object !== false ? options.object : object;
        delete options.object;
        return this.resolve(
          locale,
          object,
          (subject as (value: unknown, options: TranslateOptions) => unknown)(dateOrTime, options),
        );
      }
      return subject;
    });
    return result instanceof MissingTranslation ? null : result;
  }

  protected resolveEntry(
    locale: Locale,
    object: TranslationKey | null | undefined,
    subject: unknown,
    options: TranslateOptions = EMPTY_HASH,
  ): unknown {
    return this.resolve(locale, object, subject, options);
  }

  protected pluralize(_locale: Locale, entry: unknown, count: unknown): unknown {
    if (isHash(entry)) entry = except(entry, Symbol.for("attributes"));
    if (!(isHash(entry) && truthy(count))) return entry;

    const key = this.pluralizationKey(entry, count);

    if (!hasKey(entry, key)) throw new InvalidPluralizationData(entry, count, key);
    return hashAref(entry, key);
  }

  protected interpolate(
    locale: Locale,
    subject: unknown,
    values: TranslateOptions = EMPTY_HASH,
  ): unknown {
    if (Object.keys(values).length === 0) return subject;
    if (typeof subject === "string") return interpolateString(subject, values);
    if (Array.isArray(subject)) {
      return subject.map((element) => this.interpolate(locale, element, values));
    }
    return subject;
  }

  protected deepInterpolate(
    locale: Locale,
    data: unknown,
    values: TranslateOptions = EMPTY_HASH,
  ): unknown {
    if (Object.keys(values).length === 0) return data;
    if (typeof data === "string") return interpolateString(data, values);
    if (isHash(data)) {
      const result: TranslationData = new Hash();
      for (const [k, v] of data) {
        result.set(k, this.deepInterpolate(locale, v, values));
      }
      return result;
    }
    if (isPlainHash(data)) {
      const result: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) {
        result[k] = this.deepInterpolate(locale, v, values);
      }
      return result;
    }
    if (Array.isArray(data)) return data.map((v) => this.deepInterpolate(locale, v, values));
    return data;
  }

  protected translateLocalizationFormat(
    locale: Locale,
    object: Localizable,
    format: unknown,
    _options: TranslateOptions,
  ): string {
    try {
      return toS(format).replace(/%(|\^)[aAbBpP]/g, (match) => {
        switch (match) {
          case "%a":
            return (tBang("date.abbr_day_names", { locale, format }) as string[])[object.wday];
          case "%^a":
            return (tBang("date.abbr_day_names", { locale, format }) as string[])[
              object.wday
            ].toUpperCase();
          case "%A":
            return (tBang("date.day_names", { locale, format }) as string[])[object.wday];
          case "%^A":
            return (tBang("date.day_names", { locale, format }) as string[])[
              object.wday
            ].toUpperCase();
          case "%b":
            return (tBang("date.abbr_month_names", { locale, format }) as string[])[object.mon];
          case "%^b":
            return (tBang("date.abbr_month_names", { locale, format }) as string[])[
              object.mon
            ].toUpperCase();
          case "%B":
            return (tBang("date.month_names", { locale, format }) as string[])[object.mon];
          case "%^B":
            return (tBang("date.month_names", { locale, format }) as string[])[
              object.mon
            ].toUpperCase();
          case "%p":
            return (
              tBang(`time.${(respondTo(object, "hour") ? object.hour! : 0) < 12 ? "am" : "pm"}`, {
                locale,
                format,
              }) as string
            ).toUpperCase();
          case "%P":
            return (
              tBang(`time.${(respondTo(object, "hour") ? object.hour! : 0) < 12 ? "am" : "pm"}`, {
                locale,
                format,
              }) as string
            ).toLowerCase();
          default:
            return "";
        }
      });
    } catch (e) {
      if (e instanceof MissingTranslationData) return e.message;
      throw e;
    }
  }

  protected loadFile(filename: string): TranslationData | Record<string, unknown> {
    let type = extname(filename);
    type = trTrans(type, ".", "", false).toLowerCase();
    const loader = (this as unknown as Record<string, unknown>)[
      `load${type.charAt(0).toUpperCase()}${type.slice(1)}`
    ];
    if (typeof loader !== "function") throw new UnknownFileType(type, filename);
    const [data, keysSymbolized] = (
      loader as (this: Base, filename: string) => [unknown, boolean]
    ).call(this, filename);
    if (!(isHash(data) || isPlainHash(data))) {
      throw new InvalidLocaleData(filename, "expects it to return a hash, but does not");
    }
    for (const [locale, d] of isHash(data) ? data : Object.entries(data)) {
      this.storeTranslations(
        rbObjAsString(locale),
        (truthy(d) ? d : new Hash()) as TranslationData | Record<string, unknown>,
        {
          skipSymbolizeKeys: keysSymbolized,
        },
      );
    }
    return data;
  }

  protected loadJs(filename: string): [unknown, boolean] {
    if (!localeModules.has(filename)) {
      throw new Error(
        `I18n cannot evaluate ${filename}: importing a module is async, so register it with I18n.registerLocaleModule() before putting it on I18n.load_path.`,
      );
    }
    return [localeModules.get(filename), false];
  }

  /** @noRailsEquivalent PERMANENT */
  protected loadTs(filename: string): [unknown, boolean] {
    return this.loadJs(filename);
  }

  /** @missingRailsCall load_file — PERMANENT */
  protected loadYml(filename: string): [unknown, boolean] {
    try {
      return [
        YAML.unsafeLoad(_readFile(filename), { filename, symbolizeNames: true, freeze: true }),
        true,
      ];
    } catch (e) {
      throw new InvalidLocaleData(filename, inspectError(e));
    }
  }

  protected loadYaml(filename: string): [unknown, boolean] {
    return Base.prototype.loadYml.call(this, filename);
  }

  /**
   * @missingRailsCall load_file — PERMANENT
   * @missingRailsArgs parse — PERMANENT
   */
  protected loadJson(filename: string): [unknown, boolean] {
    try {
      return [JSON.parse(_readFile(filename), { symbolizeNames: true, freeze: true }), true];
    } catch (e) {
      throw new InvalidLocaleData(filename, inspectError(e));
    }
  }

  protected pluralizationKey(entry: TranslationData, count: unknown): symbol {
    let key: symbol | undefined;

    if (count === 0 && hasKey(entry, Symbol.for("zero"))) key = Symbol.for("zero");
    key ??= Symbol.for(count === 1 ? "one" : "other");
    return key;
  }
}

include(Base, Transliterator);
