import { hasKey } from "@blazetrails/ruby-compat/hash";
import { rbModName, TopLevel } from "@blazetrails/ruby-compat/object";
import type { RackResponse } from "@blazetrails/rack";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, it, expect } from "vitest";
import {
  assert,
  assertEqual,
  assertIncludes,
  assertMatch,
  assertNot,
  assertNotIncludes,
  assertNothingRaised,
  assertRaise,
} from "@blazetrails/activesupport/testing/assertions";
import { assertNotDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { ActionNotFound } from "../../../lib/abstract-controller/base.js";
import { ModelName } from "@blazetrails/activemodel";
import { domClass, domId } from "@blazetrails/actionview";
import { include, publicInstanceMethods, constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/action-controller/base.js";
import { deprecator } from "../../../lib/action-controller/deprecator.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";
import { deprecator as actionDispatchDeprecator } from "../../../lib/action-dispatch/deprecator.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import "../../support/abstract-unit.js";

function makeRequest(opts: Record<string, string> = {}): Request {
  return new Request({
    REQUEST_METHOD: opts.method ?? "GET",
    PATH_INFO: opts.path ?? "/",
    HTTP_HOST: opts.host ?? "localhost",
    ...opts,
  });
}

async function makeResponse(): Promise<Response> {
  return await Response.new();
}

class Comment {
  static readonly modelName = new ModelName(this);
  readonly modelName = Comment.modelName;
  id: number | null = null;
  toKey(): unknown[] | null {
    return this.id != null ? [this.id] : null;
  }
  save(): void {
    this.id = 1;
  }
}

constSet(TopLevel, "Submodule", { name: "Submodule" });
class ContainedEmptyController extends Base {}
Object.defineProperty(ContainedEmptyController, "name", {
  value: "Submodule::ContainedEmptyController",
});
const Submodule = { ContainedEmptyController };

class EmptyController extends Base {}

class SimpleController extends Base {
  // @ts-expect-error -- Ruby lets an action shadow an inherited method (base_test.rb:16-18)
  async status(): Promise<void> {
    await this.head(":ok");
  }

  async hello(): Promise<void> {
    await this.setResponseBody("hello");
  }
}

class ChildController extends SimpleController {}

class NonEmptyController extends Base {
  async publicAction(): Promise<void> {
    await this.head(":ok");
  }
}

class DefaultUrlOptionsController extends Base {
  declare fromViewUrl: () => string;
  declare descriptionsPath: (...args: unknown[]) => string;
  declare descriptionPath: (...args: unknown[]) => string;

  async fromView(): Promise<void> {
    await this.render({ inline: `<%= context.${this.params.get("route")} %>` });
  }
}
Object.defineProperty(DefaultUrlOptionsController.prototype, "defaultUrlOptions", {
  get() {
    return { host: "www.override.com", action: "new", locale: "en" };
  },
});

class OptionalDefaultUrlOptionsController extends Base {
  async show(): Promise<void> {
    await this.head(":ok");
  }
}
Object.defineProperty(OptionalDefaultUrlOptionsController.prototype, "defaultUrlOptions", {
  get() {
    return { format: "atom", id: "default-id" };
  },
});

class UrlOptionsController extends Base {
  declare fromViewUrl: () => string;

  async fromView(): Promise<void> {
    await this.render({ inline: `<%= context.${this.params.get("route")} %>` });
  }
}
const urlOptions = Base.prototype.urlOptions;
UrlOptionsController.prototype.urlOptions = function () {
  return { ...urlOptions.call(this), host: "www.override.com" };
};

class RecordIdentifierIncludedController extends Base {
  declare domId: typeof domId;
  declare domClass: typeof domClass;
}
include(RecordIdentifierIncludedController, { domId, domClass });

constSet(TopLevel, "UrlOptionsController", UrlOptionsController);
constSet(TopLevel, "DefaultUrlOptionsController", DefaultUrlOptionsController);

class WithoutRouterController extends Base {
  static {
    this.afterAction(":_logRequestDetails");
  }

  async index(): Promise<void> {
    await this.head(":ok");
  }

  /** @internal */
  _logRequestDetails(): unknown {
    return this.request.routeUriPattern;
  }
}

describe("WithoutRouterTest", () => {
  class WithoutRouterTest extends TestCase {
    static {
      this.tests(WithoutRouterController);
    }
  }

  let tc: WithoutRouterTest;

  beforeEach(async ({ task }) => {
    tc = new WithoutRouterTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("request route uri pattern in after action callback", async () => {
    await assertNothingRaised(async () => {
      await tc.get("index");
    });
  });
});

describe("ControllerClassTests", () => {
  it("controller path", () => {
    assertEqual("empty", EmptyController.controllerPath());
    assertEqual(EmptyController.controllerPath(), new EmptyController().controllerPath());
    assertEqual("submodule/contained_empty", Submodule.ContainedEmptyController.controllerPath());
    assertEqual(
      Submodule.ContainedEmptyController.controllerPath(),
      new Submodule.ContainedEmptyController().controllerPath(),
    );
  });

  it("controller name", () => {
    assertEqual("empty", EmptyController.controllerName());
    assertEqual("contained_empty", Submodule.ContainedEmptyController.controllerName());
  });

  it("no deprecation when action view record identifier is included", async () => {
    const record = new Comment();
    record.save();

    let domId: string | null = null;
    await assertNotDeprecated(deprecator(), () => {
      domId = new RecordIdentifierIncludedController().domId(record);
    });

    assertEqual("comment_1", domId);

    let domClass: string | null = null;
    await assertNotDeprecated(deprecator(), () => {
      domClass = new RecordIdentifierIncludedController().domClass(record);
    });
    assertEqual("comment", domClass);
  });
});

describe("ControllerInstanceTests", () => {
  it("performed?", async () => {
    class EmptyController extends Base {}
    const empty = new EmptyController();
    empty.setRequestBang(Request.empty());
    await empty.setResponseBang(await EmptyController.makeResponseBang(empty.request));
    assertNot(empty.performed);
    await empty.setResponseBody(["sweet"]);
    assert(empty.performed);
  });

  it("empty controller action methods", () => {
    const baseMethods = new Set(Base.actionMethods());
    const emptyMethods = new Set(EmptyController.actionMethods());
    const customMethods = [...emptyMethods].filter((m) => !baseMethods.has(m));
    expect(customMethods).toEqual([]);
  });

  it("inspect", () => {
    const c = new EmptyController();
    expect(c.inspect()).toMatch(/^#<EmptyController:0x[0-9a-f]+>$/);
  });

  it("action methods with inherited shadowed internal method", () => {
    assertIncludes(publicInstanceMethods(Base), "status");
    expect(SimpleController.actionMethods()).toEqual(new Set(["status", "hello"]));
    expect(ChildController.actionMethods()).toEqual(new Set(["status", "hello"]));
  });

  it("temporary anonymous controllers", () => {
    const name = "ExamplesController";
    const klass = class extends Base {};
    constSet(Object, name, klass);

    try {
      const controller = new klass();
      assertEqual("examples", controller.controllerPath());
    } finally {
      delete (Object as unknown as Record<string, unknown>)[name];
    }
  });

  it("response has default headers", async () => {
    const originalDefaultHeaders = Response.defaultHeaders;

    try {
      Response.defaultHeaders = {
        "X-Frame-Options": "DENY",
        "X-Content-Type-Options": "nosniff",
        "X-XSS-Protection": "0",
      };

      const responseHeaders = (
        await (rbFSend((SimpleController as unknown as typeof Base).action("hello"), "call", {
          REQUEST_METHOD: "GET",
          "rack.input": () => {},
        }) as Promise<RackResponse>)
      )[1];

      assert(hasKey(responseHeaders, "x-frame-options"));
      assert(hasKey(responseHeaders, "x-content-type-options"));
      assert(hasKey(responseHeaders, "x-xss-protection"));
    } finally {
      Response.defaultHeaders = originalDefaultHeaders;
    }
  });
});

describe("PerformActionTest", () => {
  it("process should be precise", async () => {
    const c = new EmptyController();
    const exception = await assertRaise([ActionNotFound], {}, async () =>
      c.dispatch("non_existent", makeRequest(), await makeResponse()),
    );
    assertEqual(
      "The action 'non_existent' could not be found for EmptyController",
      exception.message,
    );
  });

  it("action missing should work", async () => {
    class ActionMissingController extends Base {
      async actionMissing(action: string) {
        await this.render({ plain: `Response for ${action}` });
      }
    }
    const c = new ActionMissingController();
    await c.dispatch("arbitrary_action", makeRequest(), await makeResponse());
    expect(c.response.body).toBe("Response for arbitrary_action");
  });

  it("exceptions have suggestions for fix", async () => {
    const c = new SimpleController();
    const exception = await assertRaise([ActionNotFound], {}, async () =>
      c.dispatch("ello", makeRequest(), await makeResponse()),
    );
    assertMatch("Did you mean?", exception.detailedMessage());
  });
});

describe("UrlOptionsTest", () => {
  let tc: TestCase;
  const controller = () => tc.controller as UrlOptionsController;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    tc.controller = new UrlOptionsController();
    await tc.beforeSetup();
    tc.request.host = "www.example.com";
  });

  it("url for query params included", () => {
    const rs = new RouteSet();
    rs.draw(function () {
      this.get("home", { to: "pages#home" });
    });

    const options = {
      action: "home",
      controller: "pages",
      onlyPath: true,
      params: { token: "secret" },
    };

    assertEqual("/home?token=secret", rs.urlFor(options));
  });

  it("url options override", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("from_view", { to: "url_options#fromView", as: "from_view" });

        actionDispatchDeprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      await tc.get("fromView", { params: { route: "fromViewUrl()" } });

      assertEqual("http://www.override.com/from_view", tc.response.body);
      assertEqual("http://www.override.com/from_view", controller().fromViewUrl());
      assertEqual(
        "http://www.override.com/default_url_options/index",
        controller().urlFor({ controller: "default_url_options" }),
      );
    });
  });

  it("url helpers does not become actions", () => {
    tc.withRouting((set: RouteSet) => {
      set.draw(function () {
        this.get("account/overview");
      });

      assertNotIncludes(
        (tc.controller.constructor as typeof Base).actionMethods(),
        "accountOverviewPath",
      );
    });
  });
});

