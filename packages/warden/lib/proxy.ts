import { Hash, hashAref, hashAset, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { include, rbObjDup, type Included } from "@blazetrails/ruby-compat/include";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbInspect, rbObjId } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { Config } from "./config.js";
import { Errors } from "./errors.js";
import type { Manager } from "./manager.js";
import { Common, type CommonHost } from "./mixins/common.js";
import { Warden } from "./namespaces.js";
import { SessionSerializer } from "./session-serializer.js";
import { Strategies } from "./strategies.js";
import { NotAuthenticated } from "./warden.js";
import type { Base } from "./strategies/base.js";

type Options = Record<string, unknown>;
type Block = () => unknown;

export class UserNotSet extends RuntimeError {}

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
export interface Proxy extends Included<typeof Common>, CommonHost {}

export class Proxy {
  static readonly ENV_WARDEN_ERRORS = "warden.errors";
  static readonly ENV_SESSION_OPTIONS = "rack.session.options";
  declare static Errors: typeof Errors;

  winningStrategy: Base | null = null;
  readonly env: Record<string, unknown>;
  readonly manager: Manager;
  readonly config: Config;
  readonly winningStrategies: Record<string, Base>;
  /** @internal */
  private _users: Record<string, unknown>;
  /** @internal */
  private _locked: boolean;
  /** @internal */
  private _strategies: Hash<string, Record<string, Base | null>>;
  /** @internal */
  private _sessionSerializer?: SessionSerializer;
  /** @internal */
  declare private _customFailure: boolean;

  headers(...args: [Record<string, string>?]): Record<string, string> {
    return this.winningStrategy!.headers(...args);
  }

  status(): number | null {
    return this.winningStrategy!.status;
  }

  customResponse(): unknown {
    return this.winningStrategy!.customResponse;
  }

  defaultStrategies(...args: unknown[]): unknown[] {
    return this.config.defaultStrategies(...args);
  }

  constructor(env: Record<string, unknown>, manager: Manager) {
    [this.env, this._users, this.winningStrategies, this._locked] = [env, {}, {}, false];
    [this.manager, this.config] = [manager, rbObjDup(manager.config)];
    this._strategies = new Hash((h, k) => hashAset(h, k, {}));
  }

  onRequest(): void {
    this.manager._runCallbacks("onRequest", this);
  }

  errors(): Errors {
    const errors = this.env[Proxy.ENV_WARDEN_ERRORS];
    return (
      errors != null && errors !== false
        ? errors
        : (this.env[Proxy.ENV_WARDEN_ERRORS] = new Errors())
    ) as Errors;
  }

  sessionSerializer(): SessionSerializer {
    return (this._sessionSerializer ??= new SessionSerializer(this.env));
  }

  clearStrategiesCacheBang(...args: unknown[]): void {
    const [scope] = this._retrieveScopeAndOpts(args);

    delete this.winningStrategies[scope];
    for (const [k, v] of Object.entries(hashAref(this._strategies, scope) as object)) {
      if (args.length === 0 || args.includes(k)) (v as Base).clearBang();
    }
  }

  lockBang(): boolean {
    return (this._locked = true);
  }

  authenticate(...args: unknown[]): unknown {
    const [user] = this._performAuthentication(...args);
    return user;
  }

