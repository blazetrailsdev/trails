import { constSetPath } from "../../support/const-set-path.js";
import { afterAll, beforeEach, describe, it, expect } from "vitest";
import { assertEqual, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { rbFSend, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import {
  CONTENT_TYPE,
  Lint,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { Base } from "../../../lib/action-controller/base.js";
import { FEATURE_POLICY } from "../../../lib/action-dispatch/constants.js";
import {
  Middleware,
  PermissionsPolicy,
} from "../../../lib/action-dispatch/http/permissions-policy.js";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import { IntegrationTest } from "../../../lib/action-dispatch/testing/integration.js";
import "../../support/abstract-unit.js";

describe("PermissionsPolicyTest", () => {
  it("mappings", () => {
    const policy = new PermissionsPolicy();
    policy.midi(":self");
    expect(policy.build()).toBe("midi 'self'");

    policy.midi(":none");
    expect(policy.build()).toBe("midi 'none'");
  });

  it("dynamic directive", () => {
    const context = {};

    const policy = new PermissionsPolicy();
    policy.geolocation(() => ":self");
    expect(policy.build(context)).toBe("geolocation 'self'");
  });

  it("dynamic directive returning multiple sources", () => {
    const context = {};

    const policy = new PermissionsPolicy();
    policy.geolocation(() => [":self", "https://example.com"]);
    expect(policy.build(context)).toBe("geolocation 'self' https://example.com");
  });

  it("multiple sources for a single directive", () => {
    const policy = new PermissionsPolicy();
    policy.geolocation(":self", "https://example.com");
    expect(policy.build()).toBe("geolocation 'self' https://example.com");
  });

  it("single directive for multiple directives", () => {
    const policy = new PermissionsPolicy();
    policy.geolocation(":self");
    policy.usb(":none");
    expect(policy.build()).toBe("geolocation 'self'; usb 'none'");
  });

  it("multiple directives for multiple directives", () => {
    const policy = new PermissionsPolicy();
    policy.geolocation(":self", "https://example.com");
    policy.usb(":none", "https://example.com");
    expect(policy.build()).toBe(
      "geolocation 'self' https://example.com; usb 'none' https://example.com",
    );
  });

  it("invalid directive source", async () => {
    const policy = new PermissionsPolicy();
    const exception = await assertRaises([ArgumentError], {}, () => {
      policy.geolocation([":non_existent"] as unknown as string);
    });

    assertEqual("Invalid HTTP permissions policy source: [:non_existent]", exception.message);
  });
});

describe("PermissionsPolicyMiddlewareTest", () => {
  const POLICY = new PermissionsPolicy((p) => {
    p.gyroscope(":self");
  });

  class PolicyConfigMiddleware {
    constructor(private app: RackApp) {}

    call(env: RackEnv): Promise<RackResponse> {
      env["action_dispatch.permissions_policy"] = POLICY;
      env["action_dispatch.show_exceptions"] = "none";

      return rbFSend(this.app, "call", env) as ReturnType<typeof this.app>;
    }
  }

  function buildApp(app: RackApp): PolicyConfigMiddleware {
    const inner = new Lint(app);
    const middleware = new Middleware((env) => inner.call(env));
    const outer = new Lint((env) => middleware.call(env));
    return new PolicyConfigMiddleware((env) => outer.call(env));
  }

  let t: IntegrationTest;
  beforeEach(({ task }) => {
    t = new IntegrationTest(task.name);
  });

  it("html requests will set a policy", async () => {
    t.app = buildApp(async () => [200, { [CONTENT_TYPE]: "text/html" }, [""]]);

    await t.get("/index");

    assertEqual("gyroscope 'self'", t.response.headers.get(FEATURE_POLICY));
  });

  it("non-html requests will set a policy", async () => {
    t.app = buildApp(async () => [200, { [CONTENT_TYPE]: "application/json" }, [""]]);

    await t.get("/index");

    assertEqual("gyroscope 'self'", t.response.headers.get(FEATURE_POLICY));
  });

  it("existing policies will not be overwritten", async () => {
    t.app = buildApp(async () => [200, { [FEATURE_POLICY]: "gyroscope 'none'" }, [""]]);

    await t.get("/index");

    assertEqual("gyroscope 'none'", t.response.headers.get(FEATURE_POLICY));
  });
});

describe("PermissionsPolicyIntegrationTest", () => {
  class PolicyController extends Base {
    static {
      this.permissionsPolicy({ only: "index" }, (f) => {
        f.gyroscope(":none");
      });

      this.permissionsPolicy({ only: "sampleController" }, (f) => {
        f.gyroscope(null);
        f.usb(":self");
      });

      this.permissionsPolicy({ only: "multipleDirectives" }, (f) => {
        f.gyroscope(null);
        f.usb(":self");
        f.autoplay("https://example.com");
        f.payment("https://secure.example.com");
      });
    }

    async index(): Promise<void> {
      await this.head(":ok");
    }

    async sampleController(): Promise<void> {
      await this.head(":ok");
    }

    async multipleDirectives(): Promise<void> {
      await this.head(":ok");
    }
  }
  constSetPath("PermissionsPolicyIntegrationTest::PolicyController", PolicyController);

  const ROUTES = new RouteSet();
  ROUTES.draw(function () {
    this.scope({ module: "permissions_policy_integration_test" }, () => {
      this.get("/", { to: "policy#index" });
      this.get("/sample_controller", { to: "policy#sampleController" });
      this.get("/multiple_directives", { to: "policy#multipleDirectives" });
    });
  });

  const POLICY = new PermissionsPolicy((p) => {
    p.gyroscope(":self");
  });

  class PolicyConfigMiddleware {
    constructor(private app: RackApp) {}

    call(env: RackEnv): Promise<RackResponse> {
      env["action_dispatch.permissions_policy"] = POLICY;
      env["action_dispatch.show_exceptions"] = "none";

      return rbFSend(this.app, "call", env) as ReturnType<typeof this.app>;
    }
  }

  const APP = IntegrationTest.buildApp(ROUTES, (middleware) => {
    middleware.use(PolicyConfigMiddleware);
    middleware.use(Lint);
    middleware.use(Middleware);
    middleware.use(Lint);
  });

  let t: IntegrationTest;
  beforeEach(({ task }) => {
    t = new IntegrationTest(task.name);
    t.app = APP;
  });

  function assertPolicy(expected: string): void {
    t.assertResponse(":success");
    assertEqual(expected, t.response.headers.get("Feature-Policy"));
  }

  it("generates permissions policy header", async () => {
    await t.get("/");
    assertPolicy("gyroscope 'none'");
  });

  it("generates per controller permissions policy header", async () => {
    await t.get("/sample_controller");
    assertPolicy("usb 'self'");
  });

  it("generates multiple directives permissions policy header", async () => {
    await t.get("/multiple_directives");
    assertPolicy("usb 'self'; autoplay https://example.com; payment https://secure.example.com");
  });
});

describe("PermissionsPolicyWithHelpersIntegrationTest", () => {
  const ApplicationHelper = {
    isPigsCanFly(): boolean {
      return false;
    },
  };

  const PermissionsPolicyWithHelpersIntegrationTest = constSet(
    TopLevel,
    "PermissionsPolicyWithHelpersIntegrationTest",
    {},
  );
  constSet(PermissionsPolicyWithHelpersIntegrationTest, "ApplicationHelper", ApplicationHelper);
  afterAll(() => {
    if (constDefined(Object, "PermissionsPolicyWithHelpersIntegrationTest", false)) {
      rbModRemoveConst(Object, "PermissionsPolicyWithHelpersIntegrationTest");
    }
  });

  class ApplicationController extends Base {
    static override name = "PermissionsPolicyWithHelpersIntegrationTest::ApplicationController";

    static {
      this.helperMethod("isSkyIsBlue");
    }
    isSkyIsBlue(): boolean {
      return true;
    }
  }

  class PolicyController extends ApplicationController {
    static {
      this.permissionsPolicy({}, function (this: PolicyController, f) {
        const helpers = this.helpers() as unknown as Helpers;
        if (!helpers.isPigsCanFly()) f.gyroscope(":none");
        if (helpers.isSkyIsBlue()) f.usb(":self");
      });
    }

    async index(): Promise<void> {
      await this.head(":ok");
    }
  }
  type Helpers = { isPigsCanFly(): boolean; isSkyIsBlue(): boolean };

  const ROUTES = new RouteSet();
  ROUTES.draw(function () {
    this.scope({ module: "permissions_policy_with_helpers_integration_test" }, () => {
      this.get("/", { to: "policy#index" });
    });
  });

  const POLICY = new PermissionsPolicy((p) => {
    p.gyroscope(":self");
  });

  class PolicyConfigMiddleware {
    constructor(private app: RackApp) {}

    call(env: RackEnv): Promise<RackResponse> {
      env["action_dispatch.permissions_policy"] = POLICY;
      env["action_dispatch.show_exceptions"] = "none";

      return rbFSend(this.app, "call", env) as ReturnType<typeof this.app>;
    }
  }

  const APP = IntegrationTest.buildApp(ROUTES, (middleware) => {
    middleware.use(PolicyConfigMiddleware);
    middleware.use(Lint);
    middleware.use(Middleware);
    middleware.use(Lint);
  });

  constSetPath("PermissionsPolicyWithHelpersIntegrationTest::PolicyController", PolicyController);

  let t: IntegrationTest;
  beforeEach(({ task }) => {
    t = new IntegrationTest(task.name);
    t.app = APP;
  });

  function assertPolicy(expected: string): void {
    t.assertResponse(":success");
    assertEqual(expected, t.response.headers.get(FEATURE_POLICY));
  }

  it("generates permissions policy header", async () => {
    await t.get("/");
    assertPolicy("gyroscope 'none'; usb 'self'");
  });
});