describe("DefaultUrlOptionsTest", () => {
  let tc: TestCase;
  const controller = () => tc.controller as DefaultUrlOptionsController;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    tc.controller = new DefaultUrlOptionsController();
    await tc.beforeSetup();
    tc.request.host = "www.example.com";
  });

  it("default url options override", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("from_view", { to: "default_url_options#fromView", as: "from_view" });

        actionDispatchDeprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      await tc.get("fromView", { params: { route: "fromViewUrl()" } });

      assertEqual("http://www.override.com/from_view?locale=en", tc.response.body);
      assertEqual("http://www.override.com/from_view?locale=en", controller().fromViewUrl());
      assertEqual(
        "http://www.override.com/default_url_options/new?locale=en",
        controller().urlFor({ controller: "default_url_options" }),
      );
    });
  });

  it("default url options are used in non positional parameters", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.scope("/:locale", () => {
          this.resources("descriptions");
        });

        actionDispatchDeprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      await tc.get("fromView", { params: { route: "descriptionPath(1)" } });

      assertEqual("/en/descriptions/1", tc.response.body);
      assertEqual("/en/descriptions", controller().descriptionsPath());
      assertEqual("/pl/descriptions", controller().descriptionsPath("pl"));
      assertEqual("/pl/descriptions", controller().descriptionsPath({ locale: "pl" }));
      assertEqual("/pl/descriptions.xml", controller().descriptionsPath("pl", "xml"));
      assertEqual("/en/descriptions.xml", controller().descriptionsPath({ format: "xml" }));
      assertEqual("/en/descriptions/1", controller().descriptionPath(1));
      assertEqual("/pl/descriptions/1", controller().descriptionPath("pl", 1));
      assertEqual("/pl/descriptions/1", controller().descriptionPath(1, { locale: "pl" }));
      assertEqual("/pl/descriptions/1.xml", controller().descriptionPath("pl", 1, "xml"));
      assertEqual("/en/descriptions/1.xml", controller().descriptionPath(1, { format: "xml" }));
    });
  });
});

