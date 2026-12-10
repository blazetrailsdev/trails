import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import {
  Dalli,
  NOT_FOUND,
  NetworkError,
  RetryableNetworkError,
  UnexpectedReplyKeyError,
} from "./dalli.js";
import { KeyManager } from "./key-manager.js";
import type { Base } from "./protocol/base.js";
import { TtlSanitizer } from "./protocol/ttl-sanitizer.js";
import type { RequestOptions } from "./protocol/value-serializer.js";
import { Ring } from "./ring.js";
import { ServersArgNormalizer } from "./servers-arg-normalizer.js";

export type ClientOptions = { [key: string]: unknown };

const MAX_UINT64 = 2n ** 64n - 1n;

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

  constructor(servers: unknown = null, options: ClientOptions = {}) {
    this._normalizedServers = ServersArgNormalizer.normalizeServers(servers);
    this.warnRemovedOptions(options);
    this._options = this.normalizeOptions(options);
    this._keyManager = new KeyManager(this._options);
    this._ring = null;
  }

  async get(key: string, reqOptions: RequestOptions = null): Promise<unknown> {
    return await this.perform("get", key, reqOptions);
  }

  async touch(key: string, ttl: unknown = null): Promise<true | null> {
    const resp = await this.perform("touch", key, this.ttlOrDefault(ttl));
    return resp == null ? null : true;
  }

  async getCas<T = [unknown, number]>(
    key: string,
    reqOptions: RequestOptions = null,
    block?: (value: unknown, cas: number) => T | Promise<T>,
  ): Promise<T | [unknown, number]> {
    const [value, cas] = (await this.perform("cas", key, reqOptions)) as [unknown, number];
    if (block === undefined) return [value, cas];

    return await block(value, cas);
  }

  async getMulti(
    ...args: [...keys: unknown[]] | [...keys: unknown[], block: (k: string, v: unknown) => void]
  ): Promise<Map<string, unknown> | null> {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (k: string, v: unknown) => void) : null;
    const last = args.at(-1);
    const { reqOptions = null } =
      last != null && typeof last === "object" && !Array.isArray(last)
        ? (args.pop() as { reqOptions?: RequestOptions })
        : {};
    const keys = (args.flat(Infinity) as unknown[]).filter((k) => k != null);
    if (keys.length === 0) return new Map();

    const hash = await this.getMultiHash(keys as string[], reqOptions);
    if (block === null) return hash;

    for (const [k, v] of hash) block(k, v);
    return null;
  }

  async fetch(
    key: string,
    ttl: unknown = null,
    reqOptions: RequestOptions = null,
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

  async cas(
    key: string,
    ttl: unknown = null,
    reqOptions: RequestOptions | CasBlock = null,
    block?: CasBlock,
  ): Promise<number | false | null> {
    if (typeof ttl === "function") [ttl, reqOptions, block] = [null, null, ttl as CasBlock];
    else if (typeof reqOptions === "function") [reqOptions, block] = [null, reqOptions];
    return await this.casCore(key, false, ttl, reqOptions as RequestOptions, block!);
  }

  async casBang(
    key: string,
    ttl: unknown = null,
    reqOptions: RequestOptions | CasBlock = null,
    block?: CasBlock,
  ): Promise<number | false | null> {
    if (typeof ttl === "function") [ttl, reqOptions, block] = [null, null, ttl as CasBlock];
    else if (typeof reqOptions === "function") [reqOptions, block] = [null, reqOptions];
    return await this.casCore(key, true, ttl, reqOptions as RequestOptions, block!);
  }

  async set(
    key: string,
    value: unknown,
    ttl: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | false> {
    return (await this.perform("set", key, value, this.ttlOrDefault(ttl), 0, reqOptions)) as
      | number
      | false;
  }

  async setCas(
    key: string,
    value: unknown,
    cas: unknown,
    ttl: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | false> {
    const casValue = this.validateUint64("cas", cas);
    return (await this.perform("set", key, value, this.ttlOrDefault(ttl), casValue, reqOptions)) as
      | number
      | false;
  }

  async add(
    key: string,
    value: unknown,
    ttl: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | false> {
    return (await this.perform("add", key, value, this.ttlOrDefault(ttl), reqOptions)) as
      | number
      | false;
  }

  async replace(
    key: string,
    value: unknown,
    ttl: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | false> {
    return await this.replaceCas(key, value, 0, ttl, reqOptions);
  }

  async replaceCas(
    key: string,
    value: unknown,
    cas: unknown,
    ttl: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | false> {
    const casValue = this.validateUint64("cas", cas);
    return (await this.perform(
      "replace",
      key,
      value,
      this.ttlOrDefault(ttl),
      casValue,
      reqOptions,
    )) as number | false;
  }

  async deleteCas(
    key: string,
    cas: unknown = 0,
    reqOptions: RequestOptions = null,
  ): Promise<boolean> {
    const casValue = this.validateUint64("cas", cas);
    return (await this.perform("delete", key, casValue, reqOptions)) as boolean;
  }

  async delete(key: string, reqOptions: RequestOptions = null): Promise<boolean> {
    return await this.deleteCas(key, 0, reqOptions);
  }

  async incr(
    key: string,
    amt: unknown = 1,
    ttl: unknown = null,
    default_: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | bigint | null> {
    const amount = this.validateUint64("amt", amt);
    const dflt = this.validateUint64("default", default_);

    return (await this.perform("incr", key, amount, this.ttlOrDefault(ttl), dflt, reqOptions)) as
      | number
      | bigint
      | null;
  }

  async decr(
    key: string,
    amt: unknown = 1,
    ttl: unknown = null,
    default_: unknown = null,
    reqOptions: RequestOptions = null,
  ): Promise<number | bigint | null> {
    const amount = this.validateUint64("amt", amt);
    const dflt = this.validateUint64("default", default_);

    return (await this.perform("decr", key, amount, this.ttlOrDefault(ttl), dflt, reqOptions)) as
      | number
      | bigint
      | null;
  }

  async flush(delay: unknown = 0): Promise<(true | null)[]> {
    const d = this.validateUint64("delay", delay)!;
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

  async with<T>(block: (client: this) => T | Promise<T>): Promise<T> {
    return await block(this);
  }

  /** @internal */
  private async getMultiHash(
    keys: string[],
    reqOptions: RequestOptions = null,
  ): Promise<Map<string, unknown>> {
    if (this.ring().servers.length === 1) return await this.singleServerGetMulti(keys, reqOptions);

    for (;;) {
      try {
        const callerKeys = this._keyManager.callerKeysByWireKey(keys);
        const hash = new Map<string, unknown>();
        const grouped = await this.ring().keysGroupedByServer([...callerKeys.keys()]);
        for (const [server, wireKeys] of grouped) {
          if (server === null) continue;
          const results = (await server.request("readMultiReq", wireKeys, reqOptions)) as Map<
            string,
            unknown
          >;
          for (const [key, value] of this.resultsForCallerKeys(results, callerKeys)) {
            hash.set(key, value);
          }
        }
        return hash;
      } catch (e) {
        if (!(e instanceof RetryableNetworkError)) throw e;
        Dalli.logger().debug(rbInspect(e));
        Dalli.logger().debug("retrying pipelined gets because of timeout");
      }
    }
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
    reqOptions: RequestOptions = null,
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

  /** @internal */
  private resultsForCallerKeys(
    results: Map<string, unknown>,
    callerKeys: Map<string, string>,
  ): Map<string, unknown> {
    const hash = new Map<string, unknown>();
    for (const [key, value] of results) {
      const callerKey = this._keyManager.callerKey(callerKeys, key);
      if (callerKey !== undefined) hash.set(callerKey, value);
    }
    return hash;
  }

  /** @internal */
  private validateUint64(name: string, value: unknown): bigint | null {
    if (value == null) return null;

    let int: bigint | null = null;
    if (typeof value === "number" && Number.isInteger(value)) int = BigInt(value);
    else if (typeof value === "bigint") int = value;
    else if (typeof value === "string" && /^[+-]?\d+(_\d+)*$/.test(value))
      int = BigInt(value.replace(/_/g, ""));
    if (int !== null && int >= 0n && int <= MAX_UINT64) return int;

    throw new ArgumentError(
      `${name} must be an Integer between 0 and ${MAX_UINT64}, got ${rbInspect(value)}`,
    );
  }

  /** @internal */
  private async casCore(
    key: string,
    alwaysSet: boolean,
    ttl: unknown,
    reqOptions: RequestOptions,
    block: (value: unknown) => unknown,
  ): Promise<number | false | null> {
    ttl = this.ttlOrDefault(ttl);
    const [value, cas] = (await this.perform("cas", key, reqOptions)) as [unknown, number];
    if (!alwaysSet && this.isCasMiss(value, cas)) return null;

    const newvalue = await block(value);
    if (cas === 0)
      return (await this.perform("add", key, newvalue, ttl, reqOptions)) as number | false;

    return (await this.perform("set", key, newvalue, ttl, cas, reqOptions)) as number | false;
  }

  /** @internal */
  private isCasMiss(value: unknown, cas: number): boolean {
    return this.cacheNils() ? cas === 0 : value == null;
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

    return this.validateTtl("ttl", ttl)!;
  }

  /** @internal */
  private validateTtl(name: string, value: unknown): number | null {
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
    if (typeof value === "string") {
      if (!/^[+-]?\d+(_\d+)*$/.test(value)) {
        throw new ArgumentError(`${name} must be an Integer, got ${rbInspect(value)}`);
      }
      return parseInt(value.replace(/_/g, ""), 10);
    }
    const toI = (value as { toI?: () => number } | null)?.toI;
    const n =
      typeof toI === "function"
        ? toI.call(value)
        : typeof value === "number"
          ? value
          : typeof value === "bigint"
            ? Number(value)
            : NaN;
    if (typeof n !== "number" || !Number.isFinite(n)) {
      throw new ArgumentError(`${name} must be an Integer, got ${rbInspect(value)}`);
    }
    return Math.trunc(n);
  }

  /** @internal */
  private ring(): Ring {
    return (this._ring ??= new Ring(this._normalizedServers, this._options));
  }

  /**
   * @internal
   * @missingRailsArgs debug — PERMANENT
   */
  private async perform(op: string, key: string, ...args: unknown[]): Promise<unknown> {
    for (;;) {
      const validatedKey = this._keyManager.validateKey(String(key));

      try {
        const server = await this.ring().serverForKey(validatedKey);
        return await server.request(op, validatedKey, ...args);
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
}

Dalli.Client = Client;

type CasBlock = (value: unknown) => unknown;
