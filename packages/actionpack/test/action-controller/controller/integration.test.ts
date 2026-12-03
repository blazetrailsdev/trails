import { Pathname } from "@blazetrails/ruby-compat";
import { constSetPath } from "../../support/const-set-path.js";
import { camelize } from "@blazetrails/activesupport";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Lint, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import { include, type Included, sole, TopLevel, underscore } from "@blazetrails/activesupport";
import {
  assert,
  assertIncludes,
  assertInstanceOf,
  assertKindOf,
  assertNot,
  assertNotIncludes,
} from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbObjSingletonClass, rbInspect } from "@blazetrails/ruby-compat/object";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { HTML5, XML, type Html5Document } from "@blazetrails/nokogiri";
import { Engine } from "@blazetrails/trailties/engine";
import { Trailtie } from "@blazetrails/trailties/trailtie";
import {
  IntegrationTest,
  type RoutesApp,
  Session,
} from "../../../lib/action-dispatch/testing/integration.js";
import { Base } from "../../../lib/action-controller/base.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { deprecator } from "../../../lib/action-dispatch/deprecator.js";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import { X_CASCADE } from "../../../lib/action-dispatch/constants.js";
import { Metal } from "../../../lib/action-controller/metal.js";
import { MimeType } from "../../../lib/action-dispatch/http/mime-type.js";
import {
  InvalidResponse,
  Launchy,
} from "../../../lib/action-dispatch/testing/test-helpers/page-dump-helper.js";
import type { MountableApp } from "../../../lib/action-dispatch/routing/mapper.js";
import { CookieAssertions, SharedTestRoutes } from "../../support/abstract-unit.js";

TopLevel.Trails = { Engine, Trailtie } as unknown as typeof TopLevel.Trails;

afterEach(() => vi.restoreAllMocks());

describe("SessionTest", () => {
  const StubApp = (_env: RackEnv): RackResponse => [
    200,
    { "Content-Type": "text/html", "Content-Length": "13" },
    ["Hello, World!"],
  ];

  let session: Session;

  beforeEach(() => {
    session = new Session(StubApp);
  });

  it("https bang works and sets truth by default", () => {
    assertNot(session.isHttps());
    session.httpsBang();
    assert(session.isHttps());
    session.httpsBang(false);
    assertNot(session.isHttps());
  });

  it("host!", () => {
    expect(session.host).not.toBe("glu.ttono.us");
    session.hostBang("rubyonrails.com");
    expect(session.host).toBe("rubyonrails.com");
  });

  it("follow redirect raises when no redirect", async () => {
    vi.spyOn(session, "isRedirect", "get").mockReturnValue(false);
    await expect(session.followRedirectBang()).rejects.toThrow(Error);
  });

  it("get", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.get(path, { params, headers });
    expect(spy).toHaveBeenCalledWith("GET", path, { params, headers });
  });

  it("get with env and headers", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    const env = { HTTP_X_REQUESTED_WITH: "XMLHttpRequest" };
    await session.get(path, { params, headers, env });
    expect(spy).toHaveBeenCalledWith("GET", path, { params, headers, env });
  });

  it("post", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.post(path, { params, headers });
    expect(spy).toHaveBeenCalledWith("POST", path, { params, headers });
  });

  it("patch", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.patch(path, { params, headers });
    expect(spy).toHaveBeenCalledWith("PATCH", path, { params, headers });
  });

  it("put", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.put(path, { params, headers });
    expect(spy).toHaveBeenCalledWith("PUT", path, { params, headers });
  });

  it("delete", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.delete(path, { params, headers });
    expect(spy).toHaveBeenCalledWith("DELETE", path, { params, headers });
  });

  it("head", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.head(path, { params, headers });
    expect(spy).toHaveBeenCalledWith("HEAD", path, { params, headers });
  });

  it("xml http request get", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.get(path, { params, headers, xhr: true });
    expect(spy).toHaveBeenCalledWith("GET", path, { params, headers, xhr: true });
  });

  it("xml http request post", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.post(path, { params, headers, xhr: true });
    expect(spy).toHaveBeenCalledWith("POST", path, { params, headers, xhr: true });
  });

  it("xml http request patch", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.patch(path, { params, headers, xhr: true });
    expect(spy).toHaveBeenCalledWith("PATCH", path, { params, headers, xhr: true });
  });

  it("xml http request put", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.put(path, { params, headers, xhr: true });
    expect(spy).toHaveBeenCalledWith("PUT", path, { params, headers, xhr: true });
  });

  it("xml http request delete", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.delete(path, { params, headers, xhr: true });
    expect(spy).toHaveBeenCalledWith("DELETE", path, { params, headers, xhr: true });
  });

  it("xml http request head", async () => {
    const spy = vi.spyOn(session, "process").mockResolvedValue(0);
    const path = "/index";
    const params = { q: "blah" };
    const headers = { location: "blah" };
    await session.head(path, { params, headers, xhr: true });
    expect(spy).toHaveBeenCalledWith("HEAD", path, { params, headers, xhr: true });
  });
});

describe("IntegrationTestTest", () => {
  let test: IntegrationTest;

  beforeEach(({ task }) => {
    test = new IntegrationTest(task.name);
  });

  it("opens new session", () => {
    const session1 = test.openSession((_sess) => {});
    const session2 = test.openSession();

    expect(session1 === session2).toBeFalsy();
  });

  it("child session assertions bubble up to root", () => {
    const assertionsBefore = test.assertions;
    test.openSession().assert(true);
    const assertionsAfter = test.assertions;

    assertEqual(1, assertionsAfter - assertionsBefore);
  });

  it("does not prevent method missing passing up to ancestors", () => {
    const mixin = {
      methodMissing(name: string) {
        if (name === "foo") return "pass";
        throw new NoMethodError(`undefined method '${name}'`, name);
      },
    };
    include(rbObjSingletonClass(test), mixin);
    expect(rbFSend(test, "foo")).toBe("pass");
  });
});

class RackLintIntegrationTest extends IntegrationTest {
  override get app(): RoutesApp {
    return (this._app ??= IntegrationTest.buildApp(this.routes, (middleware) => {
      middleware.unshift(Lint);
    }));
  }

