import { Thread } from "@blazetrails/ruby-compat/thread";
import type { CacheOptions } from "./index.js";
import { Time } from "@blazetrails/date";
import { Entry } from "./entry.js";
import type { Duration } from "../duration.js";
import type { TimeWithZone } from "../time-with-zone.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { regexpEscape, regexpEscapeUnicode } from "@blazetrails/ruby-compat/regexp";
import { rbStrByteslice, rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Coder, type CoderCompressor, type CoderSerializer } from "./coder.js";
import { SerializerWithFallback, type Serializer } from "./serializer-with-fallback.js";
import { Digest } from "../digest.js";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { DeserializationError } from "./deserialization-error.js";
import { Notifications } from "../notifications.js";
import { isPlainObject, toParam } from "../hash-utils.js";
import { extractOptionsBang } from "../core-ext/array/extract-options.js";
import { currentErrorReporter } from "../error-reporter.js";
import { cattrAccessor } from "../module-ext.js";
import type { EventPayload } from "../notifications/instrumenter.js";
import { ActiveSupport } from "../namespaces.js";

ActiveSupport.Cache._formatVersion = 7.0;

const DEFAULT_COMPRESS_LIMIT = 1024;

export const UNIVERSAL_OPTIONS: readonly string[] = Object.freeze([
  "coder",
  "compress",
  "compressThreshold",
  "compressor",
  "expireIn",
  "expiredIn",
  "expiresIn",
  "namespace",
  "raceConditionTtl",
  "serializer",
  "skipNil",
  "raw",
  "maxKeySize",
]);

export const OPTION_ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  expiresIn: Object.freeze(["expireIn", "expiredIn"]),
});

type PoolOptions = { size?: unknown; timeout?: unknown };

export const DEFAULT_POOL_OPTIONS: Readonly<PoolOptions> = Object.freeze({ size: 5, timeout: 5 });

export const MAX_KEY_SIZE = 250;

export { ArgumentError };

export { NotImplementedError };

/** @internal */
export interface CacheLogger {
  warn(message: string): void;
  error?(message: string): void;
  debug?(message: string): void;
  isDebug?(): boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface CacheCoder {
  dump(entry: Entry): unknown;
  load(payload: unknown): unknown;
  dumpCompressed?(entry: Entry, threshold: number): unknown;
}

/** @internal */
export class WriteOptions {
  constructor(private _opts: CacheOptions) {}
  get expiresIn() {
    return this._opts.expiresIn as number | Duration | undefined;
  }
  set expiresIn(v: number | Duration | undefined) {
    delete this._opts.expiresAt;
    this._opts.expiresIn = v;
  }
  get expiresAt() {
    return this._opts.expiresAt as Time | TimeWithZone | undefined;
  }
  set expiresAt(v: Time | TimeWithZone | undefined) {
    delete this._opts.expiresIn;
    this._opts.expiresAt = v;
  }
  get version() {
    return this._opts.version as string | undefined;
  }
  set version(v: string | undefined) {
    this._opts.version = v;
  }
}

/** @internal */
export abstract class Store {
  declare static logger: CacheLogger | null | undefined;
  declare logger: CacheLogger | null | undefined;
  declare static raiseOnInvalidCacheExpirationTime: boolean;

  static {
    cattrAccessor.call(this, "logger", { instanceWriter: true });
    cattrAccessor.call(this, "raiseOnInvalidCacheExpirationTime", { default: false });
  }

  static retrievePoolOptions(options: Record<string, unknown>): PoolOptions | false | undefined {
    let poolOptions: PoolOptions | boolean | null | undefined;
    if ("pool" in options) {
      poolOptions = options["pool"] as PoolOptions | boolean | null | undefined;
      delete options["pool"];
    } else {
      poolOptions = true;
    }

    if (poolOptions === false || poolOptions == null) {
      return false;
    } else if (poolOptions === true) {
      poolOptions = DEFAULT_POOL_OPTIONS;
    } else if (typeof poolOptions === "object" && !Array.isArray(poolOptions)) {
      if ("size" in poolOptions) poolOptions["size"] = kernelInteger(poolOptions["size"]);
      if ("timeout" in poolOptions) poolOptions["timeout"] = kernelFloat(poolOptions["timeout"]);
      poolOptions = { ...DEFAULT_POOL_OPTIONS, ...poolOptions };
    } else {
      throw new TypeError(`Invalid :pool argument, expected Hash, got: ${rbInspect(poolOptions)}`);
    }

    return Object.keys(poolOptions).length > 0 ? poolOptions : undefined;
  }

