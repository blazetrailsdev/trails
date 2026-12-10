import "../constants.mem-cache-store.generated.js";
import { ConnectionPool } from "@blazetrails/connection-pool";
import * as memjs from "memjs";
import { Client } from "memjs";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { ActiveSupport } from "../namespaces.js";
import { extractOptionsBang } from "../core-ext/array/extract-options.js";
import { Digest } from "../digest.js";
import { minutes } from "../duration.js";
import { currentErrorReporter } from "../error-reporter.js";
import { Entry } from "./entry.js";
import type { CacheStore } from "./index.js";
import { DeserializationError } from "./deserialization-error.js";
import { LocalCache } from "./strategy/local-cache.js";
import { Store, UNIVERSAL_OPTIONS, inspectOptions, type StoreOptions } from "./store.js";

type MemCacheClient =
  | (Client & { with<T>(block: (c: Client) => T | Promise<T>): Promise<T> })
  | ConnectionPool<Client>;
/** @noRailsEquivalent PERMANENT */
class DalliError extends Error {}

/** @noRailsEquivalent PERMANENT */
function _dalliClient(client: Client): Client & {
  with<T>(block: (c: Client) => T | Promise<T>): Promise<T>;
} {
  return Object.assign(client, {
    with: async <T>(block: (c: Client) => T | Promise<T>): Promise<T> => {
      try {
        return await block(client);
      } catch (error) {
        _raiseDalliError(error);
      }
    },
  });
}

type DalliClient = ReturnType<typeof _dalliClient>;

/** @noRailsEquivalent PERMANENT */
function _with<T>(data: MemCacheClient, block: (c: Client) => T | Promise<T>): Promise<T> {
  if (data instanceof ConnectionPool) return data.with((c) => (c as DalliClient).with(block));
  return data.with(block);
}

/** @noRailsEquivalent PERMANENT */
function _raiseDalliError(error: unknown): never {
  if (error instanceof Error && (error.constructor === Error || error instanceof AggregateError)) {
    throw new DalliError(error.message, { cause: error });
  }
  throw error;
}

export const OVERRIDDEN_OPTIONS = UNIVERSAL_OPTIONS;
export const KEY_MAX_SIZE = 250;
// eslint-disable-next-line no-control-regex
export const ESCAPE_KEY_CHARS = /[\x00-\x20%\x7F-\xFF]/g;

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface MemCacheStore extends Pick<
  Included<typeof LocalCache>,
  "withLocalCache" | "middleware"
> {}

type MemjsResponse = {
  header: { opcode: number; opaque: number; status: number };
  key: Uint8Array;
  val: Uint8Array;
  extras: Uint8Array;
};
type MemjsServer = {
  onResponse(seq: number, func: (response: MemjsResponse) => void): void;
  onError(seq: number, func: (error: Error) => void): void;
  write(request: Uint8Array): void;
  responseCallbacks: Record<number, unknown>;
  errorCallbacks: Record<number, unknown>;
  wakeupAt?: number;
};
type MemjsClient = Client & {
  seq: number;
  incrSeq(): void;
  server(key: string): MemjsServer | undefined;
  options: { retries: number; retry_delay: number; failover: boolean; failoverTime: number };
  serializer: {
    deserialize(opcode: number, value: Uint8Array, extras: Uint8Array): { value: unknown };
  };
};

const { makeRequestBuffer } = (
  memjs as typeof memjs & {
    Utils: {
      makeRequestBuffer(
        opcode: number,
        key: string,
        extras: string,
        value: string,
        seq: number,
      ): Uint8Array;
    };
  }
).Utils;
const GETKQ = 0x0d;
const NOOP = 0x0a;

