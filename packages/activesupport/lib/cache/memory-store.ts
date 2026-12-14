import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { ActiveSupport } from "../namespaces.js";
import type { CacheOptions, CacheStore } from "./index.js";
import { coder } from "./marshal-coder.js";
import { Entry } from "./entry.js";
import type { Duration } from "../duration.js";
import { LocalCache } from "./strategy/local-cache.js";
import { Store, inspectOptions, type StoreOptions } from "./store.js";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { Process } from "@blazetrails/ruby-compat/process";

const PER_ENTRY_OVERHEAD = 240;

const UTF8 = new TextEncoder();

function toI(value: unknown): number {
  if (typeof value === "number") return Math.trunc(value);
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    const m = value.match(/^\s*[-+]?\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }
  return 0;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface MemoryStore extends Pick<
  Included<typeof LocalCache>,
  "withLocalCache" | "newLocalCache" | "unsetLocalCache" | "localCache" | "middleware"
> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MemoryStore extends Store implements CacheStore {
  static {
    prepend(this, LocalCache);
  }

  static supportsCacheVersioning(): boolean {
    return true;
  }

  declare protected normalizeKey: (key: unknown, options?: StoreOptions) => Promise<string>;

  protected data: Map<string, Entry | string> = new Map();
  private maxSize: number;
  private maxPruneTime: number;
  private cacheSize: number;
  private _pruning = false;

  /** @missingRailsCall new — PERMANENT */
  constructor(options?: {
    size?: number;
    maxPruneTime?: number;
    namespace?: string | (() => string);
    expiresIn?: number | Duration;
    compress?: boolean;
    compressThreshold?: number;
    coder?: unknown;
    serializer?: unknown;
  }) {
    const opts: StoreOptions = { ...(options ?? {}) };
    if (!("coder" in opts) && !("serializer" in opts)) opts.coder = DupCoder;
    if (!opts.compress) opts.compress = false;
    super(opts);
    this.maxSize = options?.size ?? 32 * 1024 * 1024;
    this.maxPruneTime = options?.maxPruneTime ?? 2;
    this.cacheSize = 0;
  }

  private cachedSize(key: string, payload: Entry | string): number {
    return (
      UTF8.encode(String(key)).length +
      (typeof payload === "string"
        ? UTF8.encode(payload).length
        : payload instanceof Uint8Array
          ? payload.length
          : payload.bytesize()) +
      PER_ENTRY_OVERHEAD
    );
  }

  protected async readEntry(key: string, _options: Record<string, unknown>): Promise<Entry | null> {
    const payload = this.data.get(key);
    if (payload === undefined) return null;
    this.data.delete(key);
    this.data.set(key, payload);
    return this.deserializeEntry(payload);
  }

  protected async writeEntry(
    key: string,
    entry: Entry,
    options: Record<string, unknown>,
  ): Promise<boolean> {
    const payload = this.serializeEntry(entry, options) as Entry | string;
    if (options.unlessExist && (await this.isExist(key, { namespace: null }))) return false;

    const oldPayload = this.data.get(key);
    if (oldPayload !== undefined) {
      this.cacheSize -=
        (typeof oldPayload === "string"
          ? UTF8.encode(oldPayload).length
          : oldPayload instanceof Uint8Array
            ? oldPayload.length
            : oldPayload.bytesize()) -
        (typeof payload === "string"
          ? UTF8.encode(payload).length
          : payload instanceof Uint8Array
            ? payload.length
            : payload.bytesize());
    } else {
      this.cacheSize += this.cachedSize(key, payload);
    }
    this.data.set(key, payload);
    if (this.cacheSize > this.maxSize) await this.prune(this.maxSize * 0.75, this.maxPruneTime);
    return true;
  }

  protected async deleteEntry(key: string, _options: Record<string, unknown>): Promise<boolean> {
    const payload = this.data.get(key);
    this.data.delete(key);
    if (payload !== undefined) this.cacheSize -= this.cachedSize(key, payload);
    return payload !== undefined;
  }

  override async clear(): Promise<void> {
    this.data.clear();
    this.cacheSize = 0;
  }

  override async cleanup(options?: CacheOptions): Promise<void> {
    options = this.mergedOptions(options);
    await this.instrument("cleanup", null, { size: this.data.size }, async () => {
      for (const key of [...this.data.keys()]) {
        const entry = this.deserializeEntry(this.data.get(key));
        if (entry && entry.isExpired()) await this.deleteEntry(key, options);
      }
    });
  }

  override async deleteMatched(matcher: string | RegExp, options?: CacheOptions): Promise<void> {
    options = this.mergedOptions(options);
    if (typeof matcher === "string") matcher = new RegExp(matcher);
    matcher = this.keyMatcher(matcher, options);
    await this.instrument("delete_matched", String(matcher), undefined, async () => {
      for (const key of [...this.data.keys()]) {
        if (key.match(matcher) !== null) await this.deleteEntry(key, options);
      }
    });
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)} entries=${this.data.size}, size=${this.cacheSize}, options=${inspectOptions(
      this.options,
    )}>`;
  }

  override async increment(name: string, amount = 1, options?: CacheOptions): Promise<number> {
    return await this.instrument("increment", name, { amount }, () =>
      this.modifyValue(name, amount, options),
    );
  }

  override async decrement(name: string, amount = 1, options?: CacheOptions): Promise<number> {
    return await this.instrument("decrement", name, { amount }, () =>
      this.modifyValue(name, -amount, options),
    );
  }

  private async modifyValue(name: string, amount: number, options?: CacheOptions): Promise<number> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    const version = (await this.normalizeVersion(name, options)) ?? null;
    const entry = await this.readEntry(key, options);
    if (!entry || entry.isExpired() || entry.isMismatched(version)) {
      await this.write(name, kernelInteger(amount), options);
      return amount;
    }
    const num = toI(entry.value) + amount;
    await this.writeEntry(
      key,
      new Entry(num, { expiresAt: entry.expiresAt, version: entry.version }),
      {},
    );
    return num;
  }

  async prune(targetSize: number, maxTime?: number): Promise<void> {
    if (this.isPruning()) return;
    this._pruning = true;
    try {
      const startTime = Process.clockGettime(Process.CLOCK_MONOTONIC);
      await this.cleanup();
      await this.instrument("prune", targetSize, { from: this.cacheSize }, async () => {
        for (const key of [...this.data.keys()]) {
          await this.deleteEntry(key, {});
          if (
            this.cacheSize <= targetSize ||
            (maxTime != null && Process.clockGettime(Process.CLOCK_MONOTONIC) - startTime > maxTime)
          ) {
            return;
          }
        }
      });
    } finally {
      this._pruning = false;
    }
  }

  isPruning(): boolean {
    return this._pruning;
  }
}

export namespace DupCoder {
  export function dump(entry: Entry): Entry {
    const value = entry.value;
    if (
      value != null &&
      value !== false &&
      value !== true &&
      typeof value !== "number" &&
      typeof value !== "bigint"
    ) {
      return new Entry(dumpValue(value), { expiresAt: entry.expiresAt, version: entry.version });
    } else {
      return entry;
    }
  }

  export function dumpCompressed(entry: Entry, threshold: number): Entry {
    const compressedEntry = entry.compressed(threshold);
    return compressedEntry.isCompressed() ? compressedEntry : dump(entry);
  }

  export function load(entry: Entry): Entry {
    if (!entry.isCompressed() && typeof entry.value === "string") {
      return new Entry(loadValue(entry.value), {
        expiresAt: entry.expiresAt,
        version: entry.version,
      });
    } else {
      return entry;
    }
  }

  const MARSHAL_SIGNATURE = "\x04\x08";

  export function dumpValue(value: unknown): string {
    if (typeof value === "string" && !value.startsWith(MARSHAL_SIGNATURE)) {
      return value;
    } else {
      return MARSHAL_SIGNATURE + coder.dump(value);
    }
  }

  export function loadValue(string: string): unknown {
    if (string.startsWith(MARSHAL_SIGNATURE)) {
      return coder.load(string.slice(MARSHAL_SIGNATURE.length));
    } else {
      return string;
    }
  }
}

ActiveSupport.Cache.MemoryStore = MemoryStore;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => MemoryStore, null, "ActiveSupport::Cache::MemoryStore"],
  [() => DupCoder, null, "ActiveSupport::Cache::MemoryStore::DupCoder"],
]);