  silence = false;
  options: CacheOptions;

  protected coder: CacheCoder;
  protected coderSupportsCompression: boolean;
  /** @internal */
  private _maxKeySize: number | false;

  constructor(options?: CacheOptions) {
    this.options = options ? this.validateOptions(Store.normalizeOptions({ ...options })) : {};

    if (!("compress" in this.options)) this.options.compress = true;
    if (this.options.compressThreshold == null || this.options.compressThreshold === false) {
      this.options.compressThreshold = DEFAULT_COMPRESS_LIMIT;
    }

    this._maxKeySize = this.options.maxKeySize ?? MAX_KEY_SIZE;
    delete this.options.maxKeySize;

    const hadCoder = "coder" in this.options;
    let coder = this.options.coder;
    delete this.options.coder;
    if (!hadCoder) {
      const legacySerializer = ActiveSupport.Cache._formatVersion < 7.1 && !this.options.serializer;
      let serializer = this.options.serializer as Serializer | string | undefined;
      delete this.options.serializer;
      serializer ||= this.defaultSerializer();
      if (typeof serializer === "string") {
        serializer = SerializerWithFallback.get(serializer.slice(1));
      }
      const compressor =
        "compressor" in this.options ? (this.options.compressor as CoderCompressor) : Zlib;
      delete this.options.compressor;

      coder = new Coder(serializer as unknown as CoderSerializer, compressor, {
        legacySerializer,
      });
    }
    this.coder =
      coder == null || (coder as unknown) === false
        ? SerializerWithFallback.get("passthrough")
        : coder;
    this.coderSupportsCompression = typeof this.coder.dumpCompressed === "function";
  }

  silenceBang(): this {
    this.silence = true;
    return this;
  }

  async mute<T>(block: () => T | Promise<T>): Promise<T> {
    const prev = this.silence;
    this.silence = true;
    try {
      return await block();
    } finally {
      this.silence = prev;
    }
  }

  fetch(
    name: string,
    options?: CacheOptions,
    block?: (key: string, opts: WriteOptions) => unknown,
  ): Promise<unknown>;
  fetch(name: string, block: (key: string, opts: WriteOptions) => unknown): Promise<unknown>;
  async fetch(
    name: string,
    optionsOrBlock?: CacheOptions | ((key: string, opts: WriteOptions) => unknown),
    maybeBlock?: (key: string, opts: WriteOptions) => unknown,
  ): Promise<unknown> {
    let options: CacheOptions | undefined;
    let block: ((key: string, opts: WriteOptions) => unknown) | undefined;
    if (typeof optionsOrBlock === "function") {
      block = optionsOrBlock;
    } else {
      options = optionsOrBlock;
      block = maybeBlock;
    }

    if (block) {
      options = this.mergedOptions(options);
      const key = await this.normalizeKey(name, options);
      let entry: Entry | null = null;
      if (!options.force) {
        await this.instrument("read", key, options, async (payload) => {
          const cachedEntry = await this.readEntry(key, options!);
          entry = await this.handleExpiredEntry(cachedEntry, key, options!);
          if (entry) {
            if (entry.isMismatched((await this.normalizeVersion(name, options)) ?? null)) {
              entry = null;
            } else {
              try {
                void entry.value;
              } catch (e) {
                if (e instanceof DeserializationError) entry = null;
                else throw e;
              }
            }
          }
          payload.super_operation = "fetch";
          payload.hit = !!entry;
        });
      }
      if (entry) return this.getEntryValue(entry, name, options);
      return await this.saveBlockResultToCache(name, key, options, block);
    } else if (options?.force) {
      throw new ArgumentError(
        "Missing block: Calling `Cache#fetch` with `force: true` requires a block.",
      );
    } else {
      return await this.read(name, options);
    }
  }

