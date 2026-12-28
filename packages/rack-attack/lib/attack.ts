import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { registerRailtie } from "@blazetrails/ruby-compat/load";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbProcCall, TopLevel, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { strip } from "@blazetrails/ruby-compat/string/method-table";

import { Allow2Ban } from "./attack/allow2ban.js";
import { BaseProxy } from "./attack/base-proxy.js";
import { Blocklist } from "./attack/blocklist.js";
import { Cache } from "./attack/cache.js";
import { Check, type CheckBlock } from "./attack/check.js";
import { Configuration, type EnvResponder, type Responder } from "./attack/configuration.js";
import { Fail2Ban } from "./attack/fail2ban.js";
import { FallbackPathNormalizer, PathNormalizer } from "./attack/path-normalizer.js";
import { Request } from "./attack/request.js";
import { Safelist } from "./attack/safelist.js";
import { DalliProxy } from "./attack/store-proxy/dalli-proxy.js";
import { MemCacheStoreProxy } from "./attack/store-proxy/mem-cache-store-proxy.js";
import { RedisProxy } from "./attack/store-proxy/redis-proxy.js";
import { RedisStoreProxy } from "./attack/store-proxy/redis-store-proxy.js";
import { RedisCacheStoreProxy } from "./attack/store-proxy/redis-cache-store-proxy.js";
import { Throttle, type ThrottleOptions } from "./attack/throttle.js";
import { Track } from "./attack/track.js";
import { VERSION } from "./attack/version.js";

type Notifier = { instrument(name: string, payload: Record<string, unknown>): unknown };

export class Error extends StandardError {}

export class MisconfiguredStoreError extends Error {}

export class MissingStoreError extends Error {}

export class IncompatibleStoreError extends Error {}

export class Attack {
  static readonly Error = Error;
  static readonly MisconfiguredStoreError = MisconfiguredStoreError;
  static readonly MissingStoreError = MissingStoreError;
  static readonly IncompatibleStoreError = IncompatibleStoreError;

  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION = VERSION;
  static readonly Request = Request;
  static readonly Check = Check;
  static readonly Throttle = Throttle;
  static readonly Safelist = Safelist;
  static readonly Blocklist = Blocklist;
  static readonly Track = Track;
  static readonly Fail2Ban = Fail2Ban;
  static readonly Allow2Ban = Allow2Ban;
  static readonly Cache = Cache;
  static readonly Configuration = Configuration;
  static readonly BaseProxy = BaseProxy;
  static readonly FallbackPathNormalizer = FallbackPathNormalizer;
  /** @noRailsEquivalent PERMANENT */
  static readonly PathNormalizer = PathNormalizer;
  /** @noRailsEquivalent PERMANENT */
  static readonly StoreProxy = {
    DalliProxy,
    MemCacheStoreProxy,
    RedisProxy,
    RedisStoreProxy,
    RedisCacheStoreProxy,
  };

  /** @noRailsEquivalent PERMANENT */
  static readonly loadPath: Record<string, () => Promise<unknown>> = {
    dalli: async () => {
      DalliProxy._Dalli = await import("@blazetrails/dalli");
    },
    redis: async () => {
      RedisProxy._Redis = await import("@blazetrails/redis");
    },
    connection_pool: async () => {
      await import("@blazetrails/connection-pool");
    },
  };

  static enabled: boolean = true;
  static notifier: Notifier | null =
    (TopLevel as { ActiveSupport?: { Notifications?: Notifier } }).ActiveSupport?.Notifications ??
    null;
  static throttleDiscriminatorNormalizer: ((discriminator: unknown) => unknown) | null;
  static readonly configuration: Configuration = new Configuration();

  static {
    this.throttleDiscriminatorNormalizer = (discriminator) =>
      strip(rbObjAsString(discriminator)).toLowerCase();
  }

  /** @internal */
  private static _cache?: Promise<Cache> | null;

  static instrument(request: Request): void {
    if (this.notifier != null) {
      const eventType = request.env["rack.attack.match_type"] as string;
      this.notifier.instrument(`${eventType}.rack_attack`, { request });

      this.notifier.instrument("rack.attack", { request });
    }
  }

