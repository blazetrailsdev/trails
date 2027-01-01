import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { FloatDomainError } from "@blazetrails/ruby-compat/float-domain-error";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { Queue } from "@blazetrails/ruby-compat/queue";
import {
  isPlainHash,
  rbInspect,
  rbObjClassname,
  rbObjId,
  toS,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  Dalli,
  DalliError,
  DeadlineExceededError,
  MarshalError,
  NOT_FOUND,
  NetworkError,
  QUIET,
  RetryableNetworkError,
  RingError,
  UnmarshalError,
  UnexpectedReplyKeyError,
  ValueOverMaxSize,
} from "./dalli.js";
import { CacheResult, type CacheResultHash } from "./cache-result.js";
import { Deadline } from "./deadline.js";
import { KeyGrouping } from "./key-grouping.js";
import { Instrumentation } from "./instrumentation.js";
import type { Compressor } from "./compressor.js";
import { KeyManager, type KeyManagerOptions } from "./key-manager.js";
import type { Base } from "./protocol/base.js";
import { TtlSanitizer } from "./protocol/ttl-sanitizer.js";
import type {
  DeleteOptions,
  MetadataOptions,
  ReadOptions,
  RoutingOptions,
  WriteOptions,
  Serializer,
} from "./protocol/value-serializer.js";
import { Ring } from "./ring.js";
import { ServersArgNormalizer } from "./servers-arg-normalizer.js";

export type {
  DeleteOptions,
  MetadataOptions,
  ReadOptions,
  RoutingOptions,
  WriteOptions,
} from "./protocol/value-serializer.js";

export type ClientOptions = KeyManagerOptions & {
  failover?: boolean | null;
  threadsafe?: boolean | null;
  expiresIn?: number | bigint | string | { toI(): unknown } | false | null;
  compress?: boolean | null;
  compressor?: Partial<Compressor>;
  compressionMinSize?: number;
  decompressedMaxBytes?: number | null;
  valueMaxBytes?: number | string;
  maxResponseBytes?: number | string;
  serializer?: Partial<Serializer>;
  stringFastpath?: boolean | null;
  silenceMarshalWarning?: boolean | null;
  cacheNils?: boolean | null;
  raw?: boolean | null;
  otelDbStatement?: "include" | "obfuscate" | null;
  otelPeerService?: string | false | null;
  deferDrain?: boolean | null;
  socketTimeout?: number | null;
  connectTimeout?: number | null;
  downRetryDelay?: number;
  socketMaxFailures?: number | null;
  socketFailureDelay?: number | false | null;
  keepalive?: boolean | null;
  keepaliveIdle?: number | false | null;
  keepaliveInterval?: number | null;
  keepaliveCount?: number | null;
  sslContext?: unknown;
  sndbuf?: number | null;
  rcvbuf?: number | null;
  enforceReadTimeout?: boolean | null;
  verifyReplyKeys?: boolean | null;
  protocol?: unknown;
  username?: unknown;
  password?: unknown;
};

const MAX_UINT64 = 2n ** 64n - 1n;

// eslint-disable-next-line no-control-regex
const ROUTING_TOKEN_FORBIDDEN = /[\x00-\x20\x7F]/;

export class Client {
  static readonly ALLOWED_STAT_KEYS = Object.freeze(["items", "slabs", "settings"]);
  static readonly CACHE_NILS = Object.freeze({ cacheNils: true });
  static readonly EMPTY_ATTRIBUTES = Object.freeze({});
  static readonly REMOVED_OPTIONS = Object.freeze({
    protocol: "Dalli 5.0 only supports the meta protocol. The :protocol option has been removed.",
    username: "Dalli 5.0 removed SASL authentication support. The :username option is ignored.",
    password: "Dalli 5.0 removed SASL authentication support. The :password option is ignored.",
  });

  /** @internal */
  private _normalizedServers: string[];
  /** @internal */
  private _options: ClientOptions;
  /** @internal */
  private _keyManager: KeyManager;
  /** @internal */
  private _ring: Ring | null;
  /** @internal */
  private _deadlineKey: string;

  constructor(servers: unknown = null, options: ClientOptions = {}) {
    this._normalizedServers = ServersArgNormalizer.normalizeServers(servers);
    this.warnRemovedOptions(options);
    this._options = this.normalizeOptions(options);
    this._keyManager = new KeyManager(this._options);
    this._ring = null;
    this._deadlineKey = `dalli_deadline_${rbObjId(this)}`;
  }

  async get(key: string, reqOptions: ReadOptions | null = null): Promise<unknown> {
    this.validateRoutingTokensBang(reqOptions);
    return await this.perform("get", key, reqOptions);
  }

  async gat(
    key: string,
    ttl: unknown = null,
    reqOptions: ReadOptions | null = null,
  ): Promise<unknown> {
    this.validateRoutingTokensBang(reqOptions);
    return await this.perform("gat", key, this.ttlOrDefault(ttl), reqOptions);
  }

  async touch(key: string, ttl: unknown = null): Promise<true | null> {
    const resp = await this.perform("touch", key, this.ttlOrDefault(ttl));
    return resp == null ? null : true;
  }

  async getCas<T = [unknown, number]>(
    key: string,
    reqOptions: ReadOptions | null = null,
    block?: (value: unknown, cas: number) => T | Promise<T>,
  ): Promise<T | [unknown, number]> {
    this.validateRoutingTokensBang(reqOptions);
    const [value, cas] = (await this.perform("cas", key, reqOptions)) as [unknown, number];
    if (block === undefined) return [value, cas];

    return await block(value, cas);
  }