describe("OptionalDefaultUrlOptionsControllerTest", () => {
  it("default url options override missing positional arguments", async ({ task }) => {
    const tc = new TestCase(task.name) as TestCase & { thingPath: (id?: string) => string };
    tc.controller = new OptionalDefaultUrlOptionsController();
    await tc.beforeSetup();

    tc.withRouting((set: RouteSet) => {
      set.draw(function () {
        this.get("/things/:id(.:format)", { to: "things#show", as: "thing" });
      });
      assertEqual("/things/1.atom", tc.thingPath("1"));
      assertEqual("/things/default-id.atom", tc.thingPath());
    });
  });
});

describe("EmptyUrlOptionsTest", () => {
  let tc: TestCase;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    tc.controller = new NonEmptyController();
    await tc.beforeSetup();
    tc.request.host = "www.example.com";
  });

  it("ensure url for works as expected when called with no options if default url options is not set", async () => {
    await tc.get("publicAction");
    assertEqual(
      "http://www.example.com/non_empty/publicAction",
      (tc.controller as NonEmptyController).urlFor(),
    );
  });

  it("named routes with path without doing a request first", () => {
    tc.controller = new EmptyController();
    (tc.controller as EmptyController).request = tc.request;

    tc.withRouting((set: RouteSet) => {
      set.draw(function () {
        this.resources("things");
      });

      assertEqual(
        "/things",
        (tc.controller as EmptyController & { thingsPath(): string }).thingsPath(),
      );
    });
  });
});

describe("BaseTest", () => {
  it("included modules are tracked", () => {
    expect(
      Base.MODULES.map((m) => String(rbModName(m)).replace(/^ActionController::/, "")),
    ).toEqual([
      "AbstractController::Rendering",
      "AbstractController::Translation",
      "AbstractController::AssetPaths",
      "Helpers",
      "UrlFor",
      "Redirecting",
      "ActionView::Layouts",
      "Rendering",
      "Renderers::All",
      "ConditionalGet",
      "EtagWithTemplateDigest",
      "EtagWithFlash",
      "Caching",
      "MimeResponds",
      "ImplicitRender",
      "StrongParameters",
      "ParameterEncoding",
      "Cookies",
      "Flash",
      "FormBuilder",
      "RequestForgeryProtection",
      "ContentSecurityPolicy",
      "PermissionsPolicy",
      "RateLimiting",
      "AllowBrowser",
      "Streaming",
      "DataStreaming",
      "HttpAuthentication::Basic::ControllerMethods",
      "HttpAuthentication::Digest::ControllerMethods",
      "HttpAuthentication::Token::ControllerMethods",
      "DefaultHeaders",
      "Logging",
      "AbstractController::Callbacks",
      "Rescue",
      "Instrumentation",
      "ParamsWrapper",
    ]);
  });
});
