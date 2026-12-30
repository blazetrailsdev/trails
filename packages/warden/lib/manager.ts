import { Request, Response } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { extend, type Extended } from "@blazetrails/ruby-compat/include";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbModMethodDefined, rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Config } from "./config.js";
import { Hooks } from "./hooks.js";
import { Warden } from "./namespaces.js";
import { Proxy } from "./proxy.js";
import { SessionSerializer } from "./session-serializer.js";

type Options = Record<string, unknown>;
type RackApp = unknown;
type SerializerBlock = { call(this: SessionSerializer, value: unknown): unknown }["call"];

export class Manager {
  declare static _runCallbacks: Extended<typeof Hooks>["_runCallbacks"];
  declare static onRequest: Extended<typeof Hooks>["onRequest"];
  declare static afterSetUser: Extended<typeof Hooks>["afterSetUser"];
  declare static beforeFailure: Extended<typeof Hooks>["beforeFailure"];
  declare static afterAuthentication: Extended<typeof Hooks>["afterAuthentication"];
  declare static afterFetch: Extended<typeof Hooks>["afterFetch"];
  declare static afterFailedFetch: Extended<typeof Hooks>["afterFailedFetch"];
  declare static beforeLogout: Extended<typeof Hooks>["beforeLogout"];
  declare static prependAfterSetUser: Extended<typeof Hooks>["prependAfterSetUser"];
  declare static prependAfterAuthentication: Extended<typeof Hooks>["prependAfterAuthentication"];
  declare static prependAfterFetch: Extended<typeof Hooks>["prependAfterFetch"];
  declare static prependBeforeFailure: Extended<typeof Hooks>["prependBeforeFailure"];
  declare static prependBeforeLogout: Extended<typeof Hooks>["prependBeforeLogout"];
  declare static prependOnRequest: Extended<typeof Hooks>["prependOnRequest"];
  declare static _afterSetUser: Extended<typeof Hooks>["_afterSetUser"];
  declare static _afterFailedFetch: Extended<typeof Hooks>["_afterFailedFetch"];
  declare static _beforeFailure: Extended<typeof Hooks>["_beforeFailure"];
  declare static _beforeLogout: Extended<typeof Hooks>["_beforeLogout"];
  declare static _onRequest: Extended<typeof Hooks>["_onRequest"];

  config: Config;
  /** @internal */
  private _app: RackApp;

  constructor(
    app: RackApp,
    options: Options | ((config: Config) => unknown) = {},
    block?: (config: Config) => unknown,
  ) {
    if (typeof options === "function") [options, block] = [{}, options];
    const defaultStrategies = hashDelete(options, "defaultStrategies");

    [this._app, this.config] = [app, new Config(options)];
    if (defaultStrategies != null && defaultStrategies !== false) {
      this.config.defaultStrategies(...rbFArray(defaultStrategies));
    }
    if (block) block(this.config);
  }

  async call(env: Record<string, unknown>): Promise<unknown> {
    const warden = env["warden"] as Proxy | null | undefined;
    if (warden != null && warden.manager !== this) return rbProcCall(this._app, env);

    env["warden"] = new Proxy(env, this);
    let result = await kernelCatch("warden", async () => {
      await (env["warden"] as Proxy).onRequest();
      return rbProcCall(this._app, env);
    });

    if (result == null || result === false) result = {};
    if (Array.isArray(result)) {
      return this.handleChainResult(result[0], result, env);
    } else if (Object.getPrototypeOf(result) === Object.prototype) {
      return this.processUnauthenticated(env, result as Options);
    } else if (result instanceof Response) {
      return this.handleChainResult(result.status, result, env);
    }
    return null;
  }

  async _runCallbacks(...args: Parameters<typeof Hooks._runCallbacks>): Promise<void> {
    await (this.constructor as typeof Manager)._runCallbacks(...args);
  }

  static serializeIntoSession(
    scope: string | null | SerializerBlock = null,
    block?: SerializerBlock,
  ): string {
    if (typeof scope === "function") [scope, block] = [null, scope];
    const methodName = scope == null ? "serialize" : `${scope}_serialize`;
    return rbModDefineMethod(SessionSerializer, methodName, block!);
  }

  static serializeFromSession(
    scope: string | null | SerializerBlock = null,
    block?: SerializerBlock,
  ): string {
    if (typeof scope === "function") [scope, block] = [null, scope];
    const methodName = scope == null ? "deserialize" : `${scope}_deserialize`;

    if (rbModMethodDefined(SessionSerializer, methodName)) {
      delete (SessionSerializer.prototype as unknown as Options)[methodName];
    }

    return rbModDefineMethod(SessionSerializer, methodName, block!);
  }

  /** @internal */
  private async handleChainResult(
    status: unknown,
    result: unknown,
    env: Record<string, unknown>,
  ): Promise<unknown> {
    if (status === 401 && this.isIntercept401(env)) {
      return this.processUnauthenticated(env);
    } else {
      return result;
    }
  }

  /** @internal */
  private isIntercept401(env: Record<string, unknown>): boolean {
    const intercept401 = this.config.get("intercept401");
    return (
      intercept401 != null && intercept401 !== false && !(env["warden"] as Proxy).isCustomFailure()
    );
  }

  /** @internal */
  private async processUnauthenticated(
    env: Record<string, unknown>,
    options: Options = {},
  ): Promise<unknown> {
    if (options.action == null || options.action === false) {
      const scopeDefaults = this.config.get("scopeDefaults") as Options;
      const opts = (scopeDefaults[this.config.defaultScope as string] ?? {}) as Options;
      options.action =
        opts.action != null && opts.action !== false ? opts.action : "unauthenticated";
    }

    const proxy = env["warden"] as Proxy;
    const result =
      options.result != null && options.result !== false ? options.result : proxy.result();

    switch (result) {
      case "redirect": {
        const message = proxy.message();
        const body =
          message != null && message !== false
            ? message
            : `You are being redirected to ${proxy.headers()["Location"]}`;
        return [proxy.status(), proxy.headers(), [body]];
      }
      case "custom":
        return proxy.customResponse();
      default:
        if (options.message == null || options.message === false) options.message = proxy.message();
        return this.callFailureApp(env, options);
    }
  }

  /**
   * @internal
   * @inventedArm isArray — PERMANENT
   */
  private async callFailureApp(
    env: Record<string, unknown>,
    options: Options = {},
  ): Promise<unknown> {
    const failureApp = this.config.failureApp;
    if (failureApp != null && failureApp !== false) {
      Object.assign(options, { attemptedPath: new Request(env).fullpath });
      env["PATH_INFO"] = `/${options.action}`;
      env["warden.options"] = options;

      await this._runCallbacks("beforeFailure", env, options);
      const response = await rbProcCall(failureApp, env);
      return Array.isArray(response) ? response : (response as Response).toA();
    } else {
      throw new RuntimeError("No Failure App provided");
    }
  }
}

extend(Manager, Hooks);

Warden.Manager = Manager;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Manager, null, "Warden::Manager"]]);
