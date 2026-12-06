import { I18n, camelize, isPresent, kernelArray, presence } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { NestedDependencies } from "./digestor.js";
import type { I18nProxy } from "./rendering.js";
import { Base, type ViewContextClass } from "./base.js";
import { Handlers } from "./template/handlers.js";
import { Template } from "./template.js";
import { PathRegistry } from "./path-registry.js";
import { PathSet, type PathSetResolver } from "./path-set.js";
import { Requested } from "./template-details.js";

type DetailValue = ReadonlyArray<string | symbol>;
type DetailsMap = Record<string, DetailValue>;
type DetailsHash = Record<string, DetailValue | ":any">;
type DefaultProc = () => DetailValue;

const REGISTERED_DETAILS: string[] = [];

type DetailWriter = DetailValue | string | symbol | null | undefined;

const DEFAULT_PROCS: Record<string, DefaultProc> = {};

export const Accessors: Record<string, unknown> & { DEFAULT_PROCS: typeof DEFAULT_PROCS } = {
  DEFAULT_PROCS,
};

interface Accessors {
  defaultLocale(): DetailValue;
  get locale(): unknown;
  set locale(value: DetailWriter);
  defaultFormats(): DetailValue;
  get formats(): DetailValue;
  set formats(value: DetailWriter);
  defaultVariants(): DetailValue;
  get variants(): DetailValue;
  set variants(value: DetailWriter);
  defaultHandlers(): DetailValue;
  get handlers(): DetailValue;
  set handlers(value: DetailWriter);
}

type DigestCache = Map<string | NestedDependencies, string | NestedDependencies>;

export class DetailsKey {
  eql(other: unknown): boolean {
    return this === other;
  }

  /** @internal */
  static _detailsKeys = new Map<string, Requested>();
  /** @internal */
  static _digestCache = new Map<Requested, DigestCache>();

  static detailsCacheKey(details: DetailsHash): Requested {
    let formats = details.formats as DetailValue | undefined;
    if (formats && !Template.Types.isValidSymbols(formats)) {
      formats = formats.filter(
        (f) => typeof f === "string" && Template.Types.symbols().includes(f),
      );
    }
    const normalized: DetailsHash = { ...details, formats: formats ?? [] };
    const key = DetailsKey._stableKey(normalized);
    let req = DetailsKey._detailsKeys.get(key);
    if (req) return req;
    req = new Requested({
      locale: (normalized.locale ?? []) as DetailValue,
      handlers: (normalized.handlers ?? []) as DetailValue,
      formats: (normalized.formats ?? []) as DetailValue,
      variants: normalized.variants ?? [],
    });
    DetailsKey._detailsKeys.set(key, req);
    return req;
  }

  static digestCache(details: DetailsMap): DigestCache {
    const req = DetailsKey.detailsCacheKey(details);
    let cache = DetailsKey._digestCache.get(req);
    if (!cache) {
      cache = new Map();
      DetailsKey._digestCache.set(req, cache);
    }
    return cache;
  }

  static digestCaches(): Array<DigestCache> {
    return Array.from(DetailsKey._digestCache.values());
  }

  static viewContextClass(): ViewContextClass {
    return (DetailsKey._viewContextClass ??= Base.withEmptyTemplateCache());
  }

  /** @internal */
  private static _viewContextClass: ViewContextClass | null = null;

  static clear(): void {
    for (const resolver of PathRegistry.allResolvers()) {
      resolver.clearCache?.();
    }
    DetailsKey._viewContextClass = null;
    DetailsKey._detailsKeys.clear();
    DetailsKey._digestCache.clear();
  }

  /** @internal */
  private static _symbolIds: WeakMap<WeakKey, number> = new WeakMap();
  private static _nextSymbolId = 0;
  private static _tagSymbol(s: symbol): string {
    const keyed = Symbol.keyFor(s);
    if (keyed !== undefined) return `S@${keyed}`;
    let id = DetailsKey._symbolIds.get(s as unknown as WeakKey);
    if (id === undefined) {
      id = ++DetailsKey._nextSymbolId;
      DetailsKey._symbolIds.set(s as unknown as WeakKey, id);
    }
    return `s#${id}`;
  }