/** @noRailsEquivalent PERMANENT */
async function getMulti(client: Client, keys: string[]): Promise<Map<string, unknown>> {
  const c = client as MemjsClient;
  const values = new Map<string, unknown>();
  const onHit = Object.assign(
    (response: MemjsResponse) => {
      if (response.header.opcode !== GETKQ || response.header.status !== 0) return;
      values.set(
        String(response.key),
        c.serializer.deserialize(response.header.opcode, response.val, response.extras).value,
      );
    },
    { quiet: true },
  );
  const processAll = async (keys: string[]): Promise<void> => {
    const byServer = new Map<MemjsServer, string[]>();
    for (const key of keys) {
      const serv = c.server(key);
      if (!serv) continue;
      byServer.set(serv, [...(byServer.get(serv) ?? []), key]);
    }
    await Promise.all(
      [...byServer].map(([serv, serverKeys]) => process(serv, serverKeys, c.options.retries)),
    );
  };
  const process = (serv: MemjsServer, serverKeys: string[], retries: number): Promise<void> =>
    new Promise<void>((resolve) => {
      const seqs: number[] = [];
      const buffers: Uint8Array[] = [];
      for (const key of serverKeys) {
        c.incrSeq();
        seqs.push(c.seq);
        serv.onResponse(c.seq, onHit);
        buffers.push(makeRequestBuffer(GETKQ, key, "", "", c.seq));
      }
      c.incrSeq();
      const noopSeq = c.seq;
      buffers.push(makeRequestBuffer(NOOP, "", "", "", noopSeq));
      const request = new Uint8Array(buffers.reduce((n, buf) => n + buf.length, 0));
      buffers.reduce((offset, buf) => (request.set(buf, offset), offset + buf.length), 0);
      const finish = () => {
        for (const seq of seqs) {
          delete serv.responseCallbacks[seq];
          delete serv.errorCallbacks[seq];
        }
      };
      serv.onResponse(noopSeq, () => {
        finish();
        resolve();
      });
      serv.onError(noopSeq, () => {
        finish();
        if (--retries > 0) {
          setTimeout(
            () => resolve(process(serv, serverKeys, retries)),
            1000 * c.options.retry_delay,
          );
        } else if (c.options.failover) {
          serv.wakeupAt = Date.now() + c.options.failoverTime * 1000;
          resolve(processAll(serverKeys));
        } else {
          resolve();
        }
      });
      serv.write(request);
    });

  await processAll(keys);
  return values;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MemCacheStore extends Store implements CacheStore {
  static supportsCacheVersioning(): boolean {
    return true;
  }

  static {
    prepend(this, LocalCache);
  }

  /** @missingRailsCall new — PERMANENT */
  static buildMemCache(...addresses: unknown[]): MemCacheClient {
    addresses = addresses.flat();
    const options = extractOptionsBang(addresses) as StoreOptions;
    const servers =
      addresses.filter((address) => address != null).length === 0 ? undefined : addresses.join(",");
    const poolOptions = this.retrievePoolOptions(options);

    if (poolOptions) {
      return new ConnectionPool(poolOptions, () =>
        _dalliClient(Client.create(servers, { ...options, threadsafe: false })),
      );
    } else {
      return _dalliClient(Client.create(servers, options));
    }
  }

  /** @internal */
  private _memCacheOptions: StoreOptions;
  /** @internal */
  private _data: MemCacheClient;

  constructor(...addresses: unknown[]) {
    addresses = addresses.flat();
    const options = extractOptionsBang(addresses) as StoreOptions;
    if ("cacheNils" in options) {
      options.skipNil = !options.cacheNils;
      delete options.cacheNils;
    }
    super(options);

    const first = addresses[0];
    if (!(typeof first === "string" || first instanceof Client || first == null)) {
      throw new ArgumentError(
        "First argument must be an empty array, address, or array of addresses.",
      );
    }

    this._memCacheOptions = { ...options };
    this._memCacheOptions.compress = false;
    for (const name of OVERRIDDEN_OPTIONS) {
      if (name !== "compress") delete this._memCacheOptions[name];
    }
    this._data = (this.constructor as typeof MemCacheStore).buildMemCache(
      ...addresses,
      this._memCacheOptions,
    );
  }

  inspect(): string {
    const instance = this._data ?? this._memCacheOptions;
    return `#<${rbModName(this.constructor)} options=${inspectOptions(this.options)} mem_cache=${rbInspect(instance)}>`;
  }

  override async increment(
    name: string,
    amount = 1,
    options?: StoreOptions,
  ): Promise<number | null> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);

    return await this.instrument("increment", key, { amount }, async () => {
      return await this.rescueErrorWith(null, () =>
        _with(
          this._data,
          async (c) =>
            (
              await c.increment(key, amount, {
                expires: options.expiresIn as number | undefined,
                initial: amount,
              })
            ).value,
        ),
      );
    });
  }

  override async decrement(
    name: string,
    amount = 1,
    options?: StoreOptions,
  ): Promise<number | null> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);

    return await this.instrument("decrement", key, { amount }, async () => {
      return await this.rescueErrorWith(null, () =>
        _with(
          this._data,
          async (c) =>
            (
              await c.decrement(key, amount, {
                expires: options.expiresIn as number | undefined,
                initial: 0,
              })
            ).value,
        ),
      );
    });
  }

  override async clear(_options?: StoreOptions): Promise<unknown> {
    return await this.rescueErrorWith(null, () => _with(this._data, (c) => c.flush()));
  }

  async stats(): Promise<Record<string, Record<string, string> | null>> {
    return await _with(
      this._data,
      (c) =>
        new Promise((resolve) => {
          const ss: Record<string, Record<string, string> | null> = {};
          let pending = c.servers.length;
          c.stats((_err, server, stats) => {
            ss[server] = stats;
            if (--pending === 0) resolve(ss);
          });
        }),
    );
  }

  /** @internal */
  protected async readEntry(key: string, options: StoreOptions): Promise<Entry | null> {
    return this.deserializeEntry(await this.readSerializedEntry(key, options), options);
  }

  /** @internal */
  protected async readSerializedEntry(key: string, _options?: StoreOptions): Promise<unknown> {
    return await this.rescueErrorWith(null, () =>
      _with(this._data, async (c) => {
        const { value } = await c.get(key);
        return value && new Uint8Array(value.buffer, value.byteOffset, value.length);
      }),
    );
  }

  /** @internal */
  protected async writeEntry(key: string, entry: Entry, options: StoreOptions): Promise<boolean> {
    return await this.writeSerializedEntry(key, this.serializeEntry(entry, options), options);
  }

  /** @internal */
  protected async writeSerializedEntry(
    key: string,
    payload: unknown,
    options: StoreOptions,
  ): Promise<boolean> {
    let expiresIn = Math.trunc(Number(options.expiresIn ?? 0));
    if (options.raceConditionTtl != null && expiresIn > 0 && !options.raw) {
      expiresIn += minutes(5).toI();
    }
    return (await this.rescueErrorWith(null, () => {
      delete options.compress;
      const value = payload instanceof Uint8Array ? Buffer.from(payload) : (payload as string);
      return _with(
        this._data,
        async (c) =>
          !!(await (options.unlessExist
            ? c.add(key, value, { ...options, expires: expiresIn })
            : c.set(key, value, { ...options, expires: expiresIn }))),
      );
    })) as boolean;
  }

  /** @internal */
  protected override async readMultiEntries(
    names: unknown[],
    options: StoreOptions,
  ): Promise<Map<unknown, unknown>> {
    const keysToNames = new Map<string, unknown>();
    for (const name of names) keysToNames.set(await this.normalizeKey(name, options), name);

    return await this.rescueErrorWith(new Map<unknown, unknown>(), async () => {
      const rawValues = await _with(this._data, (c) => getMulti(c, [...keysToNames.keys()]));

      const values = new Map<unknown, unknown>();

      for (const [key, value] of rawValues) {
        const entry = this.deserializeEntry(value, { raw: options.raw });

        if (
          !(
            entry == null ||
            entry.isExpired() ||
            entry.isMismatched((await this.normalizeVersion(keysToNames.get(key), options)) ?? null)
          )
        ) {
          try {
            values.set(keysToNames.get(key), entry.value);
          } catch (error) {
            if (!(error instanceof DeserializationError)) throw error;
          }
        }
      }

      return values;
    });
  }

  /** @internal */
  protected async deleteEntry(key: string, _options: StoreOptions): Promise<boolean> {
    return await this.rescueErrorWith(false, () => _with(this._data, (c) => c.delete(key)));
  }

  /** @internal */
  protected override serializeEntry(entry: Entry, options: StoreOptions = {}): unknown {
    if (options.raw) {
      return String(entry.value);
    } else {
      return super.serializeEntry(entry, options);
    }
  }

  /** @internal */
  protected override async normalizeKey(key: unknown, options?: StoreOptions): Promise<string> {
    key = await super.normalizeKey(key, options);
    if (typeof key === "string") {
      key = Array.from(b(key), (byte) => String.fromCharCode(byte)).join("");
      key = (key as string).replace(
        ESCAPE_KEY_CHARS,
        (match) => `%${match.charCodeAt(0).toString(16).toUpperCase()}`,
      );

      if ((key as string).length > KEY_MAX_SIZE) {
        const keySeparator = ":hash:";
        const keyHash = Digest.hexdigest(key as string);
        const keyTrimSize = KEY_MAX_SIZE - keySeparator.length - keyHash.length;
        key = `${(key as string).slice(0, keyTrimSize)}${keySeparator}${keyHash}`;
      }
    }
    return key as string;
  }

  /** @internal */
  protected override deserializeEntry(
    payload: unknown,
    { raw = false }: StoreOptions = {},
  ): Entry | null {
    if (payload != null && raw) {
      return new Entry(payload instanceof Uint8Array ? Buffer.from(payload).toString() : payload);
    } else {
      return super.deserializeEntry(payload);
    }
  }

  /** @internal */
  private async rescueErrorWith<T, F>(fallback: F, block: () => T | Promise<T>): Promise<T | F> {
    try {
      return await block();
    } catch (error) {
      if (
        !(
          error instanceof DalliError ||
          error instanceof ConnectionPool.Error ||
          error instanceof ConnectionPool.TimeoutError
        )
      )
        throw error;
      const logger = this.logger;
      if (logger) logger.error?.(`DalliError (${error.message}): ${error.message}`);
      currentErrorReporter.report(error, {
        severity: "warning",
        source: "mem_cache_store.active_support",
      });
      return fallback;
    }
  }
}

ActiveSupport.Cache.MemCacheStore = MemCacheStore;
