import { Builder, MockRequest, Response, Utils } from "@blazetrails/rack";
import { block as blockArg } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Manager } from "../../lib/manager.js";

type Env = Record<string, unknown>;
type App = (env: Env) => unknown;

export const FAILURE_APP: App = (_e) => [401, { "Content-Type": "text/plain" }, ["You Fail!"]];

export function envWithParams(
  path = "/",
  params: Record<string, unknown> = {},
  env: Record<string, unknown> = {},
): Record<string, unknown> {
  const method = params.method ?? "GET";
  delete params.method;
  env = { HTTP_VERSION: "1.1", REQUEST_METHOD: `${method}`, ...env };
  return MockRequest.envFor(`${path}?${Utils.buildQuery(params as Record<string, string>)}`, env);
}

export function setupRack(app: App | null = null, opts: Record<string, unknown> = {}, block?: App) {
  if (block && (app == null || (app as unknown) === false)) app = block;

  if (opts.failureApp == null || opts.failureApp === false) opts.failureApp = failureApp();
  if (opts.defaultStrategies == null || opts.defaultStrategies === false) {
    opts.defaultStrategies = ["password"];
  }
  if (opts.defaultSerializers == null || opts.defaultSerializers === false) {
    opts.defaultSerializers = ["session"];
  }
  const blk =
    opts.configurator != null && opts.configurator !== false ? opts.configurator : () => {};

  return new Builder(null, {}, (builder) => {
    if (!opts.nilSession) builder.use(opts.session ?? Session);
    builder.use(Manager, opts, blockArg(blk as () => unknown));
    builder.run(app as never);
  });
}

export function validResponse() {
  return new Response("OK").finish();
}

export function failureApp(): App {
  return FAILURE_APP;
}

export function successApp(): App {
  return (_e) => [200, { "Content-Type": "text/plain" }, ["You Win"]];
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
