import { describe, expect, it } from "vitest";
import { type RackEnv } from "@blazetrails/rack";
import { extend } from "@blazetrails/ruby-compat/include";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { IntegrationTest, Session } from "../../../lib/action-dispatch/testing/integration.js";
import { ActionDispatch } from "../../../lib/namespaces.js";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";

describe("Integration::Session delegated readers (allow_nil: true)", () => {
  it("return nil before the first request", ({ task }) => {
    const session = new IntegrationTest(task.name);
    expect(session.status).toBeNull();
    expect(session.statusMessage).toBeNull();
    expect(session.headers).toBeNull();
    expect(session.body).toBeNull();
    expect(session.isRedirect).toBeNull();
    expect(session.path).toBeNull();
  });

  it("delegate to the last response and request", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    session.app = async () => [302, { location: "/there" }, ["moved"]];
    session.hostBang("rubyonrails.com");
    await session.get("/here");
    expect(session.statusMessage).toBe("Found");
    expect(session.headers!.get("location")).toBe("/there");
    expect(session.body).toBe("moved");
    expect(session.isRedirect).toBe(true);
    expect(session.path).toBe("/here");
    expect(session.request.host).toBe("rubyonrails.com");
  });
});

describe("Integration::RequestHelpers#follow_redirect!", () => {
  function redirecting(status: number): IntegrationTest {
    const session = new IntegrationTest(expect.getState().currentTestName!);
    session.app = async (env: RackEnv) =>
      env.PATH_INFO === "/there"
        ? [200, {}, [`${env.REQUEST_METHOD} ${env.HTTP_REFERER}`]]
        : [status, { location: "http://www.example.com/there" }, [""]];
    return session;
  }

  it("sets HTTP_REFERER on the caller's headers unless that key is present", async () => {
    const session = redirecting(302);
    await session.get("/here?a=1");
    const headers: Record<string, string> = { referer: "http://elsewhere.test/" };
    expect(await session.followRedirectBang({ headers })).toBe(200);
    expect(headers["HTTP_REFERER"]).toBe("http://www.example.com/here?a=1");
    expect(session.body).toBe("GET http://www.example.com/here?a=1");

    await session.get("/here");
    await session.followRedirectBang({ headers: { HTTP_REFERER: "http://given.test/" } });
    expect(session.body).toBe("GET http://given.test/");

    await session.get("/here");
    const symbolKeyed: Record<string, string> = { ":HTTP_REFERER": "http://given.test/" };
    await session.followRedirectBang({ headers: symbolKeyed });
    expect(symbolKeyed["HTTP_REFERER"]).toBeUndefined();
  });

  it("re-sends the request's verb on a 307 and a 308, and GET otherwise", async () => {
    for (const [status, verb] of [
      [307, "POST"],
      [308, "POST"],
      [303, "GET"],
    ] as const) {
      const session = redirecting(status);
      await session.post("/here");
      await session.followRedirectBang();
      expect(session.body).toBe(`${verb} http://www.example.com/here`);
    }
  });

  it("raises RuntimeError naming the status when the last response is not a redirect", async ({
    task,
  }) => {
    const session = new IntegrationTest(task.name);
    session.app = async () => [200, {}, ["ok"]];
    await session.get("/here");
    await expect(session.followRedirectBang()).rejects.toThrow(
      new RuntimeError("not a redirect! 200 OK"),
    );
  });
});

describe("IntegrationTest#app", () => {
  it("reads Runner's attr_reader :app through super, else the class's app", ({ task }) => {
    const test = new IntegrationTest(task.name);
    expect(test.app).toBe(IntegrationTest.app);
    const app = async () => [200, {}, []];
    test.app = app;
    expect(test.app).toBe(app);
  });
});

describe("RoutingAssertions#method_missing", () => {
  it("forwards a named route helper to the controller, and nothing else", ({ task }) => {
    const test = new IntegrationTest(task.name) as IntegrationTest & {
      itemsPath?(): string;
      nope?: unknown;
    };
    test.routes.draw(function () {
      this.get("/items", { to: "items#index", as: "items" });
    });
    expect(test.itemsPath).toBeUndefined();
    test.controller = { itemsPath: () => "/items" } as unknown as IntegrationTest["controller"];
    expect(test.itemsPath!()).toBe("/items");
    expect(test.nope).toBeUndefined();
  });
});

