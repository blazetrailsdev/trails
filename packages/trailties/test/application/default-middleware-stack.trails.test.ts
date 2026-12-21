import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { RackResponse } from "@blazetrails/rack";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { describe, it, expect } from "vitest";
import {
  ActionDispatch,
  Callbacks,
  ContentSecurityPolicyMiddleware,
  Cookies,
  Executor,
  Flash,
  PermissionsPolicyMiddleware,
  RemoteIp,
  RequestId,
  ShowExceptions,
} from "@blazetrails/actionpack";
import {
  ConditionalGet,
  ETag,
  Head,
  Lock,
  MethodOverride,
  MockRequest,
  Runtime,
  Sendfile,
  TempfileReaper,
} from "@blazetrails/rack";
import type { RackEnv } from "@blazetrails/rack";
import { Trailtie as ActionDispatchTrailtie } from "../../lib/trailties/action-dispatch.js";
import { Application } from "../../lib/application.js";
import { Root } from "../../lib/paths.js";
import { Logger } from "../../lib/rack/logger.js";
import { SilenceRequest } from "../../lib/rack/silence-request.js";
import { Configuration } from "../../lib/application/configuration.js";
import { DefaultMiddlewareStack } from "../../lib/application/default-middleware-stack.js";
import { Trails } from "../../lib/trails.js";
import { Logger as ActiveSupportLogger } from "@blazetrails/activesupport";

await rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_exceptions");
const { DebugExceptions } = ActionDispatch;

function defaultStack(mutate: (c: Configuration) => void = () => {}) {
  const paths = new Root(new Pathname("/app"));
  paths.add("public");
  const config = new Configuration(new Pathname("/app"));
  config.publicFileServer.enabled = false;
  config.enableReloading = false;
  config.considerAllRequestsLocal = false;
  mutate(config);
  const app = new (class extends Application {})();
  return new DefaultMiddlewareStack(
    { config, executor: app.executor, reloader: app.reloader },
    config,
    paths,
  ).buildStack();
}

function buildStack(mutate?: (c: Configuration) => void): unknown[] {
  return [...defaultStack(mutate)].map((entry) => entry.klass);
}

describe("DefaultMiddlewareStack (trails)", () => {
  it("raises load_rack_cache's LoadError when rack-cache was never loaded", () => {
    const build = () =>
      defaultStack((c) => {
        c.actionDispatch.rackCache = true;
      });
    try {
      expect(build).toThrow(LoadError);
      expect(build).toThrow(
        "cannot load such file -- rack/cache Be sure to add rack-cache to your Gemfile",
      );
    } finally {
      ActionDispatchTrailtie.config.actionDispatch.rackCache = false;
    }
  });

  it("uses the content security policy and permissions policy middleware in Rails' order", () => {
    const klasses = buildStack((c) => c.permissionsPolicy(() => {}));
    const csp = klasses.indexOf(ContentSecurityPolicyMiddleware);
    const permissions = klasses.indexOf(PermissionsPolicyMiddleware);

    expect(csp).toBeGreaterThanOrEqual(0);
    expect(permissions).toBe(csp + 1);
  });

  it("uses the Rack layer and Flash in default_middleware_stack.rb's order", () => {
    expect(buildStack((c) => c.sessionStore(":disabled"))).toEqual([
      Sendfile,
      Executor,
      Runtime,
      MethodOverride,
      RequestId,
      RemoteIp,
      Logger,
      ShowExceptions,
      DebugExceptions,
      Callbacks,
      Cookies,
      Flash,
      ContentSecurityPolicyMiddleware,
      Head,
      ConditionalGet,
      ETag,
      TempfileReaper,
    ]);
  });

  it("omits MethodOverride, Flash and TempfileReaper when api_only", () => {
    const klasses = buildStack((c) => (c.apiOnly = true));
    expect(klasses).not.toContain(MethodOverride);
    expect(klasses).not.toContain(Flash);
    expect(klasses).not.toContain(TempfileReaper);
    expect(klasses).toEqual(expect.arrayContaining([Head, ConditionalGet, ETag]));
  });

  it("uses Rack::Lock only when allow_concurrency is false", () => {
    expect(buildStack()).not.toContain(Lock);
    const klasses = buildStack((c) => (c.allowConcurrency = false));
    expect(klasses.indexOf(Lock)).toBe(klasses.indexOf(Executor) - 1);
  });

  it("uses SilenceRequest before the Logger when silence_healthcheck_path is set", () => {
    expect(buildStack()).not.toContain(SilenceRequest);
    const stack = defaultStack((c) => (c.silenceHealthcheckPath = "/up"));
    const klasses = [...stack].map((entry) => entry.klass);
    expect(klasses.indexOf(SilenceRequest)).toBe(klasses.indexOf(Logger) - 1);
    expect([...stack].find((entry) => entry.klass === SilenceRequest)?.args).toEqual([
      { path: "/up" },
    ]);
  });

  it("honours _method=patch on a POST", async () => {
    const stack = defaultStack((c) => c.sessionStore(":disabled"));
    let seen: unknown;
    const endpoint = async (env: RackEnv) => {
      seen = env["REQUEST_METHOD"];
      return [200, { "content-type": "text/plain" }, ["ok"]] as [
        number,
        Record<string, string>,
        string[],
      ];
    };
    const env = MockRequest.envFor("/posts/1", {
      ":method": "POST",
      ":params": { _method: "patch" },
    });
    const logger = Trails.logger;
    Trails.logger = new ActiveSupportLogger(null);
    try {
      await (rbFSend(stack.build(endpoint), "call", env) as Promise<RackResponse>);
    } finally {
      Trails.logger = logger;
    }
    expect(seen).toBe("PATCH");
  });
});
