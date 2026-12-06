import { Builder, MockRequest, Utils } from "@blazetrails/rack";
import { block } from "@blazetrails/ruby-compat/hash";
import { included } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Manager } from "../manager.js";
import { Warden } from "../namespaces.js";
import { Test } from "./helpers.js";
import type { Proxy } from "../proxy.js";

type Env = Record<string, unknown>;
type App = (env: Env) => unknown;

/** @noRailsEquivalent PERMANENT */
export interface MockHost {
  /** @internal */
  _warden?: Proxy;
  /** @internal */
  _env?: Env;
  /** @internal */
  _app?: Builder;
  env(): Promise<Env>;
  app(): Builder;
}

export class Session {
  app: App;

  constructor(app: App, _configs: Record<string, unknown> = {}) {
    this.app = app;
  }

  call(e: Env): unknown {
    e["rack.session"] ??= {};
    return rbProcCall(this.app, e);
  }
}

export const Mock = {
  async warden(this: MockHost): Promise<Proxy> {
    return (this._warden ??= (await this.env())["warden"] as Proxy);
  },

  /** @internal */
  async env(this: MockHost): Promise<Env> {
    if (this._env) return this._env;
    const request = MockRequest.envFor(`/?${Utils.buildQuery({})}`, {
      HTTP_VERSION: "1.1",
      REQUEST_METHOD: "GET",
    });
    await this.app().call(request);

    return (this._env = request);
  },

  /** @internal */
  app(this: Omit<MockHost, "app">): Builder {
    return (this._app ??= (() => {
      const opts = {
        failureApp: (_e: Env) => [401, { "Content-Type": "text/plain" }, ["You Fail!"]],
        defaultStrategies: "password",
        defaultSerializers: "session",
      };
      return new Builder(null, {}, (builder) => {
        builder.use(Mock.Session);
        builder.use(
          Manager,
          opts,
          block(() => {}),
        );
        builder.run((_e: Env) => [200, { "Content-Type": "text/plain" }, ["You Win"]]);
      });
    })());
  },

  Session,
};

Object.defineProperty(Mock, included, {
  value: (_base: unknown) => {
    Warden.testModeBang!();
  },
});
Test.Mock = Mock;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Mock, null, "Warden::Test::Mock"],
  [() => Session, null, "Warden::Test::Mock::Session"],
]);
