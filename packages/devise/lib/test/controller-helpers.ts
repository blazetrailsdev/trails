import { Concern } from "@blazetrails/activesupport";
import { extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { Hash } from "@blazetrails/ruby-compat/hash";
import {
  isPlainHash,
  rbObjIvarGet,
  rbObjIvarSet,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { Manager, Proxy as WardenProxy, type Config as WardenConfig } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";

type Options = Record<string, unknown>;
type RackHeaders = { mergeBang(headers: unknown): unknown };

interface Host {
  request: { env: Record<string, unknown> };
  response: {
    status: number | string;
    headers: RackHeaders;
    setBody(body: unknown): Promise<void>;
  };
  controller: {
    request: { env: Record<string, unknown> };
    response: unknown;
    status: number | string;
    setResponseBody(body: unknown): Promise<void>;
  } & Options;
  warden(): WardenProxy;
  _catchWarden(block: () => unknown): Promise<unknown>;
  _processUnauthenticated(env: Record<string, unknown>, options?: Options): Promise<unknown>;
  isIntercept401(env: Record<string, unknown>): boolean;
}

interface HostClass {
  setup(...callbacks: string[]): void;
}

export const ControllerHelpers = {
  async process(this: Host, ...args: unknown[]): Promise<unknown> {
    await this._catchWarden(() => rbCallSuper(this, ControllerHelpers.process, ...args));

    return this.response;
  },

  setupControllerForWarden(this: Host): void {
    this.request.env["action_controller.instance"] = this.controller;
  },

  warden(this: Host): WardenProxy {
    return (this.request.env["warden"] ??= (() => {
      const manager = new Manager(null, (config: WardenConfig) => {
        config.mergeBang(Devise.wardenConfig!);
      });
      return new WardenProxy(this.request.env, manager);
    })()) as WardenProxy;
  },

  async signIn(this: Host, resource: unknown, { scope = null }: { scope?: string | null } = {}) {
    scope ??= Devise.Mapping!.findScopeBang(resource);

    delete (rbObjIvarGet(this.warden(), "@users") as Options)[scope];
    await this.warden().sessionSerializer().store(resource, scope);
  },

  async signOut(this: Host, resourceOrScope: unknown) {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    rbObjIvarSet(this.controller, `@current_${scope}`, null);
    const users = rbObjIvarGet(this.warden(), "@users") as Options;
    const user = users[scope];
    delete users[scope];
    await this.warden().sessionSerializer().delete(scope, user);
  },

  /** @internal */
  async _catchWarden(this: Host, block: () => unknown): Promise<unknown> {
    let result = await kernelCatch("warden", block);

    const env = this.controller.request.env;

    if (result == null || result === false) result = {};

    if (Array.isArray(result)) {
      if (result[0] === 401 && this.isIntercept401(env)) {
        return await this._processUnauthenticated(env);
      } else {
        return result;
      }
    } else if (isPlainHash(result) || result instanceof Hash) {
      return await this._processUnauthenticated(env, result as Options);
    } else {
      return result;
    }
  },

  /** @internal */
  async _processUnauthenticated(
    this: Host,
    env: Record<string, unknown>,
    options: Options = {},
  ): Promise<unknown> {
    if (options.action == null || options.action === false) options.action = "unauthenticated";
    const proxy = this.request.env["warden"] as WardenProxy;
    const result =
      options.result != null && options.result !== false ? options.result : proxy.result();

    let ret: unknown;
    switch (result) {
      case "redirect": {
        const body =
          proxy.message() ?? `You are being redirected to ${proxy.headers()["Location"]}`;
        ret = [proxy.status(), proxy.headers(), [body]];
        break;
      }
      case "custom":
        ret = proxy.customResponse();
        break;
      default: {
        this.request.env["PATH_INFO"] = `/${options.action}`;
        this.request.env["warden.options"] = options;
        await Manager._runCallbacks("beforeFailure", env, options);

        const [status, headers, response] = (await rbProcCall(
          Devise.wardenConfig!.failureApp,
          env,
        )) as [number, RackHeaders, { body: unknown }];
        (this.controller.response as { headers: RackHeaders }).headers.mergeBang(headers);
        this.controller.status = status;
        await this.controller.setResponseBody(response.body);
        ret = null;
      }
    }

    if (Array.isArray(ret)) {
      const [status, headers, body] = ret as [number, unknown, unknown];
      this.controller.response ??= this.response;
      this.response.status = status;
      this.response.headers.mergeBang(headers);
      await this.response.setBody(body);
    }

    return ret;
  },
};

extend(ControllerHelpers, Concern);
Concern.included.call(ControllerHelpers, null, function (this: HostClass) {
  this.setup(":setupControllerForWarden", ":warden");
});

Devise.Test.ControllerHelpers = ControllerHelpers;