  isAuthenticate(...args: unknown[]): boolean {
    const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as Block) : undefined;
    const user = this.authenticate(...args);
    const result = user != null && user !== false;
    if (result && block) block();
    return result;
  }

  authenticateBang(...args: unknown[]): unknown {
    const [user, opts] = this._performAuthentication(...args);
    if (user == null || user === false) kernelThrow("warden", opts);
    return user;
  }

  isAuthenticated(scope: unknown = this.config.defaultScope, block?: Block): boolean {
    const user = this.user(scope);
    const result = user != null && user !== false;
    if (block && result) block();
    return result;
  }

  isUnauthenticated(scope: unknown = this.config.defaultScope, block?: Block): boolean {
    const result = !this.isAuthenticated(scope);
    if (block && result) block();
    return result;
  }

  setUser(user: unknown, opts: Options = {}): unknown {
    if (opts.scope == null || opts.scope === false) opts.scope = this.config.defaultScope;
    const scope = opts.scope as string;

    opts = {
      ...(((this.config.get("scopeDefaults") as Record<string, unknown>)[scope] ?? {}) as Options),
      ...opts,
    };
    if (opts.event == null || opts.event === false) opts.event = "setUser";
    this._users[scope] = user;

    if (opts.store !== false && opts.event !== "fetch") {
      const options = this.env[Proxy.ENV_SESSION_OPTIONS] as Options | null | undefined;
      if (options != null) {
        if (Object.isFrozen(options)) {
          this.env[Proxy.ENV_SESSION_OPTIONS] = Object.freeze({ ...options, renew: true });
        } else {
          options.renew = true;
        }
      }
      this.sessionSerializer().store(user, scope);
    }

    const runCallbacks = Object.hasOwn(opts, "runCallbacks") ? opts.runCallbacks : true;
    if (runCallbacks != null && runCallbacks !== false)
      this.manager._runCallbacks("afterSetUser", user, this, opts);

    return this._users[scope];
  }

  user(argument: unknown = {}): unknown {
    const opts = (
      argument != null && typeof argument === "object" && !Array.isArray(argument)
        ? argument
        : { scope: argument }
    ) as Options;
    if (opts.scope == null || opts.scope === false) opts.scope = this.config.defaultScope;
    const scope = opts.scope as string;

    if (Object.hasOwn(this._users, scope)) {
      return this._users[scope];
    } else {
      const user = this.sessionSerializer().fetch(scope);
      if (user == null || user === false) {
        const runCallbacks = Object.hasOwn(opts, "runCallbacks") ? opts.runCallbacks : true;
        if (runCallbacks != null && runCallbacks !== false) {
          this.manager._runCallbacks("afterFailedFetch", user, this, { scope });
        }
      }

      return (this._users[scope] =
        user != null && user !== false ? this.setUser(user, { ...opts, event: "fetch" }) : null);
    }
  }

  session(scope: unknown = this.config.defaultScope): Record<string, unknown> {
    if (!this.isAuthenticated(scope)) {
      throw new NotAuthenticated(`${rbInspect(scope)} user is not logged in`);
    }
    const rawSession = this.rawSession() as Record<string, unknown>;
    const key = `warden.user.${scope}.session`;
    const value = rawSession[key];
    return (value != null && value !== false ? value : (rawSession[key] = {})) as Record<
      string,
      unknown
    >;
  }

  /** @missingRailsName users — PERMANENT */
  logout(...scopes: string[]): void {
    let resetSession = false;
    if (scopes.length === 0) {
      scopes = Object.keys(this._users);
      resetSession = true;
    }

    for (const scope of scopes) {
      const user = this._users[scope];
      delete this._users[scope];
      this.manager._runCallbacks("beforeLogout", user, this, { scope });

      const rawSession = this.rawSession() as Record<string, unknown> | null | undefined;
      if (rawSession != null) delete rawSession[`warden.user.${scope}.session`];
      this.sessionSerializer().delete(scope, user);
    }

    if (resetSession) this.resetSessionBang();
  }

  result(): string | null {
    return this.winningStrategy && this.winningStrategy.result;
  }

  message(): unknown {
    return this.winningStrategy && this.winningStrategy.message;
  }

  customFailureBang(): boolean {
    return (this._customFailure = true);
  }

  isCustomFailure(): boolean {
    if (Object.hasOwn(this, "_customFailure")) {
      return this._customFailure != null && this._customFailure !== false;
    } else {
      return false;
    }
  }

  isAssetRequest(): boolean {
    return Warden.assetPaths!().some((r) => `${this.env["PATH_INFO"] ?? ""}`.match(r) != null);
  }

  inspect(..._args: unknown[]): string {
    return `Warden::Proxy:${rbObjId(this)} @config=${rbInspect(this.config)}`;
  }

  toString(...args: unknown[]): string {
    return this.inspect(...args);
  }

  /**
   * @internal
   * @missingRailsArgs set_user — PERMANENT
   */
  private _performAuthentication(...args: unknown[]): [unknown, Options] {
    const [scope, opts] = this._retrieveScopeAndOpts(args);
    const user = this.user({ ...opts, scope });
    if (user != null && user !== false) return [user, opts];
    this._runStrategiesFor(scope, args);

    if (this.winningStrategy && this.winningStrategy.isSuccessful()) {
      opts.store = Object.hasOwn(opts, "store") ? opts.store : this.winningStrategy.isStore();
      this.setUser(this.winningStrategy.user, Object.assign(opts, { event: "authentication" }));
    }

    return [this._users[scope], opts];
  }

  /** @internal */
  private _retrieveScopeAndOpts(args: unknown[]): [string, Options] {
    const last = args.at(-1);
    let opts = (
      last != null && typeof last === "object" && !Array.isArray(last) ? args.pop() : {}
    ) as Options;
    const scope = (
      opts.scope != null && opts.scope !== false ? opts.scope : this.config.defaultScope
    ) as string;
    opts = {
      ...(((this.config.get("scopeDefaults") as Record<string, unknown>)[scope] ?? {}) as Options),
      ...opts,
    };
    return [scope, opts];
  }

  /** @internal */
  private _runStrategiesFor(scope: string, args: unknown[]): void {
    this.winningStrategy = this.winningStrategies[scope] ?? null;
    if (this.winningStrategy && this.winningStrategy.isHalted()) return;

    if (this._locked) return;

    let strategies: unknown[] | null = null;
    if (args.length === 0) {
      const defaults = this.config.get("defaultStrategies") as Record<string, unknown[]>;
      strategies = defaults[scope] ?? defaults["_all"] ?? null;
    }

    for (const name of strategies ?? args) {
      const strategy = this._fetchStrategy(name as string, scope);
      if (!(strategy && !strategy.isPerformed() && strategy.isValid())) continue;
      kernelCatch("warden", () => {
        return this._updateWinningStrategy(strategy, scope);
      });

      strategy._runBang();
      this._updateWinningStrategy(strategy, scope);
      if (strategy.isHalted()) break;
    }
  }

  /** @internal */
  private _fetchStrategy(name: string, scope: string): Base | null {
    const cache = hashAref(this._strategies, scope) as Record<string, Base | null>;
    const cached = cache[name];
    if (cached != null) return cached;
    let klass;
    if ((klass = Strategies.get(name)) != null) {
      return (cache[name] = new klass(this.env, scope));
    } else if (this.config.isSilenceMissingStrategies()) {
      return (cache[name] = null);
    } else {
      throw new RuntimeError(`Invalid strategy ${name}`);
    }
  }

  /** @internal */
  private _updateWinningStrategy(strategy: Base, scope: string): Base {
    return (this.winningStrategy = this.winningStrategies[scope] = strategy);
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

include(Proxy, Common);

Proxy.Errors = Errors;

Warden.Proxy = Proxy;
Warden.UserNotSet = UserNotSet;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Proxy, null, "Warden::Proxy"],
  [() => UserNotSet, null, "Warden::UserNotSet"],
]);