  async read(name: unknown, options?: CacheOptions): Promise<unknown> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    const version = await this.normalizeVersion(name, options);
    return await this.instrument("read", key, options, async (payload) => {
      const entry = await this.readEntry(key, { ...options, event: payload });
      if (!entry) {
        payload.hit = false;
        return null;
      }
      if (entry.isExpired()) {
        await this.deleteEntry(key, options);
        payload.hit = false;
        return null;
      }
      if (entry.isMismatched(version ?? null)) {
        payload.hit = false;
        return null;
      }
      payload.hit = true;
      try {
        return entry.value;
      } catch (e) {
        if (e instanceof DeserializationError) {
          payload.hit = false;
          return null;
        }
        throw e;
      }
    });
  }

  async readMulti(...names: unknown[]): Promise<Map<unknown, unknown>> {
    if (names.length === 0) return new Map();
    let options = extractOptionsBang(names);
    options = this.mergedOptions(options);
    const keys: (string | Uint8Array)[] = [];
    for (const name of names) keys.push(await this.normalizeKey(name, options));
    return await this.instrumentMulti("read_multi", keys, options, async (payload) => {
      const results = await this.readMultiEntries(names, options);
      const hits: (string | Uint8Array)[] = [];
      for (const name of results.keys()) hits.push(await this.normalizeKey(name, options));
      payload.hits = hits;
      return results;
    });
  }

  async writeMulti(
    hash: Map<unknown, unknown> | Record<string, unknown>,
    options?: CacheOptions,
  ): Promise<Map<unknown, unknown> | Record<string, unknown>> {
    const pairs = hash instanceof Map ? [...hash] : Object.entries(hash);
    if (pairs.length === 0) return hash;
    options = this.mergedOptions(options);
    const normalizedHash = new Hash<string | Uint8Array, unknown>();
    for (const [key, value] of pairs) {
      normalizedHash.set(await this.normalizeKey(key, options), value);
    }
    return await this.instrumentMulti("write_multi", normalizedHash, options, async () => {
      const entries = new Hash<string | Uint8Array, Entry>();
      for (const [name, value] of pairs) {
        entries.set(
          await this.normalizeKey(name, options),
          new Entry(value, {
            expiresIn: (options.expiresIn as number | Duration | undefined) ?? null,
            version: (await this.normalizeVersion(name, options)) ?? undefined,
          }),
        );
      }
      return await this.writeMultiEntries(entries, options);
    });
  }

  async fetchMulti(
    ...names:
      | [...NonNullable<unknown>[], CacheOptions, (key: unknown) => unknown]
      | [...NonNullable<unknown>[], (key: unknown) => unknown]
  ): Promise<Map<unknown, unknown>> {
    const block = (names as unknown[]).pop() as ((key: unknown) => unknown) | undefined;
    if (typeof block !== "function")
      throw new ArgumentError("Missing block: `Cache#fetch_multi` requires a block.");
    if (names.length === 0) return new Map();
    let options = extractOptionsBang(names as unknown[]);
    options = this.mergedOptions(options);
    const keys: (string | Uint8Array)[] = [];
    for (const name of names as unknown[]) keys.push(await this.normalizeKey(name, options));
    const writes = new Map<unknown, unknown>();
    const ordered = await this.instrumentMulti("read_multi", keys, options, async (payload) => {
      const reads = options.force
        ? new Map<unknown, unknown>()
        : await this.readMultiEntries(names, options);
      const result = new Map<unknown, unknown>();
      for (const name of names) {
        if (!reads.has(name)) writes.set(name, await block(name));
        result.set(name, reads.has(name) ? reads.get(name) : writes.get(name));
      }
      if (options.skipNil) {
        for (const [k, v] of writes) {
          if (v == null) writes.delete(k);
        }
      }
      const hits: (string | Uint8Array)[] = [];
      for (const name of reads.keys()) hits.push(await this.normalizeKey(name, options));
      payload.hits = hits;
      payload.super_operation = "fetch_multi";
      return result;
    });
    await this.writeMulti(writes, options);
    return ordered;
  }