  override set app(value: unknown) {
    super.app = value;
  }
}

describe("RackLintIntegrationTest", () => {
  it("integration test follows rack SPEC", async ({ task }) => {
    const t = new RackLintIntegrationTest(task.name);
    await t.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("/", { to: (_: RackEnv): RackResponse => [200, {}, [""]] });
      });

      await t.get("/");

      expect(t.status).toBe(200);
    });
  });
});

describe("IntegrationTestUsesCorrectClass", () => {
  it("integration methods called", async ({ task }) => {
    const t = new IntegrationTest(task.name);
    t.resetBang();
    const headers = { Origin: "*" };

    for (const verb of ["get", "post", "head", "patch", "put", "delete", "options"] as const) {
      await expect(t[verb]("/", { headers })).resolves.not.toThrow();
    }
  });
});

class IntegrationController extends Base {
  declare actionUrl: (...args: unknown[]) => string;

  async get(): Promise<void> {
    await this.respondTo((format) => {
      format.html(() => this.render({ plain: "OK", status: 200 }));
      format.js(() => this.render({ plain: "JS OK", status: 200 }));
      format.json(() => this.render({ json: "JSON OK", status: 200 }));
      format.xml(() => this.render({ xml: "<root></root>", status: 200 }));
      format.rss(() => this.render({ xml: "<root></root>", status: 200 }));
      format.atom(() => this.render({ xml: "<root></root>", status: 200 }));
    });
  }

  async getWithVary(): Promise<void> {
    this.response.headers.set("Vary", this.params.get("vary") as string);
    await this.get();
  }

  async getWithParams(): Promise<void> {
    await this.render({ plain: `foo: ${this.params.get("foo")}`, status: 200 });
  }

  async post(): Promise<void> {
    await this.render({ plain: "Created", status: 201 });
  }

  async method(): Promise<void> {
    await this.render({ plain: `method: ${this.request.method.toLowerCase()}` });
  }

  async cookieMonster(): Promise<void> {
    this.cookies().set("cookie_1", null);
    this.cookies().set("cookie_3", "chocolate");
    await this.render({ plain: "Gone", status: 410 });
  }

  async setCookie(): Promise<void> {
    this.cookies().set("foo", "bar");
    await this.head(":ok");
  }

  async getCookie(): Promise<void> {
    await this.render({ plain: this.cookies().get("foo") });
  }

  async redirect(): Promise<void> {
    await this.redirectTo(this.actionUrl("get"));
  }

  async redirect307(): Promise<void> {
    await this.redirectTo(this.actionUrl("post"), { status: 307 });
  }

  async redirect308(): Promise<void> {
    await this.redirectTo(this.actionUrl("post"), { status: 308 });
  }