  /** @missingRailsArgs debug — PERMANENT */
  async getWithMetadata(key: string, options: MetadataOptions = {}): Promise<CacheResultHash> {
    for (;;) {
      try {
        this.validateRoutingTokensBang(options);
        this.validateTtlBang("vivify_ttl", options.vivifyTtl);
        this.validateIntegerBang("recache_ttl", options.recacheTtl);
        const validatedKey = this._keyManager.validateKey(toS(key));

        const server = await this.ring().serverForKey(validatedKey);
        return await Instrumentation.trace(
          "get_with_metadata",
          this.traceAttrs("get_with_metadata", validatedKey, server),
          async () => (await server.request("metaGet", validatedKey, options)) as CacheResultHash,
        );
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying get_with_metadata with new server");
      }
    }
  }

  async getWithMetadataResult(key: string, options: MetadataOptions = {}): Promise<CacheResult> {
    return new CacheResult(await this.getWithMetadata(key, options));
  }

  async getMulti(
    ...args: [...keys: unknown[]] | [...keys: unknown[], block: GetMultiBlock]
  ): Promise<Map<string, unknown> | null> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as GetMultiBlock) : null;
    const last = args.at(-1);
    const { reqOptions = null } =
      last != null && typeof last === "object" && !Array.isArray(last)
        ? (args.pop() as { reqOptions?: ReadOptions | null })
        : {};
    const keys = (args.flat(Infinity) as unknown[]).filter((k) => k != null);
    if (keys.length === 0) return new Map();

    this.validateRoutingTokensBang(reqOptions);

    if (block !== null) {
      return await this.getMultiYielding(keys as string[], reqOptions, block);
    } else {
      return await this.getMultiHash(keys as string[], reqOptions);
    }
  }

  async getMultiWithMetadata(
    ...args: [...keys: unknown[]] | [...keys: unknown[], block: GetMultiWithMetadataBlock]
  ): Promise<Map<string, CacheResultHash> | null> {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as GetMultiWithMetadataBlock) : null;
    const last = args.at(-1);
    const { reqOptions = null } =
      last != null && typeof last === "object" && !Array.isArray(last)
        ? (args.pop() as { reqOptions?: ReadOptions | null })
        : {};
    const keys = (args.flat(Infinity) as string[]).filter((k) => k != null);
    if (keys.length === 0) return new Map();

    this.validateRoutingTokensBang(reqOptions);

    const results = await Instrumentation.trace(
      "get_multi_with_metadata",
      this.multiTraceAttrs("get_multi_with_metadata", keys.length, keys),
      async () => {
        if (this.ring().servers.length === 1) {
          return await this.singleServerGetMultiWithMetadata(keys, reqOptions);
        } else {
          return await this.pipelinedGetsWithMetadata(keys, reqOptions);
        }
      },
    );

    if (block !== null) {
      for (const [k, metadata] of results) await block(k, metadata);
      return null;
    }

    return results;
  }

  async getMultiWithMetadataResult(...keys: unknown[]): Promise<Map<string, CacheResult>> {
    const results = (await this.getMultiWithMetadata(...keys))!;
    return new Map([...results].map(([k, hash]) => [k, new CacheResult(hash)]));
  }

  async getMultiCas(
    ...args: [...keys: unknown[]] | [...keys: unknown[], block: GetMultiCasBlock]
  ): Promise<Map<string, [unknown, number | bigint]> | null> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as GetMultiCasBlock) : null;
    const last = args.at(-1);
    const { reqOptions = null } =
      last != null && typeof last === "object" && !Array.isArray(last)
        ? (args.pop() as { reqOptions?: ReadOptions | null })
        : {};
    this.validateRoutingTokensBang(reqOptions);

    if (block !== null) {
      return await this.pipelinedGets(args, reqOptions, block);
    } else {
      const hash = new Map<string, [unknown, number | bigint]>();
      await this.pipelinedGets(args, reqOptions, (k, data) => hash.set(k, data));
      return hash;
    }
  }

  async fetch(
    key: string,
    ttl: unknown = null,
    reqOptions: (ReadOptions & WriteOptions) | null = null,
    block?: () => unknown,
  ): Promise<unknown> {
    if (this.cacheNils()) {
      reqOptions = reqOptions == null ? Client.CACHE_NILS : { ...reqOptions, ...Client.CACHE_NILS };
    }
    ttl = this.ttlOrDefault(ttl);
    const val = await this.get(key, reqOptions);
    if (!(block !== undefined && this.isNotFound(val))) return val;

    const newVal = await block();
    await this.add(key, newVal, ttl, reqOptions);
    return newVal;
  }

  /** @missingRailsArgs debug — PERMANENT */
  async fetchWithLock(
    key: string,
    options: FetchWithLockOptions | (() => unknown) = {},
    block?: () => unknown,
  ): Promise<unknown> {
    if (typeof options === "function") [options, block] = [{}, options];
    const { ttl = null, lockTtl = 30, recacheThreshold = null, reqOptions = null } = options;
    for (;;) {
      try {
        if (block === undefined) throw new ArgumentError("Block is required for fetch_with_lock");

        this.ttlOrDefault(ttl);
        this.validateTtlBang("lock_ttl", lockTtl);
        this.validateIntegerBang("recache_threshold", recacheThreshold);
        this.validateRoutingTokensBang(reqOptions);
        const validatedKey = this._keyManager.validateKey(toS(key));

        const server = await this.ring().serverForKey(validatedKey);
        return await Instrumentation.trace(
          "fetch_with_lock",
          this.traceAttrs("fetch_with_lock", validatedKey, server),
          () =>
            this.fetchWithLockRequest(
              validatedKey,
              ttl,
              lockTtl,
              recacheThreshold,
              reqOptions,
              block,
            ),
        );
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying fetch_with_lock with new server");
      }
    }
  }

  async cas(
    key: string,
    ttl: unknown = null,
    reqOptions: (ReadOptions & WriteOptions) | CasBlock | null = null,
    block?: CasBlock,
  ): Promise<number | false | null> {
    if (typeof ttl === "function") [ttl, reqOptions, block] = [null, null, ttl as CasBlock];
    else if (typeof reqOptions === "function") [reqOptions, block] = [null, reqOptions];
    return await this.casCore(key, false, ttl, reqOptions, block!);
  }

  async casBang(
    key: string,
    ttl: unknown = null,
    reqOptions: (ReadOptions & WriteOptions) | CasBlock | null = null,
    block?: CasBlock,
  ): Promise<number | false | null> {
    if (typeof ttl === "function") [ttl, reqOptions, block] = [null, null, ttl as CasBlock];
    else if (typeof reqOptions === "function") [reqOptions, block] = [null, reqOptions];
    return await this.casCore(key, true, ttl, reqOptions, block!);
  }

  /** @inventedArm fork — PERMANENT */
  /** @inventedArm forkLocal — PERMANENT */
  async quiet<T>(block: () => T | Promise<T>): Promise<T> {
    return await Thread.forkLocal(QUIET, async () => {
      const old = Thread.current().get(QUIET);
      Thread.current().set(QUIET, true);
      try {
        return await block();
      } finally {
        if (!rtest(this._options.deferDrain)) {
          await this._ring?.pipelineConsumeAndIgnoreResponses();
        }
        Thread.current().set(QUIET, old);
      }
    });
  }

  async multi<T>(block: () => T | Promise<T>): Promise<T> {
    return await this.quiet(block);
  }

  /** @inventedArm forkLocal — PERMANENT */
  async withDeadline<T>(seconds: unknown, block: (client: this) => T | Promise<T>): Promise<T> {
    if (seconds === Infinity) return await block(this);

    const deadline = new Deadline(seconds);
    return await Thread.forkLocal(this._deadlineKey, async () => {
      const outer = Thread.current().get(this._deadlineKey) as Deadline | null;
      if (outer === null || deadline.expiresAt < outer.expiresAt) {
        Thread.current().set(this._deadlineKey, deadline);
      }
      try {
        return await block(this);
      } finally {
        Thread.current().set(this._deadlineKey, outer);
      }
    });
  }

  async drainDeferredResponses(): Promise<null> {
    await this._ring?.pipelineConsumeAndIgnoreResponses();
    return null;
  }

  async set(
    key: unknown,
    value: unknown,
    ttl: unknown = null,
    reqOptions: WriteOptions | null = null,
  ): Promise<number | false | null> {
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("set", key, value, this.ttlOrDefault(ttl), 0, reqOptions)) as
      number | false | null;
  }

  async setMulti(
    hash: { [key: string]: unknown },
    ttl: unknown = null,
    reqOptions: WriteOptions | null = null,
  ): Promise<void> {
    const keys = Object.keys(hash);
    if (keys.length === 0) return;

    this.validateRoutingTokensBang(reqOptions);

    await Instrumentation.trace(
      "set_multi",
      this.multiTraceAttrs("set_multi", keys.length, keys),
      async () => {
        if (this.ring().servers.length === 1) {
          await this.singleServerSetMulti(hash, this.ttlOrDefault(ttl), reqOptions);
        } else {
          await this.pipelinedSets(hash, this.ttlOrDefault(ttl), reqOptions);
        }
      },
    );
  }

  async setCas(
    key: string,
    value: unknown,
    cas: unknown,
    ttl: unknown = null,
    reqOptions: WriteOptions | null = null,
  ): Promise<number | false | null> {
    cas = this.validateUint64Bang("cas", cas);
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("set", key, value, this.ttlOrDefault(ttl), cas, reqOptions)) as
      number | false | null;
  }

  async add(
    key: string,
    value: unknown,
    ttl: unknown = null,
    reqOptions: WriteOptions | null = null,
  ): Promise<number | false | null> {
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("add", key, value, this.ttlOrDefault(ttl), reqOptions)) as
      number | false | null;
  }

  async replace(
    key: string,
    value: unknown,
    ttl: unknown = null,
    reqOptions: WriteOptions | null = null,
  ): Promise<number | false | null> {
    return await this.replaceCas(key, value, 0, ttl, reqOptions);
  }

  async replaceCas(
    key: string,
    value: unknown,
    cas: unknown,
    ttl: unknown = null,
    reqOptions: WriteOptions | null = null,
  ): Promise<number | false | null> {
    cas = this.validateUint64Bang("cas", cas);
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("replace", key, value, this.ttlOrDefault(ttl), cas, reqOptions)) as
      number | false | null;
  }

  async deleteCas(
    key: string,
    cas: unknown = 0,
    reqOptions: DeleteOptions | null = null,
  ): Promise<boolean | null> {
    cas = this.validateUint64Bang("cas", cas);
    this.validateDeleteOptionsBang(reqOptions);
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("delete", key, cas, reqOptions)) as boolean | null;
  }

  async delete(key: string, reqOptions: DeleteOptions | null = null): Promise<boolean | null> {
    return await this.deleteCas(key, 0, reqOptions);
  }

  async deleteMulti(keys: string[], reqOptions: DeleteOptions | null = null): Promise<number> {
    if (keys.length === 0) return 0;

    this.validateDeleteOptionsBang(reqOptions);
    this.validateRoutingTokensBang(reqOptions);

    return await Instrumentation.trace(
      "delete_multi",
      this.multiTraceAttrs("delete_multi", keys.length, keys),
      async () => {
        if (this.ring().servers.length === 1) {
          return await this.singleServerDeleteMulti(keys, reqOptions);
        } else {
          return await this.pipelinedDeletes(keys, reqOptions);
        }
      },
    );
  }

  async append(
    key: string,
    value: unknown,
    reqOptions: RoutingOptions | null = null,
  ): Promise<boolean | null> {
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("append", key, toS(value), reqOptions)) as boolean | null;
  }

  async prepend(
    key: string,
    value: unknown,
    reqOptions: RoutingOptions | null = null,
  ): Promise<boolean | null> {
    this.validateRoutingTokensBang(reqOptions);
    return (await this.perform("prepend", key, toS(value), reqOptions)) as boolean | null;
  }

  async incr(
    key: string,
    amt: unknown = 1,
    ttl: unknown = null,
    default_: unknown = null,
    reqOptions: RoutingOptions | null = null,
  ): Promise<number | bigint | null> {
    amt = this.validateUint64Bang("amt", amt);
    default_ = this.validateUint64Bang("default", default_);
    this.validateRoutingTokensBang(reqOptions);

    return (await this.perform("incr", key, amt, this.ttlOrDefault(ttl), default_, reqOptions)) as
      number | bigint | null;
  }

  async decr(
    key: string,
    amt: unknown = 1,
    ttl: unknown = null,
    default_: unknown = null,
    reqOptions: RoutingOptions | null = null,
  ): Promise<number | bigint | null> {
    amt = this.validateUint64Bang("amt", amt);
    default_ = this.validateUint64Bang("default", default_);
    this.validateRoutingTokensBang(reqOptions);

    return (await this.perform("decr", key, amt, this.ttlOrDefault(ttl), default_, reqOptions)) as
      number | bigint | null;
  }

  async flush(delay: unknown = 0): Promise<(true | null)[]> {
    const d = this.validateUint64Bang("delay", delay)!;
    let firstError: unknown = null;
    const results: (true | null)[] = [];
    for (const s of this.ring().servers) {
      try {
        results.push((await s.request("flush", Number(d))) as true);
      } catch (e) {
        if (!(e instanceof Error)) throw e;
        firstError ??= e;
        results.push(null);
      }
    }
    if (firstError !== null) throw firstError;

    return results;
  }

  async flushAll(delay: unknown = 0): Promise<(true | null)[]> {
    return await this.flush(delay);
  }

  async stats(type: string | null = null): Promise<Record<string, Record<string, string> | null>> {
    if (!(type != null && Client.ALLOWED_STAT_KEYS.includes(type))) type = null;
    const values: Record<string, Record<string, string> | null> = {};
    for (const server of this.ring().servers) {
      values[server.name] = (await server.isAlive())
        ? ((await server.request("stats", type ?? "")) as Record<string, string>)
        : null;
    }
    return values;
  }

  async resetStats(): Promise<(true | null)[]> {
    const results: (true | null)[] = [];
    for (const server of this.ring().servers) {
      results.push(
        (await server.isAlive()) ? ((await server.request("resetStats")) as true) : null,
      );
    }
    return results;
  }

  async version(): Promise<Record<string, string | null>> {
    const values: Record<string, string | null> = {};
    for (const server of this.ring().servers) {
      values[server.name] = (await server.isAlive())
        ? ((await server.request("version")) as string)
        : null;
    }
    return values;
  }

  async aliveBang(): Promise<Base> {
    return await this.ring().serverForKey("");
  }

  async close(): Promise<void> {
    await this._ring?.close();
    this._ring = null;
  }

  async reset(): Promise<void> {
    await this.close();
  }

  isNotFound(val: unknown): boolean {
    return this.cacheNils() ? val === NOT_FOUND : val == null;
  }

  cacheNils(): boolean {
    return !!this._options.cacheNils;
  }

  async with<T>(...args: [...unknown[], (client: this) => T | Promise<T>]): Promise<T> {
    const block = args.at(-1);
    if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
    return await (block as (client: this) => T | Promise<T>)(this);
  }

  /** @internal */
  private validateDeleteOptionsBang(reqOptions: DeleteOptions | null | undefined): void {
    if (!isPlainHash(reqOptions)) return;

    const tombstoneTtl = reqOptions.tombstoneTtl;
    if (tombstoneTtl == null || tombstoneTtl === false) return;

    if (reqOptions.invalidate == null || reqOptions.invalidate === false) {
      throw new ArgumentError("tombstone_ttl requires invalidate: true");
    }

    this.validateTtlBang("tombstone_ttl", tombstoneTtl);
  }

  /** @internal */
  recordHitMissMetrics(
    span: { setAttributes(attrs: { [key: string]: unknown }): unknown } | null,
    keyCount: number,
    hitCount: number,
  ): void {
    if (!span) return;

    span.setAttributes({
      "db.memcached.hit_count": hitCount,
      "db.memcached.miss_count": keyCount - hitCount,
    });
  }

  /** @internal */
  private async getMultiYielding(
    keys: string[],
    reqOptions: ReadOptions | null = null,
    block: GetMultiBlock,
  ): Promise<null> {
    return await Instrumentation.traceWithResult(
      "get_multi",
      this.getMultiAttributes(keys),
      async (span) => {
        let hitCount = 0;
        await this.pipelinedGets(keys, reqOptions, async (k, data) => {
          hitCount += 1;
          await block(k, data[0]);
        });
        this.recordHitMissMetrics(span, keys.length, hitCount);
        return null;
      },
    );
  }

  /** @internal */
  private async getMultiHash(
    keys: string[],
    reqOptions: ReadOptions | null = null,
  ): Promise<Map<string, unknown>> {
    return await Instrumentation.traceWithResult(
      "get_multi",
      this.getMultiAttributes(keys),
      async (span) => {
        let hash: Map<string, unknown>;
        if (this.ring().servers.length === 1) {
          hash = await this.singleServerGetMulti(keys, reqOptions);
        } else {
          const h = new Map<string, unknown>();
          await this.pipelinedGets(keys, reqOptions, (k, data) => h.set(k, data[0]));
          hash = h;
        }
        this.recordHitMissMetrics(span, keys.length, hash.size);
        return hash;
      },
    );
  }

  /** @internal */
  private async singleServer({
    retried = false,
  }: { retried?: boolean } = {}): Promise<Base | null> {
    const server = this.ring().servers[0];
    if (server && (await server.isAlive())) return server;
    if (retried && !this.ring().isFailover()) {
      throw new NetworkError(`${server?.name} failed during this request and is still unreachable`);
    }

    return null;
  }

  /**
   * @internal
   * @missingRailsArgs debug — PERMANENT
   * @missingRailsArgs warn — PERMANENT
   */
  private async singleServerGetMulti(
    keys: string[],
    reqOptions: ReadOptions | null = null,
  ): Promise<Map<string, unknown>> {
    let retried = false;
    for (;;) {
      try {
        const callerKeys = this._keyManager.callerKeysByWireKey(keys);
        const server = await this.singleServer({ retried });
        if (!server) return new Map();

        return this.resultsForCallerKeys(
          (await server.request("readMultiReq", [...callerKeys.keys()], reqOptions)) as Map<
            string,
            unknown
          >,
          callerKeys,
        );
      } catch (e) {
        if (e instanceof RetryableNetworkError) {
          Dalli.logger().debug(rbInspect(e));
          Dalli.logger().debug("retrying single-server get_multi because of network error");
          retried = true;
          continue;
        }
        if (e instanceof UnexpectedReplyKeyError) {
          Dalli.logger().warn(e.message);
          return new Map();
        }
        throw e;
      }
    }
  }

  /**
   * @internal
   * @missingRailsArgs debug — PERMANENT
   * @missingRailsArgs warn — PERMANENT
   */
  private async singleServerGetMultiWithMetadata(
    keys: string[],
    reqOptions: ReadOptions | null = null,
  ): Promise<Map<string, CacheResultHash>> {
    let retried = false;
    for (;;) {
      try {
        const callerKeys = this._keyManager.callerKeysByWireKey(keys);
        const server = await this.singleServer({ retried });
        if (!server) return new Map();

        return this.resultsForCallerKeys(
          (await server.request(
            "readMultiWithMetadataReq",
            [...callerKeys.keys()],
            reqOptions,
          )) as Map<string, CacheResultHash>,
          callerKeys,
        );
      } catch (e) {
        if (e instanceof RetryableNetworkError) {
          Dalli.logger().debug(rbInspect(e));
          Dalli.logger().debug(
            "retrying single-server get_multi_with_metadata because of network error",
          );
          retried = true;
          continue;
        }
        if (e instanceof UnexpectedReplyKeyError) {
          Dalli.logger().warn(e.message);
          return new Map();
        }
        throw e;
      }
    }
  }

  /** @internal */
  private resultsForCallerKeys<T>(
    results: Map<string, T>,
    callerKeys: Map<string, string>,
  ): Map<string, T> {
    const hash = new Map<string, T>();
    for (const [key, value] of results) {
      const callerKey = this._keyManager.callerKey(callerKeys, key);
      if (callerKey !== undefined) hash.set(callerKey, value);
    }
    return hash;
  }

  /**
   * @internal
   * @missingRailsArgs debug — PERMANENT
   */
  private async singleServerSetMulti(
    hash: { [key: string]: unknown },
    ttl: number,
    reqOptions: WriteOptions | null | undefined,
  ): Promise<void> {
    let retried = false;
    for (;;) {
      try {
        const pairs = new Map(
          Object.entries(hash).map(([k, v]) => [this._keyManager.validateKey(toS(k)), v]),
        );
        const server = await this.singleServer({ retried });
        if (!server) throw new RingError("No server available");

        await server.request("writeMultiReq", pairs, ttl, reqOptions);
        return;
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying single-server set_multi because of network error");
        retried = true;
      }
    }
  }

  /**
   * @internal
   * @missingRailsArgs debug — PERMANENT
   */
  private async singleServerDeleteMulti(
    keys: string[],
    reqOptions: DeleteOptions | null = null,
  ): Promise<number> {
    let retried = false;
    for (;;) {
      try {
        const validatedKeys = keys.map((k) => this._keyManager.validateKey(toS(k)));
        const server = await this.singleServer({ retried });
        if (!server) throw new RingError("No server available");

        return (await server.request("deleteMultiReq", validatedKeys, reqOptions)) as number;
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying single-server delete_multi because of network error");
        retried = true;
      }
    }
  }

  /** @internal */
  getMultiAttributes(keys: string[]): { [key: string]: unknown } {
    return Instrumentation.isEnabled()
      ? this.multiTraceAttrs("get_multi", keys.length, keys)
      : Client.EMPTY_ATTRIBUTES;
  }

  /** @internal */
  traceAttrs(operation: string, key: string, server: Base): { [key: string]: unknown } {
    const attrs: { [key: string]: unknown } = {
      "db.operation.name": operation,
      "server.address": server.hostname,
    };
    if (server.socketType === "tcp") attrs["server.port"] = server.port;
    if (this._options.otelPeerService != null && this._options.otelPeerService !== false)
      attrs["peer.service"] = this._options.otelPeerService;
    return this.addQueryText(attrs, operation, key);
  }

  /** @internal */
  multiTraceAttrs(operation: string, keyCount: number, keys: string[]): { [key: string]: unknown } {
    const attrs: { [key: string]: unknown } = {
      "db.operation.name": operation,
      "db.memcached.key_count": keyCount,
    };
    if (this._options.otelPeerService != null && this._options.otelPeerService !== false)
      attrs["peer.service"] = this._options.otelPeerService;
    return this.addQueryText(attrs, operation, keys);
  }

  /** @internal */
  addQueryText(
    attrs: { [key: string]: unknown },
    operation: string,
    keyOrKeys: string | string[],
  ): { [key: string]: unknown } {
    switch (this._options.otelDbStatement) {
      case "include":
        attrs["db.query.text"] = `${operation} ${[keyOrKeys].flat().join(" ")}`;
        break;
      case "obfuscate":
        attrs["db.query.text"] = `${operation} ?`;
        break;
    }
    return attrs;
  }

  /** @internal */
  validateIntegerBang(name: string, value: unknown): number | bigint | null {
    if (value == null) return null;

    try {
      return typeof value === "string" ? kernelInteger(value, 10) : kernelInteger(value);
    } catch (e) {
      if (!(
        e instanceof ArgumentError ||
        e instanceof TypeError ||
        e instanceof FloatDomainError
      )) {
        throw e;
      }
      throw new ArgumentError(`${name} must be an Integer, got ${rbInspect(value)}`);
    }
  }

  /** @internal */
  private validateUint64Bang(name: string, value: unknown): bigint | null {
    if (value == null) return null;

    let int: number | bigint | null = null;
    if (typeof value === "bigint" || Number.isInteger(value)) int = value as number | bigint;
    else if (typeof value === "string") int = kernelInteger(value, 10, { exception: false });
    if (int !== null && int >= 0 && int <= MAX_UINT64) return BigInt(int);

    throw new ArgumentError(
      `${name} must be an Integer between 0 and ${MAX_UINT64}, got ${rbInspect(value)}`,
    );
  }

  /** @internal */
  private validateRoutingTokensBang(reqOptions: RoutingOptions | null | undefined): void {
    if (!isPlainHash(reqOptions)) return;

    this.validateRoutingTokenBang("p_token", reqOptions.pToken);
    this.validateRoutingTokenBang("l_token", reqOptions.lToken);
  }

  /** @internal */
  private validateRoutingTokenBang(name: string, value: unknown): void {
    if (value == null || value === "") return;
    if (typeof value !== "string") {
      throw new ArgumentError(`${name} must be a String, got ${rbObjClassname(value)}`);
    }
    if (!ROUTING_TOKEN_FORBIDDEN.test(value)) return;

    throw new ArgumentError(`${name} must not contain whitespace or control characters`);
  }

  /** @internal */
  private async casCore(
    key: string,
    alwaysSet: boolean,
    ttl: unknown,
    reqOptions: (ReadOptions & WriteOptions) | null | undefined,
    block: (value: unknown) => unknown,
  ): Promise<number | false | null> {
    this.validateRoutingTokensBang(reqOptions);
    ttl = this.ttlOrDefault(ttl);
    const [value, cas] = (await this.perform("cas", key, reqOptions)) as [unknown, number];
    if (!alwaysSet && this.isCasMiss(value, cas)) return null;

    const newvalue = await block(value);
    if (cas === 0)
      return (await this.perform("add", key, newvalue, ttl, reqOptions)) as number | false | null;

    return (await this.perform("set", key, newvalue, ttl, cas, reqOptions)) as
      number | false | null;
  }

  /** @internal */
  private isCasMiss(value: unknown, cas: number): boolean {
    return this.cacheNils() ? cas === 0 : value == null;
  }

  /**
   * @internal
   * @missingRailsArgs set — PERMANENT
   */
  private async fetchWithLockRequest(
    key: string,
    ttl: unknown,
    lockTtl: MetadataOptions["vivifyTtl"],
    recacheThreshold: MetadataOptions["recacheTtl"],
    reqOptions: (ReadOptions & WriteOptions) | null | undefined,
    block: () => unknown,
  ): Promise<unknown> {
    const server = await this.ring().serverForKey(key);
    const metaOptions: MetadataOptions = isPlainHash(reqOptions) ? { ...reqOptions } : {};
    metaOptions.vivifyTtl = lockTtl;
    metaOptions.recacheTtl = recacheThreshold;
    const result = (await server.request("metaGet", key, metaOptions)) as CacheResultHash;

    if (!result.wonRecache) return result.value;

    const callerKey = this._keyManager.keyWithoutNamespace(key);
    const newVal = await block();
    await this.set(callerKey, newVal, this.ttlOrDefault(ttl), reqOptions);
    return newVal;
  }

  /** @internal */
  private ttlOrDefault(ttl: unknown): number {
    if (ttl == null || ttl === false) ttl = this._options.expiresIn || 0;
    if (
      typeof ttl === "number" &&
      Number.isInteger(ttl) &&
      ttl >= TtlSanitizer.MIN_EXPIRATION_TIME &&
      ttl <= TtlSanitizer.MAX_ACCEPTABLE_EXPIRATION_INTERVAL
    ) {
      return ttl;
    }

    return this.validateTtlBang("ttl", ttl)!;
  }

  /** @internal */
  private validateTtlBang(name: string, value: unknown): number | null {
    if (value == null) return null;
    if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= TtlSanitizer.MIN_EXPIRATION_TIME &&
      value <= TtlSanitizer.MAX_ACCEPTABLE_EXPIRATION_INTERVAL
    ) {
      return value;
    }

    let ttl = this.ttlToI(name, value);
    const min = TtlSanitizer.MIN_EXPIRATION_TIME;
    const max = TtlSanitizer.MAX_EXPIRATION_TIME;
    ttl = TtlSanitizer.sanitize(ttl);
    if (ttl >= min && ttl <= max) return ttl;

    throw new ArgumentError(
      `${name} must be a number of seconds no smaller than ${min} or a Unix time ` +
        `no later than ${max}, got ${rbInspect(value)}`,
    );
  }

  /** @internal */
  private ttlToI(name: string, value: unknown): number {
    try {
      return Number(typeof value === "string" ? kernelInteger(value, 10) : toI(value));
    } catch (e) {
      if (!(
        e instanceof ArgumentError ||
        e instanceof NoMethodError ||
        e instanceof FloatDomainError
      )) {
        throw e;
      }
      throw new ArgumentError(`${name} must be an Integer, got ${rbInspect(value)}`);
    }
  }

  /** @internal */
  private ring(): Ring {
    return (this._ring ??= new Ring(this._normalizedServers, {
      ...this._options,
      deadlineKey: this._deadlineKey,
    }));
  }

  /**
   * @internal
   * @missingRailsArgs debug — PERMANENT
   */
  private async perform(op: string, key: unknown, ...args: unknown[]): Promise<unknown> {
    for (;;) {
      const validatedKey = this._keyManager.validateKey(toS(key));

      try {
        const server = await this.ring().serverForKey(validatedKey);

        if (Instrumentation.isEnabled()) {
          const opName = op;
          return await Instrumentation.trace(
            opName,
            this.traceAttrs(opName, validatedKey, server),
            () => server.request(op, validatedKey, ...args),
          );
        } else {
          return await server.request(op, validatedKey, ...args);
        }
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying request with new server");
      }
    }
  }

  /** @internal */
  private normalizeOptions(options: ClientOptions): ClientOptions {
    const opts: ClientOptions = { ...options };
    delete opts.username;
    delete opts.password;
    if (opts.expiresIn) opts.expiresIn = this.ttlToI("expires_in", opts.expiresIn);
    this.validateKeepaliveOptionsBang(opts);
    return opts;
  }

  /** @internal */
  private static readonly KEEPALIVE_OPTION_MAXIMUMS = {
    keepaliveIdle: 32_767,
    keepaliveInterval: 32_767,
    keepaliveCount: 127,
  } as const;

  /** @internal */
  private validateKeepaliveOptionsBang(opts: ClientOptions): void {
    for (const [name, max] of Object.entries(Client.KEEPALIVE_OPTION_MAXIMUMS)) {
      const value = (opts as Record<string, unknown>)[name];
      if (value == null || (value === false && name === "keepaliveIdle")) continue;
      if (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max) continue;

      throw new ArgumentError(
        `${name} must be an Integer between 1 and ${max}, got ${rbInspect(value)}`,
      );
    }
  }

  /** @internal */
  private warnRemovedOptions(opts: ClientOptions): void {
    for (const [key, message] of Object.entries(Client.REMOVED_OPTIONS)) {
      if (!Object.hasOwn(opts, key)) continue;

      Dalli.logger().warn(message);
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  keyGrouping() {
    return Object.assign(Object.create(KeyGrouping) as typeof KeyGrouping, {
      _ring: this.ring(),
      _unrouted: null,
      _unroutedOnFirstAttempt: null,
    });
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async pipelinedGets(
    keys: unknown[],
    reqOptions: ReadOptions | null | undefined,
    block: GetMultiCasBlock,
  ): Promise<Map<string, [unknown, number | bigint]> | null> {
    if (keys.length === 0) return new Map();

    const grouping = this.keyGrouping();
    for (;;) {
      try {
        await this.ring().lock(async () => {
          const callerKeys = this._keyManager.callerKeysByWireKey(keys.flat(Infinity));
          const grouped = await grouping.groupsForKeys([...callerKeys.keys()], "get");
          const replies = new Queue<() => Promise<void> | void>();
          const [stopped, locks] = [new AbortController(), [] as (<T>(block: () => T) => T)[]];
          let unmarshalError: UnmarshalError | null = null;
          const push = (key: string, value: unknown, cas: number | bigint, yielded: () => void) =>
            replies.push(async () => {
              const k = this._keyManager.callerKey(callerKeys, key);
              if (k !== undefined) {
                await locks.reduce(
                  (run, lock) => () => lock(run),
                  () => block(k, [value, cas]),
                )();
              }
              yielded();
            });
          const drain = (drained: () => void) => replies.push(drained);
          const requests = [...grouped].map(async ([server, wireKeys]) => {
            try {
              const { signal } = stopped;
              await server!.request(
                "pipelinedGet",
                wireKeys,
                reqOptions,
                push,
                signal,
                locks,
                drain,
              );
            } catch (e) {
              if (!(e instanceof UnmarshalError)) throw e;
              unmarshalError ??= e;
            }
          });
          const yields = (async () => {
            for (let reply; (reply = await replies.pop()) !== null;) await reply();
          })();
          try {
            await Promise.all([yields, Promise.all(requests).then(() => replies.close())]);
          } finally {
            stopped.abort();
            replies.clear();
            replies.close();
            await Promise.allSettled(requests);
            if (Thread.current().isAlive()) await yields;
          }
          if (unmarshalError !== null) throw unmarshalError;
        });
        return null;
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying pipelined gets because of timeout");
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async pipelinedGetsWithMetadata(
    keys: string[],
    reqOptions: ReadOptions | null | undefined,
  ): Promise<Map<string, CacheResultHash>> {
    if (keys.length === 0) return new Map();

    const grouping = this.keyGrouping();
    for (;;) {
      try {
        return await this.ring().lock(async () => {
          const results = new Map<string, CacheResultHash>();
          const callerKeys = this._keyManager.callerKeysByWireKey(keys);
          const groups = await grouping.groupsForKeys([...callerKeys.keys()], "get");
          for (const [server, keysForServer] of groups) {
            try {
              const replies = (await server!.request(
                "readMultiWithMetadataReq",
                keysForServer,
                reqOptions,
              )) as Map<string, CacheResultHash>;
              for (const [key, metadata] of replies) {
                const callerKey = this._keyManager.callerKey(callerKeys, key);
                if (callerKey !== undefined) results.set(callerKey, metadata);
              }
            } catch (e) {
              if (
                e instanceof NetworkError ||
                e instanceof UnmarshalError ||
                e instanceof DeadlineExceededError ||
                !(e instanceof DalliError)
              ) {
                throw e;
              }
              Dalli.logger().debug(rbInspect(e));
              Dalli.logger().debug(`unable to get keys for server ${server!.name}`);
            }
          }
          return results;
        });
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying pipelined get with metadata because of network error");
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async pipelinedSets(
    hash: { [key: string]: unknown },
    ttl: number,
    reqOptions: WriteOptions | null | undefined,
  ): Promise<void> {
    if (Object.keys(hash).length === 0) return;
    const grouping = this.keyGrouping();
    for (;;) {
      try {
        let valueError: DalliError | null = null;
        await this.ring().lock(async () => {
          const pairs = new Map(
            Object.entries(hash).map(([k, v]) => [this._keyManager.validateKey(toS(k)), v]),
          );
          const groups = await grouping.groupsForKeys([...pairs.keys()], "set");
          for (const [server, keysForServer] of groups) {
            for (const key of keysForServer) {
              try {
                await server!.request("pipelinedSet", key, pairs.get(key), ttl, reqOptions);
              } catch (e) {
                if (e instanceof NetworkError || e instanceof DeadlineExceededError) throw e;
                if (e instanceof MarshalError || e instanceof ValueOverMaxSize) {
                  valueError ??= e;
                } else if (e instanceof DalliError) {
                  Dalli.logger().debug(rbInspect(e));
                  Dalli.logger().debug(`unable to set key ${key} for server ${server!.name}`);
                } else {
                  throw e;
                }
              }
            }
          }
          for (const server of groups.keys()) {
            try {
              await server!.request("noop");
            } catch (e) {
              if (e instanceof NetworkError || e instanceof DeadlineExceededError) throw e;
              if (!(e instanceof DalliError)) throw e;
              Dalli.logger().debug(rbInspect(e));
              Dalli.logger().debug(`unable to complete pipelined set on server ${server!.name}`);
            }
          }
        });
        grouping.raiseForUnroutedBang("written");
        if (valueError !== null) throw valueError;
        return;
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying pipelined sets because of network error");
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async pipelinedDeletes(
    keys: unknown[],
    reqOptions: DeleteOptions | null | undefined,
  ): Promise<number> {
    if (keys.length === 0) return 0;
    const grouping = this.keyGrouping();
    for (;;) {
      try {
        const deleted = await this.ring().lock(async () => {
          const validatedKeys = keys.map((k) => this._keyManager.validateKey(toS(k)));
          const groups = await grouping.groupsForKeys(validatedKeys, "delete");
          const sent = new Map<Base, unknown[]>();
          for (const [server, keysForServer] of groups) {
            const deletes: unknown[] = [];
            sent.set(server!, deletes);
            for (const key of keysForServer) {
              try {
                deletes.push(await server!.request("pipelinedDelete", key, reqOptions));
              } catch (e) {
                if (e instanceof NetworkError || e instanceof DeadlineExceededError) throw e;
                if (!(e instanceof DalliError)) throw e;
                Dalli.logger().debug(rbInspect(e));
                Dalli.logger().debug(`unable to delete key ${key} for server ${server!.name}`);
              }
            }
          }
          let sum = 0;
          for (const [server, deletes] of sent) {
            try {
              sum += (await server.request("finishPipelinedDelete", deletes)) as number;
            } catch (e) {
              if (e instanceof NetworkError || e instanceof DeadlineExceededError) throw e;
              if (!(e instanceof DalliError)) throw e;
              Dalli.logger().debug(rbInspect(e));
              Dalli.logger().debug(`unable to complete pipelined delete on server ${server.name}`);
            }
          }
          return sum;
        });
        grouping.raiseForUnroutedBang("deleted");
        return deleted;
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying pipelined deletes because of network error");
      }
    }
  }
}

Dalli.Client = Client;

type FetchWithLockOptions = {
  ttl?: unknown;
  lockTtl?: MetadataOptions["vivifyTtl"];
  recacheThreshold?: MetadataOptions["recacheTtl"];
  reqOptions?: (ReadOptions & WriteOptions) | null;
};
type CasBlock = (value: unknown) => unknown;
type GetMultiBlock = (k: string, v: unknown) => unknown;
type GetMultiWithMetadataBlock = (k: string, metadata: CacheResultHash) => unknown;
type GetMultiCasBlock = (k: string, data: [unknown, number | bigint]) => unknown;