  async write(name: unknown, value: unknown, options?: CacheOptions): Promise<boolean> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("write", key, options, async () =>
      this.writeEntry(
        key,
        new Entry(value, {
          expiresIn: (options.expiresIn as number | Duration | undefined) ?? null,
          version: (await this.normalizeVersion(name, options)) ?? undefined,
        }),
        options,
      ),
    );
  }

  async delete(name: unknown, options?: CacheOptions): Promise<boolean> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("delete", key, options, () => this.deleteEntry(key, options));
  }

  async deleteMulti(names: unknown[], options?: CacheOptions): Promise<number> {
    if (names.length === 0) return 0;
    options = this.mergedOptions(options);
    const keys: (string | Uint8Array)[] = [];
    for (const key of names) keys.push(await this.normalizeKey(key, options));
    names = keys;
    return await this.instrumentMulti("delete_multi", names, options, () =>
      this.deleteMultiEntries(names as (string | Uint8Array)[], options),
    );
  }

  async isExist(name: unknown, options?: CacheOptions): Promise<boolean> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("exist?", key, undefined, async () => {
      const entry = await this.readEntry(key, options);
      return !!(
        entry &&
        !entry.isExpired() &&
        !entry.isMismatched((await this.normalizeVersion(name, options)) ?? null)
      );
    });
  }

  newEntry(value: unknown, options?: CacheOptions): Entry {
    options = this.mergedOptions(options);
    return new Entry(value, {
      expiresIn: (options.expiresIn as number | Duration | undefined) ?? null,
      version: options.version != null ? String(options.version) : undefined,
    });
  }

  async deleteMatched(_matcher: unknown, _options?: CacheOptions): Promise<void> {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(`${rbModName(this.constructor)} does not support delete_matched`);
  }

  async increment(
    _name: string,
    _amount = 1,
    _options?: CacheOptions,
  ): Promise<number | bigint | null> {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(`${rbModName(this.constructor)} does not support increment`);
  }

  async decrement(
    _name: string,
    _amount = 1,
    _options?: CacheOptions,
  ): Promise<number | bigint | null> {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(`${rbModName(this.constructor)} does not support decrement`);
  }

  async readCounter(name: unknown, options: CacheOptions = {}): Promise<number | bigint | null> {
    options = { ...this.mergedOptions(options), raw: true };
    const value = await this.read(name, options);
    return value == null ? null : toI(value);
  }

  async writeCounter(name: unknown, value: unknown, options: CacheOptions = {}): Promise<boolean> {
    options = { ...this.mergedOptions(options), raw: true };
    return await this.write(name, toI(value), options);
  }

  async cleanup(_options?: CacheOptions): Promise<void> {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(`${rbModName(this.constructor)} does not support cleanup`);
  }

  async clear(_options?: CacheOptions): Promise<unknown> {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(`${rbModName(this.constructor)} does not support clear`);
  }

  get namespace(): CacheOptions["namespace"] {
    return this.options.namespace ?? null;
  }

  set namespace(namespace: CacheOptions["namespace"]) {
    this.options.namespace = namespace;
  }

  protected instrument<T>(
    operation: string,
    key: unknown,
    options?: CacheOptions,
    block?: (payload: EventPayload) => T,
  ): T {
    return this._instrument(operation, { options, key }, block);
  }

  protected instrumentMulti<T>(
    operation: string,
    keys: unknown,
    options?: CacheOptions,
    block?: (payload: EventPayload) => T,
  ): T {
    return this._instrument(operation, { multi: true, options, key: keys }, block);
  }

  protected _instrument<T>(
    operation: string,
    {
      multi = false,
      options = null,
      ...payload
    }: { multi?: boolean; options?: CacheOptions | null } & EventPayload = {},
    block?: (payload: EventPayload) => T,
  ): T {
    if (this.logger && this.logger.isDebug?.() && !this.silence) {
      const key = payload.key;
      const multiSize = Array.isArray(key)
        ? key.length
        : key instanceof Map
          ? key.size
          : key && typeof key === "object"
            ? Object.keys(key).length
            : 0;
      const debugKey = multi
        ? `: ${multiSize} key(s) specified`
        : key != null
          ? `: ${key instanceof Uint8Array ? new TextDecoder().decode(key) : String(key)}`
          : "";
      const debugOptions =
        options && Object.keys(options).length > 0 ? ` (${JSON.stringify(options)})` : "";
      this.logger.debug?.(`Cache ${operation}${debugKey}${debugOptions}`);
    }
    payload.store = rbModName(this.constructor);
    if (options) Object.assign(payload, options);
    return Notifications.instrument<T>(`cache_${operation}.active_support`, payload, () =>
      block ? block(payload) : (undefined as T),
    ) as T;
  }

  private defaultSerializer(): Serializer {
    switch (ActiveSupport.Cache._formatVersion) {
      case 7.0:
        return SerializerWithFallback.get("marshal_7_0");
      case 7.1:
        return SerializerWithFallback.get("marshal_7_1");
      default:
        throw new ArgumentError(
          `Unrecognized ActiveSupport::Cache.format_version: ${rbInspect(ActiveSupport.Cache._formatVersion)}`,
        );
    }
  }

  protected abstract readEntry(
    key: string | Uint8Array,
    options: CacheOptions,
  ): Promise<Entry | null>;
  protected abstract writeEntry(
    key: string | Uint8Array,
    entry: Entry,
    options: CacheOptions,
  ): Promise<boolean>;
  protected abstract deleteEntry(key: string | Uint8Array, options: CacheOptions): Promise<boolean>;

  protected serializeEntry(entry: Entry, options?: CacheOptions): unknown {
    options = this.mergedOptions(options);
    if (this.coderSupportsCompression && options.compress) {
      return this.coder.dumpCompressed!(entry, options.compressThreshold as number);
    } else {
      return this.coder.dump(entry);
    }
  }

  protected deserializeEntry(payload: unknown): Entry | null {
    if (payload == null) return null;
    try {
      return this.coder.load(payload) as Entry;
    } catch (error) {
      if (error instanceof DeserializationError) return null;
      throw error;
    }
  }

  protected async readMultiEntries(
    names: unknown[],
    options: CacheOptions,
  ): Promise<Map<unknown, unknown>> {
    const results = new Map<unknown, unknown>();
    for (const name of names) {
      const key = await this.normalizeKey(name, options);
      const entry = await this.readEntry(key, options);
      if (!entry) continue;

      const version = (await this.normalizeVersion(name, options)) ?? null;

      if (entry.isExpired()) {
        await this.deleteEntry(key, options);
      } else if (!entry.isMismatched(version)) {
        results.set(name, entry.value);
      }
    }
    return results;
  }

  protected async writeMultiEntries(
    hash: Hash<string | Uint8Array, Entry>,
    options: CacheOptions,
  ): Promise<Hash<string | Uint8Array, Entry>> {
    for (const [key, entry] of hash) await this.writeEntry(key, entry, options);
    return hash;
  }

  protected async deleteMultiEntries(
    entries: (string | Uint8Array)[],
    options: CacheOptions,
  ): Promise<number> {
    let count = 0;
    for (const key of entries) if (await this.deleteEntry(key, options)) count++;
    return count;
  }

  protected mergedOptions(callOptions?: CacheOptions): CacheOptions {
    if (!callOptions) return this.options;

    callOptions = Store.normalizeOptions({ ...callOptions });

    if (Object.hasOwn(callOptions, "expiresIn") && Object.hasOwn(callOptions, "expiresAt")) {
      throw new ArgumentError("Either :expires_in or :expires_at can be supplied, but not both");
    }

    const expiresAt = callOptions.expiresAt as Time | TimeWithZone | undefined;
    delete callOptions.expiresAt;
    if (expiresAt != null) {
      callOptions.expiresIn = expiresAt.toF() - Time.now().toF();
    }

    if (callOptions.expiresIn instanceof Time) {
      const expiresIn = callOptions.expiresIn;
      throw new ArgumentError(
        `expires_in parameter should not be a Time. Did you mean to use expires_at? Got: ${expiresIn}`,
      );
    }

    if (callOptions.expiresIn != null && (callOptions.expiresIn as number) < 0) {
      const expiresIn = callOptions.expiresIn;
      delete callOptions.expiresIn;
      this.handleInvalidExpiresIn(
        `Cache expiration time is invalid, cannot be negative: ${expiresIn}`,
      );
    }

    if (Object.keys(this.options).length === 0) {
      return callOptions;
    } else {
      return { ...this.options, ...callOptions };
    }
  }

  static normalizeOptions(options: CacheOptions): CacheOptions {
    options = { ...options };
    for (const [canonicalName, aliases] of Object.entries(OPTION_ALIASES)) {
      const aliasKey = aliases.find((key) => Object.hasOwn(options, key));
      if (
        aliasKey !== undefined &&
        (options[canonicalName] == null || options[canonicalName] === false)
      ) {
        options[canonicalName] = options[aliasKey];
      }
      for (const key of aliases) delete options[key];
    }

    return options;
  }

  private validateOptions(options: CacheOptions): CacheOptions {
    if ("coder" in options && options.serializer) {
      throw new ArgumentError("Cannot specify :serializer and :coder options together");
    }

    if ("coder" in options && options.compressor) {
      throw new ArgumentError("Cannot specify :compressor and :coder options together");
    }

    if (ActiveSupport.Cache._formatVersion < 7.1 && !options.serializer && options.compressor) {
      throw new ArgumentError(
        "Cannot specify :compressor option when using" +
          " default serializer and cache format version is < 7.1",
      );
    }

    return options;
  }

  /** @internal */
  private handleInvalidExpiresIn(message: string): void {
    const error = new ArgumentError(message);
    if (Store.raiseOnInvalidCacheExpirationTime) {
      throw error;
    } else {
      const reported = currentErrorReporter.report(error, { handled: true, severity: "warning" });
      if (reported instanceof Promise) new Thread(() => reported);
      this.logger?.error?.(`${error.name}: ${error.message}`);
    }
  }

  protected async normalizeKey(key: unknown, options?: CacheOptions): Promise<string | Uint8Array> {
    key = await this.expandAndNamespaceKey(key, options);
    return this.truncateKey(key as string);
  }

  protected async expandAndNamespaceKey(key: unknown, options?: CacheOptions): Promise<string> {
    const strKey = await this.expandedKey(key);
    if (!strKey) throw new ArgumentError("key cannot be blank");
    return this.namespaceKey(strKey, options);
  }

  protected truncateKey(key: string): string | Uint8Array {
    if (key != null && this._maxKeySize !== false && rbStrBytesize(key) > this._maxKeySize) {
      const suffix = `:hash:${Digest.hexdigest(key)}`;
      const truncateAt = this._maxKeySize - rbStrBytesize(suffix);
      key = rbStrByteslice(key, 0, truncateAt)!;
      key = scrub(key, "");
      return `${key}${suffix}`;
    } else {
      return key;
    }
  }

  protected keyMatcher(pattern: RegExp, options: CacheOptions): RegExp {
    const prefix =
      typeof options.namespace === "function" ? options.namespace() : options.namespace;
    if (prefix != null && prefix !== false) {
      let source = pattern.source;
      if (source.startsWith("^")) {
        source = source.slice(1, source.length);
      } else {
        source = `.*${source.slice(0, source.length)}`;
      }
      return new RegExp(
        `^${/[uv]/.test(pattern.flags) ? regexpEscapeUnicode(regexpEscape(rbObjAsString(prefix))) : regexpEscape(rbObjAsString(prefix))}:${source}`,
        pattern.flags,
      );
    } else {
      return pattern;
    }
  }

  protected namespaceKey(key: string, callOptions?: CacheOptions): string {
    let ns: unknown =
      callOptions && "namespace" in callOptions ? callOptions.namespace : this.options.namespace;
    if (typeof ns === "function") {
      ns = ns();
    }
    const namespace = ns as string | null | undefined;
    return namespace ? `${rbObjAsString(namespace)}:${key}` : key;
  }

  protected async expandedKey(key: unknown): Promise<string> {
    if (key != null && typeof key === "object" && "cacheKey" in key)
      return String(await (key as { cacheKey(): unknown }).cacheKey());

    let expanded: unknown;
    if (Array.isArray(key)) {
      if (key.length > 1) {
        const collected: string[] = [];
        for (const element of key) collected.push(await this.expandedKey(element));
        expanded = collected;
      } else {
        expanded = await this.expandedKey(key[0]);
      }
    } else if (isPlainObject(key) || key instanceof Hash) {
      expanded = (key instanceof Hash ? key.toA() : Object.entries(key))
        .map(([k, v]) => `${rbObjAsString(k)}=${rbObjAsString(v)}`)
        .sort();
    } else {
      expanded = key;
    }
    return String(toParam(expanded) ?? "");
  }

  /** @missingRailsCall try — PERMANENT */
  protected async normalizeVersion(
    key: unknown,
    options?: CacheOptions,
  ): Promise<string | undefined> {
    const version = options?.version != null ? toParam(options.version) : null;
    if (version != null && version !== false) return String(version);
    return this.expandedVersion(key);
  }

  protected async expandedVersion(key: unknown): Promise<string | undefined> {
    if (key != null && typeof key === "object") {
      if (typeof (key as { cacheVersion?: () => unknown }).cacheVersion === "function") {
        const version = toParam(await (key as { cacheVersion(): unknown }).cacheVersion());
        return version == null ? undefined : String(version);
      }
      if (Array.isArray(key)) {
        const versions: string[] = [];
        for (const element of key) {
          const version = await this.expandedVersion(element);
          if (version != null) versions.push(version);
        }
        const param = toParam(versions);
        return param == null ? undefined : String(param);
      }
      if (Symbol.iterator in key) {
        return await this.expandedVersion([...(key as Iterable<unknown>)]);
      }
    }
    return undefined;
  }

  protected async handleExpiredEntry(
    entry: Entry | null,
    key: string | Uint8Array,
    options: CacheOptions,
  ): Promise<Entry | null> {
    if (entry && entry.isExpired()) {
      const raceTtl = Number(toI(options.raceConditionTtl));
      if (raceTtl > 0 && Time.now().toF() - (entry.expiresAt ?? 0) <= raceTtl) {
        entry.expiresAt = Time.now().toF() + raceTtl;
        await this.writeEntry(key, entry, { ...options, expiresIn: raceTtl * 2 });
      } else {
        await this.deleteEntry(key, options);
      }
      return null;
    }
    return entry;
  }

  protected getEntryValue(entry: Entry, name: string, options: CacheOptions): unknown {
    this.instrument("fetch_hit", name, options);
    return entry.value;
  }

  protected async saveBlockResultToCache(
    name: string,
    key: string | Uint8Array,
    options: CacheOptions,
    block: (key: string, opts: WriteOptions) => unknown,
  ): Promise<unknown> {
    options = { ...options };
    const result = await this.instrument("generate", key, options, () =>
      block(name, new WriteOptions(options)),
    );
    if (result != null || !options.skipNil) await this.write(name, result, options);
    return result;
  }
}

/** @noRailsEquivalent PERMANENT */
export function inspectOptions(options: Record<string, unknown>): string {
  const pairs = Object.entries(options).map(([k, v]) => `:${k}=>${inspectValue(v)}`);
  return `{${pairs.join(", ")}}`;
}

function inspectValue(value: unknown): string {
  if (value === null || value === undefined) return "nil";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(inspectValue).join(", ")}]`;
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value) as object | null;
    if (proto !== Object.prototype && proto !== null) {
      return `#<${(value.constructor as { name?: string } | undefined)?.name ?? "Object"}>`;
    }
    return inspectOptions(value as Record<string, unknown>);
  }
  return String(value);
}