  /** @internal */
  private static _stableKey(details: DetailsHash): string {
    return JSON.stringify(
      REGISTERED_DETAILS.map((k) => {
        const value = details[k] ?? [];
        return [
          k,
          value === ":any"
            ? value
            : value.map((v) => (typeof v === "symbol" ? DetailsKey._tagSymbol(v) : v)),
        ];
      }),
    );
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Accessors` (`actionview/lib/action_view/lookup_context.rb:228`); the class/interface merge is how a mixin surfaces on the type side. */
export interface LookupContext extends Accessors {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above.
export class LookupContext {
  static DetailsKey: typeof DetailsKey;
  static Accessors: typeof Accessors;

  static get registeredDetails(): ReadonlyArray<string> {
    return REGISTERED_DETAILS;
  }

  /** @internal */
  static registerDetail(name: string, block: DefaultProc): void {
    REGISTERED_DETAILS.push(name);
    Accessors.DEFAULT_PROCS[name] = block;

    const defaultName = camelize(`default_${name}`, false);
    Object.defineProperty(Accessors, defaultName, {
      value: block,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    Object.defineProperty(Accessors, camelize(name, false), {
      get(this: LookupContext): DetailValue {
        return this._details[name] ?? [];
      },
      set(this: LookupContext, value: DetailWriter) {
        const detail: DetailValue = isPresent(value)
          ? kernelArray(value as (string | symbol)[])
          : (this as unknown as Record<string, DefaultProc>)[defaultName]();
        if (!rbEqual(detail, this._details[name])) this._setDetail(name, detail);
      },
      enumerable: true,
      configurable: true,
    });
  }

  private _details: DetailsMap;
  private _prefixes: string[];
  private _detailsKey: Requested | null = null;
  private _detailsCache = true;
  private _htmlFallbackForJs = false;
  private _viewPaths: PathSet;
  private _detailArgsForAny: [DetailsHash, Requested | null] | null = null;

  constructor(
    viewPaths: PathSet | ReadonlyArray<PathSetResolver | string> | null = null,
    details: DetailsMap = {},
    prefixes: string[] = [],
  ) {
    this._prefixes = prefixes;
    this._details = this.initializeDetails({}, details);
    this._viewPaths = this.buildViewPaths(viewPaths);
  }

  /** @internal */
  initializeDetails(target: DetailsMap, details: DetailsMap): DetailsMap {
    for (const k of REGISTERED_DETAILS) {
      target[k] = details[k] ?? Accessors.DEFAULT_PROCS[k].call(undefined);
    }
    return target;
  }

  get prefixes(): string[] {
    return this._prefixes;
  }
  set prefixes(value: string[]) {
    this._prefixes = value;
  }

  get locale(): string | null {
    return (this._details.locale[0] as string | undefined) ?? null;
  }
  set locale(value: string | null) {
    if (value != null) {
      const config = rbObjRespondTo(I18n.config(), "originalConfig")
        ? (I18n.config() as I18nProxy).originalConfig
        : I18n.config();
      config.locale = isSymbol(value) ? symbolToS(value) : value;
    }

    const defaultLocale = this.defaultLocale();
    const detail: DetailValue = isPresent(defaultLocale)
      ? kernelArray(defaultLocale as (string | symbol)[])
      : this.defaultLocale();
    if (!rbEqual(detail, this._details.locale)) this._setDetail("locale", detail);
  }

  get formats(): DetailValue {
    return this._details.formats ?? [];
  }
  set formats(values: DetailValue | null | undefined) {
    if (values) {
      let arr = [...values];
      if (arr.includes("*/*")) arr = arr.filter((v) => v !== "*/*").concat(this.defaultFormats());
      arr = Array.from(new Set(arr));

      if (!Template.Types.isValidSymbols(arr)) {
        const invalidValues = arr.filter(
          (f) => typeof f !== "string" || !Template.Types.symbols().includes(f),
        );
        throw new ArgumentError(`Invalid formats: ${invalidValues.map(rbInspect).join(", ")}`);
      }

      if (arr.length === 1 && arr[0] === ":js") {
        arr.push(":html");
        this._htmlFallbackForJs = true;
      }
      values = arr;
    }
    const detail: DetailValue = isPresent(values)
      ? kernelArray(values as (string | symbol)[])
      : this.defaultFormats();
    if (!rbEqual(detail, this._details.formats)) this._setDetail("formats", detail);
  }
  get htmlFallbackForJs(): boolean {
    return this._htmlFallbackForJs;
  }

  /** @internal */
  private _setDetail(key: string, value: DetailValue): void {
    this._detailsKey = null;
    this._details = { ...this._details, [key]: value };
  }

  get cache(): boolean {
    return this._detailsCache;
  }
  set cache(value: boolean) {
    this._detailsCache = value;
  }

  /** @missingRailsName details — PERMANENT */
  detailsKey(): Requested | null {
    if (!this._detailsCache) return null;
    if (!this._detailsKey) this._detailsKey = DetailsKey.detailsCacheKey(this._details);
    return this._detailsKey;
  }

  disableCache<T>(block: () => T): T {
    const prev = this._detailsCache;
    this._detailsCache = false;
    try {
      return block();
    } finally {
      this._detailsCache = prev;
    }
  }

  /** @missingRailsName details — PERMANENT */
  digestCache(): DigestCache {
    return DetailsKey.digestCache(this._details);
  }

  /**
   * @missingRailsName viewPaths — PERMANENT
   * @missingRailsName prefixes — PERMANENT
   */
  withPrependedFormats(formats: DetailValue): LookupContext {
    const details = { ...this._details, formats };
    return new LookupContext(this._viewPaths, details, this._prefixes);
  }

  get viewPaths(): PathSet {
    return this._viewPaths;
  }

  /** @internal */
  buildViewPaths(paths: PathSet | ReadonlyArray<PathSetResolver | string> | null): PathSet {
    if (paths instanceof PathSet) return paths;
    return new PathSet(paths ?? []);
  }

  appendViewPaths(paths: Iterable<PathSetResolver>): void {
    this._viewPaths = this.buildViewPaths([...this._viewPaths.toAry(), ...paths]);
  }

  prependViewPaths(paths: Iterable<PathSetResolver>): void {
    this._viewPaths = this.buildViewPaths([...paths, ...this._viewPaths.toAry()]);
  }

  find(
    name: string,
    prefixes: ReadonlyArray<string> | null = [],
    partial = false,
    keys: ReadonlyArray<string> = [],
    options: Record<string, DetailValue> = {},
  ): unknown {
    [name, prefixes] = this.normalizeName(name, prefixes);
    const [details, detailsKey] = this.detailArgsFor(options);
    return this._viewPaths.find(name, prefixes, partial, details, detailsKey, keys);
  }

  findTemplate(
    name: string,
    prefixes: ReadonlyArray<string> | null = [],
    partial = false,
    keys: ReadonlyArray<string> = [],
    options: Record<string, DetailValue> = {},
  ): unknown {
    return this.find(name, prefixes, partial, keys, options);
  }

  findAll(
    name: string,
    prefixes: ReadonlyArray<string> = [],
    partial = false,
    keys: ReadonlyArray<string> = [],
    options: Record<string, DetailValue> = {},
  ): unknown[] {
    [name, prefixes] = this.normalizeName(name, prefixes);
    const [details, detailsKey] = this.detailArgsFor(options);
    return this._viewPaths.findAll(name, prefixes, partial, details, detailsKey, keys);
  }

  isExists(
    name: string,
    prefixes: ReadonlyArray<string> = [],
    partial = false,
    keys: ReadonlyArray<string> = [],
    options: Record<string, DetailValue> = {},
  ): boolean {
    [name, prefixes] = this.normalizeName(name, prefixes);
    const [details, detailsKey] = this.detailArgsFor(options);
    return this._viewPaths.exists(name, prefixes, partial, details, detailsKey, keys);
  }

  declare isTemplateExists: LookupContext["isExists"];

  isAny(name: string, prefixes: ReadonlyArray<string> = [], partial = false): boolean {
    [name, prefixes] = this.normalizeName(name, prefixes);
    const [details, detailsKey] = this.detailArgsForAny();
    return this._viewPaths.exists(name, prefixes, partial, details, detailsKey, []);
  }

  declare isAnyTemplates: LookupContext["isAny"];

  /** @internal */
  detailArgsFor(options: Record<string, DetailValue>): [DetailsMap, Requested | null] {
    if (Object.keys(options).length === 0) return [this._details, this.detailsKey()];
    const userDetails = { ...this._details, ...options };
    const key = this._detailsCache ? DetailsKey.detailsCacheKey(userDetails) : null;
    return [userDetails, key];
  }

  /** @internal */
  detailArgsForAny(): [DetailsHash, Requested | null] {
    if (this._detailArgsForAny) return this._detailArgsForAny;
    const details: DetailsHash = {};

    for (const k of REGISTERED_DETAILS) {
      if (k === "variants") {
        details[k] = ":any";
      } else {
        details[k] = Accessors.DEFAULT_PROCS[k].call(undefined);
      }
    }

    if (this._detailsCache) {
      this._detailArgsForAny = [details, DetailsKey.detailsCacheKey(details)];
    } else {
      this._detailArgsForAny = [details, null];
    }
    return this._detailArgsForAny;
  }

  /** @internal */
  normalizeName(
    name: string,
    prefixes: ReadonlyArray<string> | null,
  ): [string, ReadonlyArray<string>] {
    const idx = name.lastIndexOf("/");
    if (idx < 0) return [name, presence(prefixes) ?? [""]];
    let pathPrefix = name.slice(0, idx);
    if (pathPrefix.startsWith("/")) pathPrefix = pathPrefix.slice(1);
    const base = name.slice(idx + 1);
    const pfxs =
      !prefixes || prefixes.length === 0 ? [pathPrefix] : prefixes.map((p) => `${p}/${pathPrefix}`);
    return [base, pfxs];
  }

  private buildViewContext(): Base {
    return new (DetailsKey.viewContextClass())(this, {}, null);
  }
}
LookupContext.prototype.isTemplateExists = LookupContext.prototype.isExists;
LookupContext.prototype.isAnyTemplates = LookupContext.prototype.isAny;

(LookupContext as { DetailsKey: typeof DetailsKey }).DetailsKey = DetailsKey;
LookupContext.Accessors = Accessors;

LookupContext.registerDetail("locale", () => {
  const locales: (string | symbol)[] = [stringToSym(I18n.locale() as string)];
  if (rbObjRespondTo(I18n, "fallbacks"))
    locales.push(
      ...I18n.fallbacks()
        .get(I18n.locale() as string)
        .map(stringToSym),
    );
  locales.push(stringToSym(I18n.defaultLocale()));
  return [...new Set(locales)];
});
LookupContext.registerDetail(
  "formats",
  () => Base.defaultFormats ?? [":html", ":text", ":js", ":css", ":xml", ":json"],
);
LookupContext.registerDetail("variants", () => []);
LookupContext.registerDetail("handlers", () => Handlers.extensions());
include(LookupContext, Accessors);
