import "../../constants.dalli.generated.js";
import type { ConnectionPool } from "@blazetrails/connection-pool";
import { RACK_SESSION_OPTIONS, Utils } from "@blazetrails/rack";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import {
  DEFAULT_OPTIONS,
  PersistedSecure,
  SecureSessionHash,
  SessionId,
} from "@blazetrails/rack-session";
import type { PersistedRequest, PersistedSession, SessionClass } from "@blazetrails/rack-session";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { hashAref, hashDelete, reject } from "@blazetrails/ruby-compat/hash";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import {
  rbInspect,
  rbModName,
  rbObjRespondTo,
  rbProcCall,
  rtest,
  TopLevel,
  toS,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { verbose } from "@blazetrails/ruby-compat/verbose";
import { Client, type ClientOptions } from "../../client.js";
import { Dalli as DalliModule, DalliError, UnmarshalError } from "../../dalli.js";

type Hash = Record<string, unknown>;
type Found = [SessionId | null, Hash];
const POOL_OPTIONS = Object.freeze({ poolSize: "size", poolTimeout: "timeout" });

/** @noRailsEquivalent PERMANENT */
class AsyncSessionHash extends SecureSessionHash {
  private loading: Promise<void> | null = null;

  static {
    Object.defineProperty(this, "name", { value: SecureSessionHash.name });
    const readers = "each get dig fetch hasKey toHash isEmpty keys values".split(" ");
    const writers = "set clear destroy update replace delete".split(" ");
    for (const name of [...readers, ...writers]) {
      const method = Reflect.get(this.prototype, name) as (...args: unknown[]) => unknown;
      const load = async function (this: AsyncSessionHash, ...args: unknown[]) {
        if (!this.isLoaded() && (writers.includes(name) || this.isExists())) await this.loadBang();
        if (["update", "replace"].includes(name)) {
          args[0] = (await (args[0] as PersistedSession).toHash?.()) ?? args[0];
        }
        return await method.apply(this, args);
      };
      Reflect.set(this.prototype, name, load);
    }
  }

  /** @internal */
  override async loadBang(): Promise<void> {
    await (this.loading ??= (async () => {
      const [id, session] = await this["_store"]!.loadSession(this["req"]!);
      this.setId(id);
      this.data = this.stringifyKeys(session);
      this.loaded = true;
    })().finally(() => (this.loading = null)));
  }
}

export class Dalli extends PersistedSecure {
  static readonly MissingSessionError = class MissingSessionError extends StandardError {};
  static readonly RACK_SESSION_PERSISTED = "rack.session.persisted";
  static readonly DEFAULT_DALLI_OPTIONS: ClientOptions & {
    memcacheServer?: string | string[] | null;
  } = {
    namespace: "rack:session",
  };
  readonly data: Client | ConnectionPool<Client>;
  /** @internal */
  private readonly _defaultTtl: number;

  constructor(app?: RackApp, options: Hash = {}) {
    super(app, options);
    this._defaultTtl = this.ttl(this.defaultOptions.expireAfter as number | null);
    this.data = this.buildDataSource(options);
  }

  override async context(env: RackEnv, app: RackApp | undefined = this.app): Promise<RackResponse> {
    let body: unknown = null;
    try {
      return await super.context(env, async (appEnv) => {
        const response = await (rbProcCall(app, appEnv) as Promise<RackResponse>);
        body = response[2];
        return response;
      });
    } catch (e) {
      if (!(e instanceof Dalli.MissingSessionError)) throw e;
      if (rbObjRespondTo(body, "close")) await (body as { close(): unknown }).close();
      return this.missingSessionResponse(env);
    }
  }

  override async findSession(req: PersistedRequest, sid: SessionId | null): Promise<Found> {
    return await this.withDalliClient<Found>([null, {}], async (dc) => {
      let existingSession = await this.existingSessionForSid(dc, sid);
      if (existingSession == null) {
        sid = await this.createSidWithEmptySession(dc);
        existingSession = {};
      }
      this.updateSessionPersistedData(req, { id: sid });
      return [sid, existingSession];
    });
  }

  override async writeSession(
    req: PersistedRequest,
    sid: SessionId | null,
    session: Hash,
    options: Hash,
  ): Promise<SessionId | false> {
    if (!rtest(sid)) return false;
    const key = this.memcachedKeyFromSid(sid);
    if (key == null) return false;
    return await this.withDalliClient<SessionId | false>(false, async (dc) => {
      await this.writeSessionSafelyBang(dc, sid, this.sessionPersistedData(req), {
        writeArgs: [
          this.memcachedKeyFromSid(sid)!,
          session,
          this.ttl(hashAref(options, "expireAfter") as number | null),
        ],
      });
      return sid;
    });
  }

  override async deleteSession(
    _req: PersistedRequest | null,
    sid: SessionId,
    options: Hash,
  ): Promise<SessionId | null> {
    return await this.withDalliClient<SessionId | null>(undefined, async (dc) => {
      const key = this.memcachedKeyFromSid(sid);
      if (key != null) await this.deleteSessionKey(dc, key);
      return rtest(hashAref(options, "drop")) ? null : await this.generateSidWith(dc);
    });
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  override sessionClass(): SessionClass {
    return AsyncSessionHash;
  }

  /** @internal */
  private async deleteSessionKey(client: Client, key: string): Promise<void> {
    try {
      await client.delete(key);
    } catch (e) {
      if (!(e instanceof DalliError || e instanceof Errno.ECONNREFUSED)) throw e;
      DalliModule.logger().warn(
        `${rbModName(this.constructor)} failed to delete a session from memcached: ${rbModName(e.constructor)}: ${e.message}`,
      );
      throw e;
    }
  }

  /** @internal */
  private memcachedKeyFromSid(sid: unknown): string | null {
    return rbObjRespondTo(sid, "privateId") ? (sid as SessionId).privateId : null;
  }

  /** @internal */
  private async existingSessionForSid(client: Client, sid: SessionId | null): Promise<Hash | null> {
    if (!(rtest(sid) && !sid.isEmpty())) return null;
    const key = this.memcachedKeyFromSid(sid);
    if (key == null) return null;
    try {
      return (await client.get(key)) as Hash | null;
    } catch (e) {
      if (!(e instanceof UnmarshalError)) throw e;
      DalliModule.logger().warn(
        `${rbModName(this.constructor)} couldn't decode a stored session, so it started a new one: ${e.message}`,
      );
      return null;
    }
  }

  /** @internal */
  private async createSidWithEmptySession(client: Client): Promise<SessionId> {
    for (;;) {
      const sid = await this.generateSidWith(client);
      const key = this.memcachedKeyFromSid(sid);
      if (key != null && rtest(await client.add(key, {}, this._defaultTtl))) return sid;
    }
  }

  /** @internal */
  private async generateSidWith(client: Client): Promise<SessionId> {
    for (;;) {
      const rawSid: unknown = this.generateSid();
      const sid = typeof rawSid === "string" ? new SessionId(rawSid) : (rawSid as SessionId);
      const key = this.memcachedKeyFromSid(sid);
      if (!(key != null && rtest(await client.get(key)))) return sid;
    }
  }

  /** @internal */
  private buildDataSource(options: Hash): Client | ConnectionPool<Client> {
    const [serverConfigurations, clientOptions, poolOptions] = this.extractDalliOptions(options);
    if (Object.keys(poolOptions).length === 0) {
      return new Client(serverConfigurations, clientOptions);
    } else {
      this.ensureConnectionPoolAddedBang();
      return new TopLevel.ConnectionPool!(
        poolOptions,
        () => new Client(serverConfigurations, { ...clientOptions, threadsafe: false }),
      );
    }
  }

  /** @internal */
  private missingSessionResponse(env: RackEnv): RackResponse {
    const options = (env[RACK_SESSION_OPTIONS] ?? this.defaultOptions) as Hash;
    const cookie = Utils.deleteSetCookieHeader(this.key, {
      path: hashAref(options, "path"),
      domain: hashAref(options, "domain"),
    });
    return [401, { "content-type": "text/plain", "set-cookie": cookie }, ["Wrong session ID"]];
  }

  /** @internal */
  private async writeSessionSafelyBang(
    dalliClient: Client,
    sid: SessionId,
    persistedData: { id: unknown } | null,
    { writeArgs }: { writeArgs: [string, Hash, number] },
  ): Promise<void> {
    if (persistedData != null && persistedData.id === sid) {
      if (!rtest(await dalliClient.replace(...writeArgs))) throw new Dalli.MissingSessionError();
    } else {
      await dalliClient.set(...writeArgs);
    }
  }

  /** @internal */
  private extractDalliOptions(options: Hash): [unknown, ClientOptions, Hash] {
    if (rtest(options.cache)) {
      throw new RuntimeError("Rack::Session::Dalli no longer supports the :cache option.");
    }
    const clientOptions = this.retrieveClientOptions(options);
    const serverConfigurations = hashDelete(clientOptions, "memcacheServer");
    return [serverConfigurations, clientOptions, this.retrievePoolOptions(options)];
  }

  /** @internal */
  private retrieveClientOptions(options: Hash): ClientOptions {
    const filteredOpts = reject(
      options,
      (k) => Object.hasOwn(DEFAULT_OPTIONS, k) || Object.hasOwn(POOL_OPTIONS, k),
    );
    return { ...Dalli.DEFAULT_DALLI_OPTIONS, ...filteredOpts };
  }

  /** @internal */
  private retrievePoolOptions(options: Hash): Hash {
    const poolOptions: Hash = {};
    for (const [option, poolOption] of Object.entries(POOL_OPTIONS)) {
      if (rtest(options[option])) poolOptions[poolOption] = options[option];
    }
    return poolOptions;
  }

  /** @internal */
  private ensureConnectionPoolAddedBang(): void {
    try {
      if (TopLevel.ConnectionPool === undefined) {
        throw new LoadError("cannot load such file -- connection_pool");
      }
    } catch (e) {
      if (!(e instanceof LoadError)) throw e;
      warn(
        "You don't have connection_pool installed in your application. " +
          "Please add it to your Gemfile and run bundle install",
      );
      throw e;
    }
  }

  /** @internal */
  private async withDalliClient<T>(
    resultOnError: T = null as T,
    block: (dc: Client) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.data.with(block);
    } catch (e) {
      if (!(e instanceof DalliError || e instanceof Errno.ECONNREFUSED)) throw e;
      if (rtest(verbose())) {
        warn(`${toS(this)} is unable to find memcached server.`);
        warn(rbInspect(e));
      }
      return resultOnError;
    }
  }

  /** @internal */
  private ttl(expireAfter: number | null | undefined): number {
    return expireAfter == null ? 0 : expireAfter + 1;
  }

  /** @internal */
  private sessionPersistedData(req: PersistedRequest): { id: unknown } | null {
    return req.getHeader(Dalli.RACK_SESSION_PERSISTED);
  }

  /** @internal */
  private updateSessionPersistedData(req: PersistedRequest, data: { id: unknown }): void {
    req.setHeader(Dalli.RACK_SESSION_PERSISTED, data);
  }
}