describe("Integration::Session includes TestProcess", () => {
  it("session, flash and redirect_to_url read the last request and response", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    session.app = async () => [302, { location: "/there" }, ["moved"]];
    await session.get("/here");
    expect(session.session()).toBe(session.request.session);
    expect(await session.flash()).toBe(await session.request.flash);
    expect(session.redirectToUrl()).toBe(session.response.redirectUrl);
    expect(session.redirectToUrl()).toMatch(/\/there$/);
  });

  it("flash has no guard for a session that made no request", ({ task }) => {
    expect(() => new IntegrationTest(task.name).flash()).toThrow(TypeError);
  });
});

describe("Integration::Runner#integration_session", () => {
  class HelperSession extends IntegrationTest<unknown> {
    private static _routes = new RouteSet();

    static routes(): RouteSet {
      return this._routes;
    }

    static {
      this.routes().draw(function () {
        this.get("/widgets", { to: () => [200, {}, [""]], as: "widgets" });
      });
    }

    override get app() {
      return HelperSession;
    }
  }

  it("is built by the first name the test misses, which the session then answers (integration.rb:442-450)", ({
    task,
  }) => {
    const test = new HelperSession(task.name) as HelperSession & { widgetsPath(): string };
    expect(test._integrationSession).toBeNull();
    expect("widgetsPath" in test).toBe(false);

    expect(test.widgetsPath()).toBe("/widgets");
    expect(test._integrationSession).toBeInstanceOf(Session);
    expect("widgetsPath" in test.integrationSession).toBe(true);
  });

  it("leaves a name the session does not answer to the next method_missing", ({ task }) => {
    const test = new HelperSession(task.name) as HelperSession & { gadgetsPath?: unknown };
    expect(test.gadgetsPath).toBeUndefined();
    expect(test._integrationSession).toBeInstanceOf(Session);
  });

  it("builds no session for a read off the class's prototype", () => {
    expect((HelperSession.prototype as { widgetsPath?: unknown }).widgetsPath).toBeUndefined();
    expect(Object.hasOwn(HelperSession.prototype, "_integrationSession")).toBe(false);
  });

  it("keeps one session class per app across reset! (integration.rb:358-372)", ({ task }) => {
    const test = new HelperSession(task.name);
    test.resetBang();
    const klass = Object.getPrototypeOf(test.integrationSession) as object;

    test.resetBang();
    expect(Object.getPrototypeOf(test.integrationSession)).toBe(klass);
    expect(Object.getPrototypeOf(new HelperSession(task.name).integrationSession)).toBe(klass);
  });
});

describe("IntegrationTest#app", () => {
  it("reads Runner's app reader before the class's app (integration.rb:693-695)", () => {
    const t = new IntegrationTest("app");
    const app = () => [200, {}, [""]];
    t.app = app;
    expect(t.app).toBe(app);

    t.beforeSetup();
    expect(t.app).toBe(IntegrationTest.app);
  });
});

describe("ActionDispatch.test_app", () => {
  it("answers the requests of a subclass with no app override (integration.rb:676-695)", async () => {
    class NoOverrideTest extends IntegrationTest {}
    const testApp = ActionDispatch.testApp;
    ActionDispatch.testApp = async (env: RackEnv) => [200, {}, [`test app ${env.PATH_INFO}`]];
    try {
      const t = new NoOverrideTest("app");
      expect(await t.get("/posts")).toBe(200);
      expect(t.body).toBe("test app /posts");
    } finally {
      ActionDispatch.testApp = testApp;
    }
  });
});

describe("Integration::Session extended with url_helpers", () => {
  it("reads the route set the extended helpers carry, as irb_console.rb's NewSession does", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("foo", { to: "foo#index" });
    });
    const session = new Session({ routes: () => routes });

    extend(session, routes.urlHelpers());
    extend(session, routes.mountedHelpers());

    expect((session as unknown as { fooPath(): string }).fooPath()).toBe("/foo");
  });
});
