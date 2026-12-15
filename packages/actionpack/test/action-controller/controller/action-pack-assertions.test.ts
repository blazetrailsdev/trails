import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { describe, it, expect, beforeEach } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import {
  assert,
  assertEmpty,
  assertEqual,
  assertIncludes,
  Assertion,
  assertKindOf,
  assertNil,
  assertNot,
  assertNothingRaised,
  assertPredicate,
  assertRaise,
} from "@blazetrails/activesupport/testing/assertions";
import { TestCase } from "../../../lib/action-controller/test-case.js";
import { Base } from "../../../lib/action-controller/base.js";
import { API } from "../../../lib/action-controller/api.js";
import { deprecator } from "../../../lib/action-dispatch/deprecator.js";
import type { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";

constSet(TopLevel, "Admin", { name: "Admin" });
import { TestResponse } from "../../../lib/action-dispatch/testing/test-response.js";
import "../../support/abstract-unit.js";

class ActionPackAssertionsController extends Base {
  declare routeOneUrl: () => string;
  declare routeTwoUrl: () => string;

  async renderFileAbsolutePath() {
    await this.render({ file: File.expandPath("../../../README.rdoc", import.meta.dirname) });
  }

  async renderFileRelativePath() {
    await this.render({ file: "README.rdoc" });
  }

  async nothing() {
    await this.head(200);
  }
  async helloXmlWorld() {
    await this.render({ template: "test/hello_xml_world" });
  }

  async helloXmlWorldPdf() {
    this.contentType = "application/pdf";
    await this.render({ template: "test/hello_xml_world" });
  }

  async helloXmlWorldPdfHeader() {
    this.response.headers.set("Content-Type", "application/pdf; charset=utf-8");
    await this.render({ template: "test/hello_xml_world" });
  }

  async redirectInternal() {
    await this.redirectTo("http://test.host/nothing");
  }
  async redirectExternal() {
    await this.redirectTo("http://www.rubyonrails.org");
  }
  async redirectExternalProtocolRelative() {
    await this.redirectTo("//www.rubyonrails.org");
  }
  async redirectToNamedRoute() {
    await this.redirectTo(this.routeOneUrl());
  }
  async redirectToPath() {
    await this.redirectTo("http://test.host/some/path");
  }
  async redirectInvalidExternalRoute() {
    await this.redirectTo("ht_tp://www.rubyonrails.org");
  }
  async redirectPermanently() {
    await this.redirectTo("http://test.host/some/path", { status: 301 });
  }
  async response404() {
    await this.head(404);
  }
  async response500() {
    await this.head(500);
  }
  async response599() {
    await this.head(599);
  }
  async flashMe() {
    (await this.flash).set("hello", "my name is inigo montoya...");
    await this.render({ plain: "Inconceivable!" });
  }
  async flashMeNaked() {
    (await this.flash).clear();
    await this.render({ plain: "wow!" });
  }
  async assignThis() {
    (this as any).howdy = "ho";
    await this.render({ plain: "Mr. Henke" });
  }
  async renderBasedOnParameters() {
    const name = this.params.get("name") ?? "";
    await this.render({ plain: `Mr. ${name}` });
  }
  async sessionStuffing() {
    await this.session.set("xmas", "turkey");
    await this.render({ plain: "ho ho ho" });
  }
  async raiseExceptionOnGet() {
    const method = this.request.method;
    if (method === "GET") throw new Error("get");
    await this.render({ plain: `request method: ${method}` });
  }
  async raiseExceptionOnPost() {
    const method = this.request.method;
    if (method === "POST") throw new Error("post");
    await this.render({ plain: `request method: ${method}` });
  }
  async renderTextWithCustomContentType() {
    await this.render({ body: "Hello!", contentType: "application/rss+xml" });
  }
  async redirectToController() {
    await this.redirectTo("http://test.host/elsewhere/flash_me");
  }
  async redirectToControllerWithSymbol() {
    await this.redirectTo("http://test.host/elsewhere/flash_me");
  }
  async redirectToAction() {
    await this.redirectTo("http://test.host/action_pack_assertions/flash_me?id=1&panda=fun");
  }
}

class AssertResponseWithUnexpectedErrorController extends Base {
  async index() {
    throw new RuntimeError("FAIL");
  }
  async show() {
    await this.render({ plain: "Boom", status: 500 });
  }
}

class InnerModuleController extends Base {
  declare adminInnerModulePath: () => string;
  declare topLevelUrl: (options: { id: string }) => string;
  declare topLevelPath: (id: string) => string;

  async index() {
    await this.head(":ok");
  }

  async redirectToIndex() {
    await this.redirectTo(this.adminInnerModulePath());
  }

  async redirectToAbsoluteController() {
    await this.redirectTo({ controller: "/content" });
  }

  async redirectToFellowController() {
    await this.redirectTo({ controller: "user" });
  }

  async redirectToTopLevelNamedRoute() {
    await this.redirectTo(this.topLevelUrl({ id: "foo" }));
  }
}
Object.defineProperty(InnerModuleController, "name", { value: "Admin::InnerModuleController" });
const Admin = { InnerModuleController };

class ApiOnlyController extends API {
  declare newRouteUrl: () => string;

  async nothing() {
    await this.head(":ok");
  }

  async redirectToNewRoute() {
    await this.redirectTo(this.newRouteUrl());
  }
}

describe("ActionPackAssertionsControllerTest", () => {
  let tc: TestCase &
    Pick<ActionPackAssertionsController, "routeTwoUrl"> &
    Pick<InnerModuleController, "adminInnerModulePath" | "topLevelPath">;
  const assertRedirectedTo = (...args: Parameters<TestCase["assertRedirectedTo"]>): true =>
    tc.assertRedirectedTo(...args);
  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name) as typeof tc;
    tc.controller = new ActionPackAssertionsController();
    await tc.beforeSetup();
  });

  it("render file absolute path", async () => {
    await tc.get("renderFileAbsolutePath");
    expect(tc.response.body).toMatch(/^= Action Pack/);
  });

  it("render file relative path", async () => {
    await Dir.chdir(File.expandPath("../../..", import.meta.dirname), async () => {
      await tc.get("renderFileRelativePath");
    });
    expect(tc.response.body).toMatch(/^= Action Pack/);
  });

  it("get request", async () => {
    await expect(tc.get("raiseExceptionOnGet")).rejects.toThrow("get");
    await tc.get("raiseExceptionOnPost");
    assertEqual("request method: GET", tc.response.body);
  });

  it("post request", async () => {
    await expect(tc.post("raiseExceptionOnPost")).rejects.toThrow("post");
    await tc.post("raiseExceptionOnGet");
    assertEqual("request method: POST", tc.response.body);
  });

  it("get post request switch", async () => {
    await tc.post("raiseExceptionOnGet");
    assertEqual("request method: POST", tc.response.body);
    await tc.get("raiseExceptionOnPost");
    assertEqual("request method: GET", tc.response.body);
    await tc.post("raiseExceptionOnGet");
    assertEqual("request method: POST", tc.response.body);
    await tc.get("raiseExceptionOnPost");
    assertEqual("request method: GET", tc.response.body);
  });

  it("string constraint", async () => {
    await assertNothingRaised(() => {
      tc.withRouting((set: RouteSet) => {
        set.draw(function () {
          this.get("photos", {
            to: "action_pack_assertions#nothing",
            constraints: { subdomain: "admin" },
          });
        });
      });
    });
  });

  it("with routing works with api only controllers", async () => {
    tc.controller = new ApiOnlyController();

    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("new_route", { to: "api_only#nothing" });
        this.get("redirect_to_new_route", { to: "api_only#redirectToNewRoute" });
      });

      await tc.process("redirectToNewRoute");
      assertRedirectedTo("http://test.host/new_route");
    });
  });

  it("assert redirect to named route failure", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("route_one", { to: "action_pack_assertions#nothing", as: "route_one" });
        this.get("route_two", { to: "action_pack_assertions#nothing", id: "two", as: "route_two" });

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });
      await tc.process("redirectToNamedRoute");
      await assertRaise([Assertion], {}, () => {
        assertRedirectedTo("http://test.host/route_two");
      });
      await assertRaise([Assertion], {}, () => {
        assertRedirectedTo(/^http:\/\/test.host\/route_two/);
      });
      await assertRaise([Assertion], {}, () => {
        assertRedirectedTo({ controller: "action_pack_assertions", action: "nothing", id: "two" });
      });
      await assertRaise([Assertion], {}, () => {
        assertRedirectedTo(tc.routeTwoUrl());
      });
    });
  });

  it("assert redirect to nested named route", async () => {
    tc.controller = new Admin.InnerModuleController();

    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("admin/inner_module", {
          to: "admin/inner_module#index",
          as: "admin_inner_module",
        });

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });
      await tc.process("redirectToIndex");
      assertRedirectedTo(tc.adminInnerModulePath());
    });
  });

  it("assert redirected to top level named route from nested controller", async () => {
    tc.controller = new Admin.InnerModuleController();

    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("/action_pack_assertions/:id", {
          to: "action_pack_assertions#index",
          as: "top_level",
        });

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });
      await tc.process("redirectToTopLevelNamedRoute");
      assertRedirectedTo("/action_pack_assertions/foo");
      assertRedirectedTo(/\/action_pack_assertions\/foo/);
    });
  });

  it("assert redirected to top level named route with same controller name in both namespaces", async () => {
    tc.controller = new Admin.InnerModuleController();

    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.get("/user/:id", { to: "user#index", as: "top_level" });

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });
      await tc.process("redirectToTopLevelNamedRoute");
      assertRedirectedTo(tc.topLevelPath("foo"));
    });
  });
  it("assert redirect failure message with protocol relative url", async () => {
    try {
      await tc.process("redirectExternalProtocolRelative");
      assertRedirectedTo("/foo");
    } catch (ex) {
      if (!(ex instanceof Assertion)) throw ex;
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors Rails' method-level `rescue` (action_pack_assertions_test.rb:285)
      expect(ex.message, "protocol relative URL was incorrectly normalized").not.toMatch(
        new RegExp(`${tc.request.protocol}${tc.request.host}//www.rubyonrails.org`),
      );
    }
  });

  it("template objects exist", async () => {
    await tc.get("assignThis");
    assertNot("hi" in tc.controller);
    assert((tc.controller as any).howdy);
  });

  it("template objects missing", async () => {
    await tc.get("nothing");
    assertNot((tc.controller as any).howdy);
  });

  it("empty flash", async () => {
    await tc.get("flashMeNaked");
    assertEmpty(await tc.flash());
  });

  it("flash exist", async () => {
    await tc.get("flashMe");
    assertPredicate(await tc.flash(), (flash) => !flash.isEmpty());
    assertPredicate((await tc.flash()).get("hello"), isPresent);
  });

  it("flash does not exist", async () => {
    await tc.get("nothing");
    assertEmpty(await tc.flash());
  });

  it("session exist", async () => {
    await tc.get("sessionStuffing");
    expect(tc.session().get("xmas")).toBe("turkey");
  });

  it("redirection location", async () => {
    await tc.get("redirectInternal");
    expect(tc.response.redirectUrl).toBe("http://test.host/nothing");
    await tc.get("redirectExternal");
    expect(tc.response.redirectUrl).toBe("http://www.rubyonrails.org");
    await tc.get("redirectExternalProtocolRelative");
    expect(tc.response.redirectUrl).toBe("//www.rubyonrails.org");
  });

  it("no redirect url", async () => {
    await tc.get("nothing");
    assertNil(tc.response.redirectUrl);
  });

  it("server error response code", async () => {
    await tc.get("response500");
    assert(tc.response.isServerError);
    await tc.get("response599");
    assert(tc.response.isServerError);
    await tc.get("response404");
    assertNot(tc.response.isServerError);
  });

  it("missing response code", async () => {
    await tc.get("response404");
    assert(tc.response.isNotFound);
  });

  it("client error response code", async () => {
    await tc.get("response404");
    assert(tc.response.isClientError);
  });

  it("redirect url match", async () => {
    await tc.get("redirectExternal");
    assert(tc.response.isRedirection);
    expect(tc.response.redirectUrl).toMatch(/rubyonrails/);
    expect(tc.response.redirectUrl).not.toMatch(/perloffrails/);
  });

  it("redirection", async () => {
    await tc.get("redirectInternal");
    assert(tc.response.isRedirection);
    await tc.get("redirectExternal");
    assert(tc.response.isRedirection);
    await tc.get("nothing");
    assertNot(tc.response.isRedirection);
  });

  it("successful response code", async () => {
    await tc.get("nothing");
    assert(tc.response.isSuccessful);
  });

  it("response object", async () => {
    await tc.get("nothing");
    assertKindOf(TestResponse as unknown as abstract new () => unknown, tc.response);
  });

  it("render based on parameters", async () => {
    await tc.get("renderBasedOnParameters", { params: { name: "David" } });
    expect(tc.response.body).toBe("Mr. David");
  });

  it("assert redirection fails with incorrect controller", async () => {
    await tc.get("redirectToController");
    expect(() =>
      tc.assertRedirectedTo("http://test.host/action_pack_assertions/flash_me"),
    ).toThrow();
  });

  it("assert redirection with extra controller option", async () => {
    await tc.get("redirectToAction");
    assertRedirectedTo("http://test.host/action_pack_assertions/flash_me?id=1&panda=fun");
  });

  it("redirected to url leading slash", async () => {
    await tc.get("redirectToPath");
    tc.assertRedirectedTo("http://test.host/some/path");
  });

  it("redirected to url no leading slash fails", async () => {
    await tc.get("redirectToPath");
    expect(() => tc.assertRedirectedTo("some/path")).toThrow();
  });

  it("redirect invalid external route", async () => {
    await tc.process("redirectInvalidExternalRoute");
    assertRedirectedTo("http://test.hostht_tp://www.rubyonrails.org");
  });

  it("redirected to url full url", async () => {
    await tc.get("redirectToPath");
    tc.assertRedirectedTo("http://test.host/some/path");
  });

  it("assert redirection with symbol", async () => {
    await tc.process("redirectToControllerWithSymbol");
    await assertNothingRaised(() => {
      assertRedirectedTo("http://test.host/elsewhere/flash_me");
    });
    await tc.process("redirectToControllerWithSymbol");
    await assertNothingRaised(() => {
      assertRedirectedTo("http://test.host/elsewhere/flash_me");
    });
  });

  it("assert redirection with custom message", async () => {
    const error = await assertRaise([Assertion], {}, () => {
      assertRedirectedTo("http://test.host/some/path", "wrong redirect");
    });

    assertEqual("wrong redirect", error.message);
  });

  it("assert redirection with status", async () => {
    await tc.process("redirectToPath");
    assertRedirectedTo("http://test.host/some/path", { status: ":found" });
    await assertRaise([Assertion], {}, () => {
      assertRedirectedTo("http://test.host/some/path", { status: ":moved_permanently" });
    });
    await assertRaise([Assertion], {}, () => {
      assertRedirectedTo(
        "http://test.host/some/path",
        { status: ":moved_permanently" },
        "Custom message",
      );
    });

    await tc.process("redirectPermanently");
    assertRedirectedTo("http://test.host/some/path", { status: ":moved_permanently" });
    await assertRaise([Assertion], {}, () => {
      assertRedirectedTo("http://test.host/some/path", { status: ":found" });
    });
    await assertRaise([Assertion], {}, () => {
      assertRedirectedTo("http://test.host/some/path", { status: ":found" }, "Custom message");
    });
  });

  it("redirected to with nested controller", async () => {
    tc.controller = new Admin.InnerModuleController();
    await tc.get("redirectToAbsoluteController");
    assertRedirectedTo({ controller: "/content" });

    await tc.get("redirectToFellowController");
    assertRedirectedTo({ controller: "admin/user" });
  });

  it("assert response uses exception message", async () => {
    tc.controller = new AssertResponseWithUnexpectedErrorController();
    const e = await assertRaise([RuntimeError], {}, () => tc.get("index"));
    tc.assertResponse(":success");
    assertIncludes("FAIL", e.message);
  });

  it("assert response failure response with no exception", async () => {
    tc.controller = new AssertResponseWithUnexpectedErrorController();
    await tc.get("show");
    tc.assertResponse(500);
    assertEqual("Boom", tc.response.body);
  });

  it("assert in body", async () => {
    await tc.post("raiseExceptionOnGet");
    tc.assertInBody("request method: POST");
    tc.assertNotInBody("request method: GET");
  });
});

describe("ActionPackHeaderTest", () => {
  let tc: TestCase;
  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    tc.controller = new ActionPackAssertionsController();
    await tc.beforeSetup();
  });

  it("rendering xml sets content type", async () => {
    await tc.process("helloXmlWorld");
    assertEqual("application/xml; charset=utf-8", tc.response.headers.get("Content-Type"));
  });

  it("rendering xml respects content type", async () => {
    await tc.process("helloXmlWorldPdf");
    assertEqual("application/pdf; charset=utf-8", tc.response.headers.get("Content-Type"));
  });

  it("rendering xml respects content type when set in the header", async () => {
    await tc.process("helloXmlWorldPdfHeader");
    assertEqual("application/pdf; charset=utf-8", tc.response.headers.get("Content-Type"));
  });

  it("render text with custom content type", async () => {
    await tc.get("renderTextWithCustomContentType");
    assertEqual("application/rss+xml; charset=utf-8", tc.response.getHeader("Content-Type"));
  });
});
