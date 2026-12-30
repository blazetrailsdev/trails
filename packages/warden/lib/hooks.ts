import { rbFArray } from "@blazetrails/ruby-compat/array";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Warden } from "./namespaces.js";
import type { Proxy } from "./proxy.js";

type HookOptions = Options & { scope: string };
type Callback<A extends unknown[] = unknown[]> = { call(...args: A): unknown }["call"];
type UserCallback = Callback<[user: unknown, auth: Proxy, opts: HookOptions]>;
type FailureCallback = Callback<[env: Record<string, unknown>, opts: Options]>;
type RequestCallback = Callback<[auth: Proxy]>;
type Options = Record<string, unknown>;
type Filter = [Callback, Options];
type Kind = "afterSetUser" | "beforeFailure" | "afterFailedFetch" | "beforeLogout" | "onRequest";
type Registrar<C extends Callback> = (
  options?: Options | C,
  method?: "push" | "unshift" | C,
  block?: C,
) => Filter[];

export interface HooksHost {
  /** @internal */
  __afterSetUser?: Filter[];
  /** @internal */
  __beforeFailure?: Filter[];
  /** @internal */
  __afterFailedFetch?: Filter[];
  /** @internal */
  __beforeLogout?: Filter[];
  /** @internal */
  __onRequest?: Filter[];
  afterSetUser: Registrar<UserCallback>;
  afterAuthentication: Registrar<UserCallback>;
  afterFetch: Registrar<UserCallback>;
  beforeFailure: Registrar<FailureCallback>;
  afterFailedFetch: Registrar<UserCallback>;
  beforeLogout: Registrar<UserCallback>;
  onRequest: Registrar<RequestCallback>;
  _afterSetUser(): Filter[];
  _beforeFailure(): Filter[];
  _afterFailedFetch(): Filter[];
  _beforeLogout(): Filter[];
  _onRequest(): Filter[];
}