  async removeHeader(): Promise<void> {
    this.response.headers.delete(this.params.get("header") as string);
    await this.head(":ok", { c: "3" });
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include CookieAssertions`
class IntegrationProcessTest extends IntegrationTest {
  static IntegrationController = IntegrationController;

  async withDefaultHeaders<T>(
    headers: Record<string, string>,
    block: () => Promise<T>,
  ): Promise<T> {
    const original = Response.defaultHeaders;
    Response.defaultHeaders = headers;
    try {
      return await block();
    } finally {
      Response.defaultHeaders = original;
    }
  }

  async withTestRouteSet<T>(block: () => Promise<T>): Promise<T> {
    const oldIntegrationSession = { ...this };
    try {
      return await this.withRouting(async (set: RouteSet) => {
        const https = this.isHttps();
        const host = this.host;
        this.resetBang();
        this.httpsBang(https);
        this.hostBang(host);
        const controller = (() => class extends IntegrationProcessTest.IntegrationController {})();
        include(controller, set.urlHelpers());
        const to = controller as unknown as MountableApp;

        set.draw(function () {
          this.get("moved", { to: this.redirect("/method") });

          deprecator().silence(() => {
            this.match("/:action", { to, via: [":get", ":post"], as: "action" });
            this.get("get/:action", { to, as: "get_action" });
          });
        });
        include(rbObjSingletonClass(this), set.urlHelpers());
        return await block();
      });
    } finally {
      const { request, response, controller, _htmlDocument } = this;
      Object.assign(this, oldIntegrationSession, { request, response, controller, _htmlDocument });
    }
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include CookieAssertions`; the merge is how `include()` types it
interface IntegrationProcessTest extends Included<typeof CookieAssertions> {}
include(IntegrationProcessTest, CookieAssertions);

describe("IntegrationProcessTest", () => {
  let t: IntegrationProcessTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);
  const assertRedirectedTo = (url: string): true => t.assertRedirectedTo(url);
  const assertSetCookieHeader = (expected: string, header?: string): void =>
    t.assertSetCookieHeader(expected, header);

  beforeEach(({ task }) => {
    t = new IntegrationProcessTest(task.name);
  });

  it("get", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get");
      expect(t.status).toBe(200);
      expect(t.statusMessage).toBe("OK");
      assertResponse(200);
      assertResponse(":success");
      assertResponse(":ok");
      expect(t.cookies.toHash()).toEqual({});
      expect(t.body).toBe("OK");
      expect(t.response.body).toBe("OK");
      assertKindOf(HTML5.Document, t.htmlDocument);
      expect(t.requestCount).toBe(1);
    });
  });

  it("get xml rss atom", async () => {
    for (const mimeString of ["application/xml", "application/rss+xml", "application/atom+xml"]) {
      await t.withTestRouteSet(async () => {
        await t.get("/get", { headers: { HTTP_ACCEPT: mimeString } });
        expect(t.status).toBe(200);
        expect(t.statusMessage).toBe("OK");
        assertResponse(200);
        assertResponse(":success");
        assertResponse(":ok");
        expect(t.cookies.toHash()).toEqual({});
        expect(t.body).toBe("<root></root>");
        expect(t.response.body).toBe("<root></root>");
        assertInstanceOf(XML.Document, t.htmlDocument);
        expect(t.requestCount).toBe(1);
      });
    }
  });

  it("post", async () => {
    await t.withTestRouteSet(async () => {
      await t.post("/post");
      expect(t.status).toBe(201);
      expect(t.statusMessage).toBe("Created");
      assertResponse(201);
      assertResponse(":success");
      assertResponse(":created");
      expect(t.cookies.toHash()).toEqual({});
      expect(t.body).toBe("Created");
      expect(t.response.body).toBe("Created");
      assertKindOf(HTML5.Document, t.htmlDocument);
      expect(t.requestCount).toBe(1);
    });
  });

  it("response cookies are added to the cookie jar for the next request", async () => {
    await t.withTestRouteSet(async () => {
      t.cookies.set("cookie_1", "sugar");
      t.cookies.set("cookie_2", "oatmeal");
      await t.get("/cookieMonster");
      assertSetCookieHeader(
        "cookie_1=; path=/\ncookie_3=chocolate; path=/",
        t.headers!.get("Set-Cookie"),
      );
      expect(t.cookies.toHash()).toEqual({
        cookie_1: "",
        cookie_2: "oatmeal",
        cookie_3: "chocolate",
      });
    });
  });

  it("cookie persist to next request", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/setCookie");
      assertResponse(":success");

      expect(t.headers!.get("Set-Cookie")).toBe("foo=bar; path=/");
      expect(t.cookies.toHash()).toEqual({ foo: "bar" });

      await t.get("/getCookie");
      assertResponse(":success");
      expect(t.body).toBe("bar");

      expect(t.headers!.get("Set-Cookie")).toBeUndefined();
      expect(t.cookies.toHash()).toEqual({ foo: "bar" });
    });
  });

  it("cookie persist to next request on another domain", async () => {
    await t.withTestRouteSet(async () => {
      t.hostBang("37s.backpack.test");

      await t.get("/setCookie");
      assertResponse(":success");

      expect(t.headers!.get("Set-Cookie")).toBe("foo=bar; path=/");
      expect(t.cookies.toHash()).toEqual({ foo: "bar" });

      await t.get("/getCookie");
      assertResponse(":success");
      expect(t.body).toBe("bar");

      expect(t.headers!.get("Set-Cookie")).toBeUndefined();
      expect(t.cookies.toHash()).toEqual({ foo: "bar" });
    });
  });

  it("redirect", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/redirect");
      expect(t.status).toBe(302);
      expect(t.statusMessage).toBe("Found");
      assertResponse(302);
      assertResponse(":redirect");
      assertResponse(":found");
      expect(t.response.body).toBe("");
      assertKindOf(HTML5.Document, t.htmlDocument);
      expect(t.requestCount).toBe(1);

      await t.followRedirectBang();
      expect(t.request.referer).toBe("http://www.example.com/redirect");
      assertResponse(":success");
      expect(t.path).toBe("/get");

      await t.get("/moved");
      assertResponse(":redirect");
      assertRedirectedTo("/method");
    });
  });

  it("307 redirect uses the same http verb", async () => {
    await t.withTestRouteSet(async () => {
      await t.post("/redirect307");
      expect(t.status).toBe(307);
      await t.followRedirectBang();
      expect(t.request.method).toBe("POST");
    });
  });

  it("308 redirect uses the same http verb", async () => {
    await t.withTestRouteSet(async () => {
      await t.post("/redirect308");
      expect(t.status).toBe(308);
      await t.followRedirectBang();
      expect(t.request.method).toBe("POST");
    });
  });

  it("redirect reset html document", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/redirect");
      const previousHtmlDocument = t.htmlDocument;

      await t.followRedirectBang();

      assertResponse(":ok");
      expect(t.htmlDocument).not.toBe(previousHtmlDocument);
    });
  });

  it("redirect with arguments", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/redirect");
      await t.followRedirectBang({ params: { foo: "bar" } });

      assertResponse(":ok");
      expect(t.request.parameters["foo"]).toBe("bar");
    });
  });

  it("xml http request get", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", { xhr: true });
      expect(t.status).toBe(200);
      expect(t.statusMessage).toBe("OK");
      assertResponse(200);
      assertResponse(":success");
      assertResponse(":ok");
      expect(t.response.body).toBe("JS OK");
    });
  });

  it("request with bad format", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get.php", { xhr: true });
      expect(t.status).toBe(406);
      assertResponse(406);
      assertResponse(":not_acceptable");
    });
  });

  it("creation of multiple integration sessions", () => {
    void t.integrationSession;
    const a = t.openSession();
    const b = t.openSession();

    expect(a.integrationSession).not.toBe(b.integrationSession);
  });

  it("get with query string", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/getWithParams?foo=bar");
      expect(t.request.env["REQUEST_URI"]).toBe("/getWithParams?foo=bar");
      expect(t.request.fullpath).toBe("/getWithParams?foo=bar");
      expect(t.request.env["QUERY_STRING"]).toBe("foo=bar");
      expect(t.request.queryString).toBe("foo=bar");
      expect(t.request.parameters["foo"]).toBe("bar");

      expect(t.status).toBe(200);
      expect(t.response.body).toBe("foo: bar");
    });
  });

  it("get with parameters", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/getWithParams", { params: { foo: "bar" } });
      expect(t.request.env["PATH_INFO"]).toBe("/getWithParams");
      expect(t.request.pathInfo).toBe("/getWithParams");
      expect(t.request.env["QUERY_STRING"]).toBe("foo=bar");
      expect(t.request.queryString).toBe("foo=bar");
      expect(t.request.parameters["foo"]).toBe("bar");

      expect(t.status).toBe(200);
      expect(t.response.body).toBe("foo: bar");
    });
  });

  it("post then get with parameters do not leak across requests", async () => {
    await t.withTestRouteSet(async () => {
      await t.post("/post", { params: { leaks: "does-leak?" } });

      await t.get("/getWithParams", { params: { foo: "bar" } });

      const input = t.request.env["rack.input"] as { read(): string } | null | undefined;
      expect(input == null || input.read() === "").toBeTruthy();
      expect(t.request.env["QUERY_STRING"]).toBe("foo=bar");
      expect(t.request.queryString).toBe("foo=bar");
      expect(t.request.parameters["foo"]).toBe("bar");
      expect(t.request.parameters["leaks"] == null).toBeTruthy();
    });
  });

  it("head", async () => {
    await t.withTestRouteSet(async () => {
      await t.head("/get");
      expect(t.status).toBe(200);
      expect(t.body).toBe("");

      await t.head("/post");
      expect(t.status).toBe(201);
      expect(t.body).toBe("");

      await t.get("/get/method");
      expect(t.status).toBe(200);
      expect(t.body).toBe("method: get");

      await t.head("/get/method");
      expect(t.status).toBe(200);
      expect(t.body).toBe("");
    });
  });

  it("generate url with controller", () => {
    expect(t.urlFor({ controller: "foo" })).toBe("http://www.example.com/foo");
  });

  it("port via host!", async () => {
    await t.withTestRouteSet(async () => {
      t.hostBang("www.example.com:8080");
      await t.get("/get");
      expect(t.request.port).toBe(8080);
    });
  });

  it("port via process", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("http://www.example.com:8080/get");
      expect(t.request.port).toBe(8080);
    });
  });

  it("https and port via host and https!", async () => {
    await t.withTestRouteSet(async () => {
      t.hostBang("www.example.com");
      t.httpsBang(true);

      await t.get("/get");
      expect(t.request.port).toBe(443);
      expect(t.request.ssl).toBe(true);

      t.hostBang("www.example.com:443");
      t.httpsBang(true);

      await t.get("/get");
      expect(t.request.port).toBe(443);
      expect(t.request.ssl).toBe(true);

      t.hostBang("www.example.com:8443");
      t.httpsBang(true);

      await t.get("/get");
      expect(t.request.port).toBe(8443);
      expect(t.request.ssl).toBe(true);
    });
  });

  it("https and port via process", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("https://www.example.com/get");
      expect(t.request.port).toBe(443);
      expect(t.request.ssl).toBe(true);

      await t.get("https://www.example.com:8443/get");
      expect(t.request.port).toBe(8443);
      expect(t.request.ssl).toBe(true);
    });
  });

  it("respect removal of default headers by a controller action", async () => {
    await t.withTestRouteSet(async () => {
      await t.withDefaultHeaders({ a: "1", b: "2" }, async () => {
        await t.get("/removeHeader", { params: { header: "a" } });
      });
    });

    assertNotIncludes(
      t.response.headers,
      "a",
      "Response should not include default header removed by the controller action",
    );
    assertIncludes(t.response.headers, "b");
    assertIncludes(t.response.headers, "c");
  });

  it("accept not overridden when xhr true", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", { headers: { Accept: "application/json" }, xhr: true });
      expect(t.request.accept).toBe("application/json");
      expect(t.response.mediaType).toBe("application/json");

      await t.get("/get", { headers: { HTTP_ACCEPT: "application/json" }, xhr: true });
      expect(t.request.accept).toBe("application/json");
      expect(t.response.mediaType).toBe("application/json");
    });
  });

  it("setting vary header when request is xhr with accept header", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", { headers: { Accept: "application/json" }, xhr: true });
      expect(t.response.headers.get("Vary")).toBe("Accept, X-Requested-With");
    });
  });

  it("setting vary header when request has no accept header", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", { headers: { Accept: null } });
      expect(t.response.mediaType).toBe("text/html");
      expect(t.response.headers.get("Vary")).toBe("Accept, X-Requested-With");

      await t.get("/get", { headers: { Accept: null, "X-Requested-With": "XMLHttpRequest" } });
      expect(t.response.mediaType).toBe("text/javascript");
      expect(t.response.headers.get("Vary")).toBe("Accept, Content-Type, X-Requested-With");
    });
  });

  it("setting vary header when xhr format depends on content type", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", {
        headers: {
          Accept: null,
          "Content-Type": "application/xml",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      expect(t.response.mediaType).toBe("application/xml");
      expect(t.response.headers.get("Vary")).toBe("Accept, Content-Type, X-Requested-With");
    });
  });

  it("setting vary header when request has a browser like accept header", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", { headers: { Accept: "application/json, */*" } });
      expect(t.response.mediaType).toBe("text/html");
      expect(t.response.headers.get("Vary")).toBe("Accept, X-Requested-With");
    });
  });

  it("not setting vary header when format is provided", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/get", { params: { format: "json" } });
      expect(t.response.headers.get("Vary")).toBeUndefined();
    });
  });

  it("appending to vary header when it has already been set", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/getWithVary", {
        params: { vary: "Accept-Language" },
        headers: { Accept: "application/json" },
      });
      expect(t.response.headers.get("Vary")).toBe("Accept-Language, Accept, X-Requested-With");
    });
  });

  it("not appending fields already in vary header case insensitively", async () => {
    await t.withTestRouteSet(async () => {
      const existing = "accept, CONTENT-type, x-requested-with";
      await t.get("/getWithVary", {
        params: { vary: existing },
        headers: {
          Accept: null,
          "Content-Type": "application/xml",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      expect(t.response.mediaType).toBe("application/xml");
      expect(t.response.headers.get("Vary")).toBe(existing);
    });
  });

  it("not appending to wildcard vary header", async () => {
    await t.withTestRouteSet(async () => {
      await t.get("/getWithVary", {
        params: { vary: "*" },
        headers: {
          Accept: null,
          "Content-Type": "application/xml",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      expect(t.response.mediaType).toBe("application/xml");
      expect(t.response.headers.get("Vary")).toBe("*");
    });
  });

  it("not setting accept in vary header when ignore accept header is set", async () => {
    const originalIgnoreAcceptHeader = Request.ignoreAcceptHeader;
    Request.ignoreAcceptHeader = true;

    try {
      await t.withTestRouteSet(async () => {
        await t.get("/get", { headers: { Accept: "application/json" } });
        expect(t.response.mediaType).toBe("text/html");
        expect(t.response.headers.get("Vary")).toBe("X-Requested-With");

        await t.get("/get", { headers: { Accept: "application/json" }, xhr: true });
        expect(t.response.mediaType).toBe("text/javascript");
        expect(t.response.headers.get("Vary")).toBe("X-Requested-With");
      });
    } finally {
      Request.ignoreAcceptHeader = originalIgnoreAcceptHeader;
    }
  });
});

const Poller = {
  async call(env: RackEnv): Promise<RackResponse> {
    if (/^\/success/.test(env["PATH_INFO"] as string)) {
      return [200, { "Content-Type": "text/plain", "Content-Length": "12" }, ["Hello World!"]];
    } else {
      return [404, { "Content-Type": "text/plain", "Content-Length": "0" }, [""]];
    }
  },
};

class MetalIntegrationTest extends IntegrationTest {}
include(MetalIntegrationTest, SharedTestRoutes.urlHelpers());

describe("MetalIntegrationTest", () => {
  let t: MetalIntegrationTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);

  beforeEach(({ task }) => {
    t = new MetalIntegrationTest(task.name);
    t.app = Poller;
  });

  it("successful get", async () => {
    await t.get("/success");
    assertResponse(200);
    assertResponse(":success");
    assertResponse(":ok");
    expect(t.response.body).toBe("Hello World!");
  });

  it("failed get", async () => {
    await t.get("/failure");
    assertResponse(404);
    assertResponse(":not_found");
    expect(t.response.body).toBe("");
  });

  it("generate url without controller", () => {
    expect(t.urlFor({ controller: "foo" })).toBe("http://www.example.com/foo");
  });

  it("pass headers", async () => {
    await t.get("/success", {
      headers: { Referer: "http://www.example.com/foo", Host: "http://nohost.com" },
    });
    expect(t.request.env["HTTP_HOST"]).toBe("http://nohost.com");
    expect(t.request.env["HTTP_REFERER"]).toBe("http://www.example.com/foo");
  });

  it("pass headers and env", async () => {
    await t.get("/success", {
      headers: { "X-Test-Header": "value" },
      env: { HTTP_REFERER: "http://test.com/", HTTP_HOST: "http://test.com" },
    });
    expect(t.request.env["HTTP_HOST"]).toBe("http://test.com");
    expect(t.request.env["HTTP_REFERER"]).toBe("http://test.com/");
    expect(t.request.env["HTTP_X_TEST_HEADER"]).toBe("value");
  });

  it("pass env", async () => {
    await t.get("/success", {
      env: { HTTP_REFERER: "http://test.com/", HTTP_HOST: "http://test.com" },
    });
    expect(t.request.env["HTTP_HOST"]).toBe("http://test.com");
    expect(t.request.env["HTTP_REFERER"]).toBe("http://test.com/");
  });

  it("ignores common ports in host", async () => {
    await t.get("http://test.com");
    expect(t.request.env["HTTP_HOST"]).toBe("test.com");

    await t.get("https://test.com");
    expect(t.request.env["HTTP_HOST"]).toBe("test.com");
  });

  it("keeps uncommon ports in host", async () => {
    await t.get("http://test.com:123");
    expect(t.request.env["HTTP_HOST"]).toBe("test.com:123");

    await t.get("http://test.com:443");
    expect(t.request.env["HTTP_HOST"]).toBe("test.com:443");

    await t.get("https://test.com:80");
    expect(t.request.env["HTTP_HOST"]).toBe("test.com:80");
  });
});

describe("ApplicationIntegrationTest", () => {
  class MetalController extends Metal {
    async new(): Promise<void> {
      this.status = 200;
    }
  }

  class TestController extends Base {
    async index(): Promise<void> {
      await this.render({ plain: "index" });
    }
  }

  class MountedApp extends Engine {
    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static override call(): void {}

    static {
      Engine.register(this);
      this.routes().draw(function () {
        this.get("baz", { to: "application_integration_test/test#index", as: "baz" });
      });
    }
  }

  class ApplicationIntegrationTest extends IntegrationTest<unknown> {
    static call(env: RackEnv): Promise<RackResponse> {
      return this.routes().call(env);
    }

    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static {
      include(TestController, SharedTestRoutes.urlHelpers());
      constSetPath("ApplicationIntegrationTest::MetalController", MetalController);
      constSetPath("ApplicationIntegrationTest::TestController", TestController);
      this.routes().draw(function () {
        this.get("", { to: "application_integration_test/test#index", as: "empty_string" });

        this.get("metal", { to: "application_integration_test/metal#new", as: "new_metal" });

        this.get("foo", { to: "application_integration_test/test#index", as: "foo" });
        this.get("bar", { to: "application_integration_test/test#index", as: "bar" });

        this.mount(MountedApp as unknown as MountableApp, { at: "/mounted", as: "mounted" });
        this.get("fooz", {
          to: (_env: RackEnv): RackResponse => [200, { [X_CASCADE]: "pass" }, ["omg"]],
          anchor: false,
        });
        this.get("fooz", { to: "application_integration_test/test#index" });
      });
    }

    override get app() {
      return this.constructor;
    }
  }
  type Helpers = Record<string, (...args: unknown[]) => string> & {
    mounted: Record<string, (...args: unknown[]) => string>;
  };

  let t: ApplicationIntegrationTest & Helpers;
  beforeEach(({ task }) => {
    t = new ApplicationIntegrationTest(task.name) as ApplicationIntegrationTest & Helpers;
  });

  it("includes route helpers", () => {
    expect(t.emptyStringPath()).toBe("/");
    expect(t.fooPath()).toBe("/foo");
    expect(t.barPath()).toBe("/bar");
  });

  it("includes mounted helpers", () => {
    expect(t.mounted.bazPath()).toBe("/mounted/baz");
  });

  it("path after cascade pass", async () => {
    await t.get("/fooz");
    expect(t.response.body).toBe("index");
    expect(t.path).toBe("/fooz");
  });

  it("route helpers after controller access", async () => {
    await t.get("/");
    expect(t.emptyStringPath()).toBe("/");

    await t.get("/foo");
    expect(t.fooPath()).toBe("/foo");

    await t.get("/bar");
    expect(t.barPath()).toBe("/bar");
  });

  it("route helpers after metal controller access", async () => {
    await t.get("/metal");
    expect(t.fooPath({ q: "solution" })).toBe("/foo?q=solution");
  });

  it("missing route helper before controller access", () => {
    expect(() => t.missingPath()).toThrow(TypeError);
  });

  it("missing route helper after controller access", async () => {
    await t.get("/foo");
    expect(() => t.missingPath()).toThrow(TypeError);
  });

  it("process do not modify the env passed as argument", async () => {
    const env = { SERVER_NAME: "server", "action_dispatch.custom": "custom" };
    const oldEnv = { ...env };
    await t.get("/foo", { env });
    expect(env).toEqual(oldEnv);
  });
});

describe("EnvironmentFilterIntegrationTest", () => {
  class TestController extends Base {
    async post(): Promise<void> {
      await this.render({ plain: "Created", status: 201 });
    }
  }

  class EnvironmentFilterIntegrationTest extends IntegrationTest<unknown> {
    static call(env: RackEnv): Promise<RackResponse> {
      env["action_dispatch.parameter_filter"] = ["password"];
      return this.routes().call(env);
    }

    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static {
      constSetPath("EnvironmentFilterIntegrationTest::TestController", TestController);
      this.routes().draw(function () {
        this.match("/post", { to: "environment_filter_integration_test/test#post", via: ":post" });
      });
    }

    override get app() {
      return this.constructor;
    }
  }

  it("filters rack request form vars", async ({ task }) => {
    const t = new EnvironmentFilterIntegrationTest(task.name);
    await t.post("/post", { params: { username: "cjolly", password: "secret" } });

    expect(t.request.filteredParameters()["username"]).toBe("cjolly");
    expect(t.request.filteredParameters()["password"]).toBe("[FILTERED]");
    expect(t.request.filteredEnv()["rack.request.form_vars"]).toBe("[FILTERED]");
  });
});

describe("ControllerWithHeadersMethodIntegrationTest", () => {
  class TestController extends Base {
    async index(): Promise<void> {
      await this.render({ plain: "ok" });
    }

    override get headers(): never {
      return Object.freeze({}) as never;
    }
  }

  let t: IntegrationTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);

  it("doesn't call controller's headers method", async ({ task }) => {
    t = new IntegrationTest(task.name);
    constSetPath("ControllerWithHeadersMethodIntegrationTest::TestController", TestController);
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        this.get("/ok", { to: "controller_with_headers_method_integration_test/test#index" });
      });

      await t.get("/ok");

      assertResponse(200);
    });
  });
});

describe("UrlOptionsIntegrationTest", () => {
  class FooController extends Base {
    async index(): Promise<void> {
      await this.render({ plain: "foo#index" });
    }

    async show(): Promise<void> {
      await this.render({ plain: "foo#show" });
    }

    async edit(): Promise<void> {
      await this.render({ plain: "foo#show" });
    }
  }

  class BarController extends Base {
    static {
      Object.defineProperty(this.prototype, "defaultUrlOptions", {
        get(): Record<string, unknown> {
          return { host: "bar.com" };
        },
        configurable: true,
      });
    }

    async index(): Promise<void> {
      await this.render({ plain: "foo#index" });
    }
  }

  class UrlOptionsIntegrationTest extends IntegrationTest<unknown> {
    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static call(env: RackEnv): Promise<RackResponse> {
      return this.routes().call(env);
    }

    override get app() {
      return this.constructor;
    }

    static {
      include(FooController, SharedTestRoutes.urlHelpers());
      include(BarController, SharedTestRoutes.urlHelpers());
      constSetPath("UrlOptionsIntegrationTest::FooController", FooController);
      constSetPath("UrlOptionsIntegrationTest::BarController", BarController);
      this.routes().draw(function () {
        this.defaultUrlOptions = { host: "foo.com" };

        this.scope({ module: "url_options_integration_test" }, () => {
          this.get("/foo", { to: "foo#index", as: "foos" });
          this.get("/foo/:id", { to: "foo#show", as: "foo" });
          this.get("/foo/:id/edit", { to: "foo#edit", as: "edit_foo" });
          this.get("/bar", { to: "bar#index", as: "bars" });
        });
      });
    }
  }
  type Helpers = Record<string, (...args: unknown[]) => string>;

  let t: UrlOptionsIntegrationTest & Helpers;
  const assertResponse = (type: number | string): void => t.assertResponse(type);
  beforeEach(({ task }) => {
    t = new UrlOptionsIntegrationTest(task.name) as UrlOptionsIntegrationTest & Helpers;
  });

  it("session uses default URL options from routes", () => {
    expect(t.foosUrl()).toBe("http://foo.com/foo");
  });

  it("current host overrides default URL options from routes", async () => {
    await t.get("/foo");
    assertResponse(":success");
    expect(t.foosUrl()).toBe("http://www.example.com/foo");
  });

  it("controller can override default URL options from request", async () => {
    await t.get("/bar");
    assertResponse(":success");
    expect(t.foosUrl()).toBe("http://bar.com/foo");
  });

  it("can override default url options", async () => {
    const originalHost = { ...t.defaultUrlOptions };
    try {
      t.defaultUrlOptions["host"] = "foobar.com";
      expect(t.foosUrl()).toBe("http://foobar.com/foo");

      await t.get("/bar");
      assertResponse(":success");
      expect(t.foosUrl()).toBe("http://foobar.com/foo");
    } finally {
      Session.defaultUrlOptions = t.defaultUrlOptions = originalHost;
    }
  });

  it("current request path parameters are recalled", async () => {
    await t.get("/foo/1");
    assertResponse(":success");
    expect(t.urlFor({ action: "edit", onlyPath: true })).toBe("/foo/1/edit");
  });
});

describe("HeadWithStatusActionIntegrationTest", () => {
  class FooController extends Base {
    static {
      Object.defineProperty(this.prototype, "status", {
        async value(this: Base): Promise<void> {
          await this.head(":ok");
        },
        configurable: true,
        writable: true,
      });
    }
  }

  class HeadWithStatusActionIntegrationTest extends IntegrationTest<unknown> {
    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static call(env: RackEnv): Promise<RackResponse> {
      return this.routes().call(env);
    }

    override get app() {
      return this.constructor;
    }

    static {
      constSetPath("HeadWithStatusActionIntegrationTest::FooController", FooController);
      this.routes().draw(function () {
        this.get("/foo/status", { to: "head_with_status_action_integration_test/foo#status" });
      });
    }
  }

  let t: HeadWithStatusActionIntegrationTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);

  it("get /foo/status with head result does not cause stack overflow error", async ({ task }) => {
    t = new HeadWithStatusActionIntegrationTest(task.name);
    await expect(t.get("/foo/status")).resolves.not.toThrow();
    assertResponse(":ok");
  });
});

describe("IntegrationWithRoutingTest", () => {
  class FooController extends Base {
    async index(): Promise<void> {
      await this.render({ plain: "ok" });
    }
  }

  class IntegrationWithRoutingTest extends IntegrationTest {}

  let t: IntegrationWithRoutingTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);

  it("with routing resets session", async ({ task }) => {
    t = new IntegrationWithRoutingTest(task.name);
    const klassNamespace = underscore(IntegrationWithRoutingTest.name);
    constSetPath(`${camelize(`${klassNamespace}/foo`)}Controller`, FooController);

    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        this.namespace(klassNamespace, () => {
          this.resources("foo", { path: "/with" });
        });
      });

      await t.get("/integration_with_routing_test/with");
      assertResponse(200);
      expect(t.response.body).toBe("ok");
    });

    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        this.namespace(klassNamespace, () => {
          this.resources("foo", { path: "/routing" });
        });
      });

      await t.get("/integration_with_routing_test/routing");
      assertResponse(200);
      expect(t.response.body).toBe("ok");
    });
  });
});

describe("IntegrationRequestsWithoutSetup", () => {
  class FooController extends Base {
    async ok(): Promise<void> {
      this.cookies().set("key", "ok");
      await this.render({ plain: "ok" });
    }
  }

  let t: IntegrationTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);

  it("request", async ({ task }) => {
    t = new IntegrationTest(task.name);
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.get("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.get("/ok");

      assertResponse(200);
      expect(t.response.body).toBe("ok");
      expect(t.cookies.get("key")).toBe("ok");
    });
  });
});

describe("IntegrationRequestsWithSessionSetup", () => {
  class IntegrationRequestsWithSessionSetup extends IntegrationTest {
    static {
      this.setup(function (this: IntegrationTest) {
        this.cookies.set("user_name", "david");
      });
    }
  }

  it("cookies set in setup are persisted through the session", async ({ task }) => {
    const t = new IntegrationRequestsWithSessionSetup(task.name);
    t.beforeSetup();
    t.setup();
    await t.get("/foo");
    expect(t.cookies.toHash()).toEqual({ user_name: "david" });
  });
});

describe("IntegrationRequestEncodersTest", () => {
  class FooController extends Base {
    async foos(): Promise<void> {
      await this.render({ plain: "ok" });
    }

    async foos_html(): Promise<void> {
      await this.render({ inline: '<code><%= params.permit("foo") %></code>\n' });
    }

    async foos_json(): Promise<void> {
      await this.render({ json: this.params.permit("foo") });
    }

    async foos_wibble(): Promise<void> {
      await this.render({ plain: "ok" });
    }

    async foos_json_api(): Promise<void> {
      await this.render({ plain: "ok" });
    }
  }

  let t: IntegrationTest;
  const assertResponse = (type: number | string): void => t.assertResponse(type);

  beforeEach(({ task }) => {
    t = new IntegrationTest(task.name);
  });

  const postToFoos = async (as: string, block: () => void): Promise<void> => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.post("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.post(`/foos_${as.slice(1)}`, { params: { foo: "fighters" }, as });

      block();
    });
  };

  it("standard json encoding works", async () => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.post("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.post("/foos_json.json", {
        params: JSON.stringify({ foo: "fighters" }),
        headers: { "Content-Type": "application/json" },
      });

      assertResponse(":success");
      assertEqual({ foo: "fighters" }, t.response.parsedBody);
    });
  });

  it("encoding as html", async () => {
    await postToFoos(":html", () => {
      assertResponse(":success");
      expect(t.request.mediaType).toBe("application/x-www-form-urlencoded");
      expect(t.request.accepts[0].toString()).toBe("text/html");
      expect(t.request.format().ref()).toBe(":html");
      expect(t.request.requestParameters).toEqual({ foo: "fighters" });
      const parsedBody: unknown = t.response.parsedBody;
      expect((parsedBody as Html5Document).at("code")!.text()).toBe(rbInspect({ foo: "fighters" }));
    });
  });

  it("encoding as json", async () => {
    await postToFoos(":json", () => {
      assertResponse(":success");
      expect(t.request.mediaType).toBe("application/json");
      expect(t.request.accepts[0].toString()).toBe("application/json");
      expect(t.request.format().ref()).toBe(":json");
      expect(t.request.requestParameters).toEqual({ foo: "fighters" });
      assertEqual({ foo: "fighters" }, t.response.parsedBody);
    });
  });

  it("doesnt mangle request path", async () => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.post("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.post("/foos");
      expect(t.request.path).toBe("/foos");

      await t.post("/foos_json", { as: ":json" });
      expect(t.request.path).toBe("/foos_json");
    });
  });

  it("encoding as without mime registration", () => {
    expect(() => IntegrationTest.registerEncoder(":wibble")).toThrow(ArgumentError);
  });

  it("registering custom encoder", async () => {
    MimeType.register("text/wibble", ":wibble");
    try {
      IntegrationTest.registerEncoder(":wibble", { paramEncoder: (params) => params });

      await postToFoos(":wibble", () => {
        assertResponse(":success");
        expect(t.request.path).toBe("/foos_wibble");
        expect(t.request.mediaType).toBe("text/wibble");
        expect(t.request.accepts[0].toString()).toBe("text/wibble");
        expect(t.request.format().ref()).toBe(":wibble");
        expect(t.request.requestParameters).toEqual({});
        expect(t.response.parsedBody).toBe("ok");
      });
    } finally {
      MimeType.unregister(":wibble");
    }
  });

  it("registering custom encoder including parameters", async () => {
    const acceptHeader =
      'application/vnd.api+json; profile="https://jsonapi.org/profiles/ethanresnick/cursor-pagination/"; ext="https://jsonapi.org/ext/atomic"';
    MimeType.register(acceptHeader, ":json_api");
    try {
      IntegrationTest.registerEncoder(":json_api", { paramEncoder: (params) => params });

      await postToFoos(":json_api", () => {
        assertResponse(":success");
        expect(t.request.path).toBe("/foos_json_api");
        expect(t.request.mediaType).toBe("application/vnd.api+json");
        expect(t.request.accepts[0].toString()).toBe(acceptHeader);
        expect(t.request.format().ref()).toBe(":json_api");
        expect(t.request.requestParameters).toEqual({});
        expect(t.response.parsedBody).toBe("ok");
      });
    } finally {
      MimeType.unregister(":json_api");
    }
  });

  it("parsed body without as option", async () => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.get("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.get("/foos_json.json", { params: { foo: "heyo" } });

      assertEqual({ foo: "heyo" }, t.response.parsedBody);
    });
  });

  it("get parameters with as option", async () => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.get("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.get("/foos_json?foo=heyo", { as: ":json" });

      assertEqual({ foo: "heyo" }, t.response.parsedBody);
    });
  });

  it("get request with json uses method override and sends a post request", async () => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.get("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.get("/foos_json", { params: { foo: "heyo" }, as: ":json" });

      expect(t.request.method).toBe("POST");
      expect(t.request.headers.get("X-Http-Method-Override")).toBe("GET");
      assertEqual({ foo: "heyo" }, t.response.parsedBody);
    });
  });

  it("get request with json excludes null query string", async () => {
    await t.withRouting(async (routes: RouteSet) => {
      routes.draw(function () {
        deprecator().silence(() => {
          this.get("/:action", { to: FooController as unknown as MountableApp });
        });
      });

      await t.get("/foos_json", { as: ":json" });

      expect(t.request.url).toBe("http://www.example.com/foos_json");
    });
  });
});

describe("IntegrationFileUploadTest", () => {
  class IntegrationController extends Base {
    async test_file_upload(): Promise<void> {
      await this.render({ plain: (this.params.get("file") as { size(): number }).size() });
    }
  }

  class IntegrationFileUploadTest extends IntegrationTest<unknown> {
    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static call(env: RackEnv): Promise<RackResponse> {
      return this.routes().call(env);
    }

    override get app() {
      return this.constructor;
    }

    static override get fileFixturePath(): string {
      return File.expandPath("../../fixtures/multipart", import.meta.dirname);
    }

    static {
      constSetPath("IntegrationFileUploadTest::IntegrationController", IntegrationController);
      this.routes().draw(function () {
        this.post("test_file_upload", {
          to: "integration_file_upload_test/integration#test_file_upload",
        });
      });
    }
  }

  it("fixture file upload", async ({ task }) => {
    const t = new IntegrationFileUploadTest(task.name);
    await t.post("/test_file_upload", {
      params: {
        file: t.fixtureFileUpload("/ruby_on_rails.jpg", "image/jpeg"),
      },
    });
    expect(t.response.body).toBe("45142");
  });
});

describe("PageDumpIntegrationTest", () => {
  class FooController extends Base {
    async index(): Promise<void> {
      await this.render({ plain: "Hello world" });
    }

    async redirect(): Promise<void> {
      await this.redirectTo({ action: "index" });
    }
  }
  include(FooController, SharedTestRoutes.urlHelpers());

  class PageDumpIntegrationTest extends IntegrationTest<unknown> {
    static _routes?: RouteSet;

    static routes(): RouteSet {
      return (this._routes ??= new RouteSet());
    }

    static call(env: RackEnv): Promise<RackResponse> {
      return this.routes().call(env);
    }

    override get app() {
      return this.constructor;
    }

    async withRoot<T>(block: () => T | Promise<T>): Promise<T> {
      const spy = vi
        .spyOn(TopLevel.Trails!, "root")
        .mockReturnValue(new Pathname(File.join(Dir.pwd(), "test")));
      try {
        return await block();
      } finally {
        spy.mockRestore();
      }
    }

    dumpPath(): string {
      return sole(Dir.glob(`${TopLevel.Trails!.root()}/tmp/html_dump/${this.methodName}*`));
    }

    removeDumps(): void {
      Dir.glob(`${TopLevel.Trails!.root()}/tmp/html_dump/${this.methodName}*`).forEach((f) =>
        File.delete(f),
      );
    }

    static {
      constSetPath("PageDumpIntegrationTest::FooController", FooController);
      this.routes().draw(function () {
        this.get("/", { to: "page_dump_integration_test/foo#index" });
        this.get("/redirect", { to: "page_dump_integration_test/foo#redirect" });
      });
    }
  }

  let t: PageDumpIntegrationTest;
  let previousTrails: typeof TopLevel.Trails;

  beforeEach(async (context) => {
    previousTrails = TopLevel.Trails;
    TopLevel.Trails = { root: () => null } as never;
    t = new PageDumpIntegrationTest(context.task.name);
    await t.withRoot(() => {
      t.removeDumps();
    });
  });

  afterEach(async () => {
    await t.withRoot(() => {
      t.removeDumps();
    });
    TopLevel.Trails = previousTrails;
  });

  it("save_and_open_page saves a copy of the page and call to Launchy", async () => {
    let launchyCalled = false;
    await t.get("/");
    await t.withRoot(async () => {
      vi.spyOn(Launchy, "open").mockImplementation(async (path) => {
        launchyCalled = path === t.dumpPath();
      });
      await t.saveAndOpenPage();
      expect(launchyCalled).toBeTruthy();
      expect(File.read(t.dumpPath())).toBe(t.response.body);
    });
  });

  it("prints a warning to install launchy if it can't be loaded", async () => {
    await t.get("/");
    await t.withRoot(async () => {
      vi.spyOn(Launchy, "open").mockImplementation(async () => {
        throw new LoadError();
      });
      vi.spyOn(stderr, "write").mockImplementation((warning: string) =>
        warning.includes("Please install the launchy gem to open the file automatically."),
      );
      await t.saveAndOpenPage();
      expect(File.read(t.dumpPath())).toBe(t.response.body);
    });
  });

  it("raises when called after a redirect", async () => {
    await t.withRoot(async () => {
      await t.get("/redirect");
      await expect(t.saveAndOpenPage()).rejects.toThrow(InvalidResponse);
    });
  });
});