  static cache(): Promise<Cache> {
    if (this._cache == null) {
      const cache: Promise<Cache> = Cache.new().catch((error: unknown) => {
        if (this._cache === cache) this._cache = null;
        throw error;
      });
      this._cache = cache;
    }
    return this._cache;
  }

  static clearBang(): void {
    warn(
      "[DEPRECATION] Rack::Attack.clear! is deprecated. Please use Rack::Attack.clear_configuration instead",
    );
    this.configuration.clearConfiguration();
  }

  static async resetBang(): Promise<unknown> {
    return await (await this.cache()).resetBang();
  }

  static safelist(name: string | CheckBlock | null = null, block?: CheckBlock): unknown {
    return this.configuration.safelist(name, block);
  }

  static blocklist(name: string | CheckBlock | null = null, block?: CheckBlock): unknown {
    return this.configuration.blocklist(name, block);
  }

  static blocklistIp(ipAddress: string): Blocklist[] {
    return this.configuration.blocklistIp(ipAddress);
  }

  static safelistIp(ipAddress: string): Safelist[] {
    return this.configuration.safelistIp(ipAddress);
  }

  static throttle(name: string, options: ThrottleOptions, block?: CheckBlock): Throttle {
    return this.configuration.throttle(name, options, block);
  }

  static track(
    name: string,
    options: Partial<ThrottleOptions> | CheckBlock = {},
    block?: CheckBlock,
  ): Track {
    return this.configuration.track(name, options, block);
  }

  static get throttledResponder(): Responder {
    return this.configuration.throttledResponder;
  }

  static set throttledResponder(responder: Responder) {
    this.configuration.throttledResponder = responder;
  }

  static get blocklistedResponder(): Responder {
    return this.configuration.blocklistedResponder;
  }

  static set blocklistedResponder(responder: Responder) {
    this.configuration.blocklistedResponder = responder;
  }

  static get blocklistedResponse(): EnvResponder | null {
    return this.configuration.blocklistedResponse;
  }

  static set blocklistedResponse(responder: EnvResponder | null) {
    this.configuration.blocklistedResponse = responder;
  }

  static get throttledResponse(): EnvResponder | null {
    return this.configuration.throttledResponse;
  }

  static set throttledResponse(responder: EnvResponder | null) {
    this.configuration.throttledResponse = responder;
  }

  static get throttledResponseRetryAfterHeader(): boolean {
    return this.configuration.throttledResponseRetryAfterHeader;
  }

  static set throttledResponseRetryAfterHeader(value: boolean) {
    this.configuration.throttledResponseRetryAfterHeader = value;
  }

  static clearConfiguration(): void {
    this.configuration.clearConfiguration();
  }

  static get safelists(): Record<string, Safelist> {
    return this.configuration.safelists;
  }

  static get blocklists(): Record<string, Blocklist> {
    return this.configuration.blocklists;
  }

  static get throttles(): Record<string, Throttle> {
    return this.configuration.throttles;
  }

  static get tracks(): Record<string, Track> {
    return this.configuration.tracks;
  }

  readonly configuration: Configuration;

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
    this.configuration = (this.constructor as typeof Attack).configuration;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const called = env["rack.attack.called"];
    if (!(this.constructor as typeof Attack).enabled || (called != null && called !== false)) {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }

    env["rack.attack.called"] = true;
    env["PATH_INFO"] = PathNormalizer.normalizePath(env["PATH_INFO"] as string);
    const request = new Rack.Attack!.Request(env);

    if (await this.configuration.isSafelisted(request)) {
      return (await rbProcCall(this._app, env)) as RackResponse;
    } else if (await this.configuration.isBlocklisted(request)) {
      if (this.configuration.blocklistedResponse != null) {
        return (await rbProcCall(this.configuration.blocklistedResponse, env)) as RackResponse;
      } else {
        return (await rbProcCall(this.configuration.blocklistedResponder, request)) as RackResponse;
      }
    } else if (await this.configuration.isThrottled(request)) {
      if (this.configuration.throttledResponse != null) {
        return (await rbProcCall(this.configuration.throttledResponse, env)) as RackResponse;
      } else {
        return (await rbProcCall(this.configuration.throttledResponder, request)) as RackResponse;
      }
    } else {
      await this.configuration.isTracked(request);
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }
}

Rack.Attack = Attack;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Attack?: typeof Attack;
  }
}

registerRailtie(() => import("./attack/trailtie.js"));