export const Hooks = {
  async _runCallbacks(this: HooksHost, kind: Kind, ...args: unknown[]): Promise<void> {
    const options = args.at(-1) as Options;

    let callbacks: Filter[];
    switch (kind) {
      case "afterSetUser":
        callbacks = this._afterSetUser();
        break;
      case "beforeFailure":
        callbacks = this._beforeFailure();
        break;
      case "afterFailedFetch":
        callbacks = this._afterFailedFetch();
        break;
      case "beforeLogout":
        callbacks = this._beforeLogout();
        break;
      case "onRequest":
        callbacks = this._onRequest();
        break;
    }
    for (const [callback, conditions] of callbacks) {
      const invalid = Object.entries(conditions).find(([key, value]) =>
        Array.isArray(value) ? !value.includes(options[key]) : value !== options[key],
      );

      if (!invalid) await (callback as (...a: unknown[]) => unknown)(...args);
    }
  },

  afterSetUser(
    this: HooksHost,
    options?: Options | UserCallback,
    method?: "push" | "unshift" | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    if (!block) throw new (constGet(Hooks, "BlockNotGiven") as new () => Error)();

    if ("only" in options) {
      options.event = hashDelete(options, "only");
    } else if ("except" in options) {
      const except = rbFArray(hashDelete(options, "except"));
      options.event = ["setUser", "authentication", "fetch"].filter((e) => !except.includes(e));
    }

    const list = this._afterSetUser();
    if (method === "unshift") list.unshift([block, options]);
    else list.push([block, options]);
    return list;
  },

  _afterSetUser(this: HooksHost): Filter[] {
    return Object.hasOwn(this, "__afterSetUser")
      ? this.__afterSetUser!
      : (this.__afterSetUser = []);
  },

  afterAuthentication(
    this: HooksHost,
    options?: Options | UserCallback,
    method?: "push" | "unshift" | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    return this.afterSetUser({ ...options, event: "authentication" }, method, block);
  },

  afterFetch(
    this: HooksHost,
    options?: Options | UserCallback,
    method?: "push" | "unshift" | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    return this.afterSetUser({ ...options, event: "fetch" }, method, block);
  },

  beforeFailure(
    this: HooksHost,
    options?: Options | FailureCallback,
    method?: "push" | "unshift" | FailureCallback,
    block?: FailureCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    if (!block) throw new (constGet(Hooks, "BlockNotGiven") as new () => Error)();
    const list = this._beforeFailure();
    if (method === "unshift") list.unshift([block, options]);
    else list.push([block, options]);
    return list;
  },

  _beforeFailure(this: HooksHost): Filter[] {
    return Object.hasOwn(this, "__beforeFailure")
      ? this.__beforeFailure!
      : (this.__beforeFailure = []);
  },

  afterFailedFetch(
    this: HooksHost,
    options?: Options | UserCallback,
    method?: "push" | "unshift" | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    if (!block) throw new (constGet(Hooks, "BlockNotGiven") as new () => Error)();
    const list = this._afterFailedFetch();
    if (method === "unshift") list.unshift([block, options]);
    else list.push([block, options]);
    return list;
  },

  _afterFailedFetch(this: HooksHost): Filter[] {
    return Object.hasOwn(this, "__afterFailedFetch")
      ? this.__afterFailedFetch!
      : (this.__afterFailedFetch = []);
  },

  beforeLogout(
    this: HooksHost,
    options?: Options | UserCallback,
    method?: "push" | "unshift" | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    if (!block) throw new (constGet(Hooks, "BlockNotGiven") as new () => Error)();
    const list = this._beforeLogout();
    if (method === "unshift") list.unshift([block, options]);
    else list.push([block, options]);
    return list;
  },

  _beforeLogout(this: HooksHost): Filter[] {
    return Object.hasOwn(this, "__beforeLogout")
      ? this.__beforeLogout!
      : (this.__beforeLogout = []);
  },

  onRequest(
    this: HooksHost,
    options?: Options | RequestCallback,
    method?: "push" | "unshift" | RequestCallback,
    block?: RequestCallback,
  ): Filter[] {
    if (typeof options === "function") [options, method, block] = [{}, "push", options];
    else if (typeof method === "function") [method, block] = ["push", method];
    options ??= {};
    method ??= "push";
    if (!block) throw new (constGet(Hooks, "BlockNotGiven") as new () => Error)();
    const list = this._onRequest();
    if (method === "unshift") list.unshift([block, options]);
    else list.push([block, options]);
    return list;
  },

  _onRequest(this: HooksHost): Filter[] {
    return Object.hasOwn(this, "__onRequest") ? this.__onRequest! : (this.__onRequest = []);
  },

  prependAfterSetUser(
    this: HooksHost,
    options?: Options | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, block] = [{}, options];
    return this.afterSetUser(options ?? {}, "unshift", block);
  },

  prependAfterAuthentication(
    this: HooksHost,
    options?: Options | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, block] = [{}, options];
    return this.afterAuthentication(options ?? {}, "unshift", block);
  },

  prependAfterFetch(
    this: HooksHost,
    options?: Options | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, block] = [{}, options];
    return this.afterFetch(options ?? {}, "unshift", block);
  },

  prependOnRequest(
    this: HooksHost,
    options?: Options | RequestCallback,
    block?: RequestCallback,
  ): Filter[] {
    if (typeof options === "function") [options, block] = [{}, options];
    return this.onRequest(options ?? {}, "unshift", block);
  },

  prependBeforeFailure(
    this: HooksHost,
    options?: Options | FailureCallback,
    block?: FailureCallback,
  ): Filter[] {
    if (typeof options === "function") [options, block] = [{}, options];
    return this.beforeFailure(options ?? {}, "unshift", block);
  },

  prependBeforeLogout(
    this: HooksHost,
    options?: Options | UserCallback,
    block?: UserCallback,
  ): Filter[] {
    if (typeof options === "function") [options, block] = [{}, options];
    return this.beforeLogout(options ?? {}, "unshift", block);
  },
};

Warden.Hooks = Hooks;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Hooks, null, "Warden::Hooks"]]);
