import { beforeEach, describe, it } from "vitest";
import { Conversion, Naming } from "@blazetrails/activemodel";
import {
  extend,
  include,
  isPresent,
  Notifications,
  type NotificationEvent,
} from "@blazetrails/activesupport";
import {
  assert,
  assertEmpty,
  assertEqual,
  assertKindOf,
  assertMatch,
  assertRaise,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjSingletonClass, TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import "../../support/abstract-unit.js";
import { Base } from "../../../lib/action-controller/base.js";
import { ActionControllerError } from "../../../lib/action-controller/metal/exceptions.js";
import {
  UnsafeRedirectError,
  type ActionOnRedirect,
} from "../../../lib/action-controller/metal/redirecting.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { MockLogger } from "@blazetrails/activesupport/log-subscriber/test-helper";
import { assertNotification } from "@blazetrails/activesupport/testing/notification-assertions";
import {
  Parameters,
  UnfilteredParameters,
} from "../../../lib/action-controller/metal/strong-parameters.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";
import { deprecator } from "../../../lib/action-dispatch/deprecator.js";
import type { ToModel } from "../../../lib/action-dispatch/routing/polymorphic-routes.js";
import type { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";

class Workshop {
  declare toModel: ToModel["toModel"];

  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  static OUT_OF_SCOPE_BLOCK = function (this: unknown): string {
    if (!(this instanceof RedirectController)) {
      throw new Error("Not executed in controller's context");
    }
    return this.request.originalUrl;
  };

  constructor(public id: number | null) {}

  isPersisted(): boolean {
    return isPresent(this.id);
  }

  toString(): string {
    return String(this.id ?? "");
  }
}

class RedirectController extends Base {
  declare url: string;

  override get status(): number {
    throw new RuntimeError("Should not be called!");
  }
  override set status(value: number | string) {
    super.status = value;
  }
  override get location(): string | undefined {
    throw new RuntimeError("Should not be called!");
  }
  override set location(value: string) {
    super.location = value;
  }

  async simpleRedirect() {
    await this.redirectTo({ action: "hello_world" });
  }

  async redirectWithStatus() {
    await this.redirectTo({ action: "hello_world", status: 301 });
  }

  async redirectWithStatusHash() {
    await this.redirectTo({ action: "hello_world" }, { status: 301 });
  }

  async redirectWithProtocol() {
    await this.redirectTo({ action: "hello_world", protocol: "https" });
  }

  async urlRedirectWithStatus() {
    await this.redirectTo("http://www.example.com", { status: ":moved_permanently" });
  }

  async urlRedirectWithStatusHash() {
    await this.redirectTo("http://www.example.com", { status: 301 });
  }

  async relativeUrlRedirectWithStatus() {
    await this.redirectTo("/things/stuff", { status: ":found" });
  }

  async relativeUrlRedirectWithStatusHash() {
    await this.redirectTo("/things/stuff", { status: 301 });
  }

  async redirectBackWithStatus() {
    await this.redirectBackOrTo("/things/stuff", { status: 307 });
  }

  async redirectBackWithStatusAndFallbackLocationToAnotherHost() {
    await this.redirectBackOrTo("http://www.rubyonrails.org/", { status: 307 });
  }

  async safeRedirectBackWithStatus() {
    await this.redirectBackOrTo("/things/stuff", { status: 307, allowOtherHost: false });
  }

  async safeRedirectBackWithStatusAndFallbackLocationToAnotherHost() {
    await this.redirectBackOrTo("http://www.rubyonrails.org/", {
      status: 307,
      allowOtherHost: false,
    });
  }

  async safeRedirectToRoot() {
    await this.redirectTo(this.urlFrom("/"));
  }

  async unsafeRedirect() {
    await this.redirectTo("http://www.rubyonrails.org/");
  }

  async unsafeRedirectBack() {
    await this.redirectBackOrTo("http://www.rubyonrails.org/");
  }

  async unsafeRedirectMalformed() {
    await this.redirectTo("http:///www.rubyonrails.org/");
  }

  async unsafeRedirectProtocolRelativeDoubleSlash() {
    await this.redirectTo("//www.rubyonrails.org/");
  }

  async unsafeRedirectProtocolRelativeTripleSlash() {
    await this.redirectTo("///www.rubyonrails.org/");
  }

  async unsafeRedirectWithIllegalHttpHeaderValueCharacter() {
    await this.redirectTo("javascript:alert(document.domain)\b", { allowOtherHost: true });
  }

  async onlyPathRedirect() {
    await this.redirectTo({ action: "other_host", onlyPath: true });
  }

  async safeRedirectWithFallback() {
    await this.redirectTo(this.urlFrom(this.params.get("redirect_url") as string) || "/fallback");
  }

  async redirectBackWithExplicitFallbackKwarg() {
    await this.redirectBack({ fallbackLocation: "/things/stuff", status: 307 });
  }

  async hostRedirect() {
    await this.redirectTo({ action: "other_host", onlyPath: false, host: "other.test.host" });
  }

  async moduleRedirect() {
    await this.redirectTo({ controller: "module_test/module_redirect", action: "hello_world" });
  }

  async redirectToUrl() {
    await this.redirectTo("http://www.rubyonrails.org/");
  }

  async redirectToUrlWithStringlike() {
    const stringlike = {};

    Object.assign(rbObjSingletonClass(stringlike).prototype, {
      toStr() {
        return "http://www.rubyonrails.org/";
      },
    });

    await this.redirectTo(stringlike);
  }

  async redirectToUrlWithUnescapedQueryString() {
    await this.redirectTo("http://example.com/query?status=new");
  }

  async redirectToUrlWithComplexScheme() {
    await this.redirectTo("x-test+scheme.complex:redirect");
  }

  async redirectToUrlWithNetworkPathReference() {
    await this.redirectTo("//www.rubyonrails.org/");
  }

  async redirectToPathRelativeUrl() {
    await this.redirectTo("example.com");
  }

  async redirectToPathRelativeUrlStartingWithAnAt() {
    await this.redirectTo("@example.com");
  }

  async redirectToQueryStringUrl() {
    await this.redirectTo("?foo=bar");
  }

  async redirectToExistingRecord() {
    await this.redirectTo(new Workshop(5));
  }

  async redirectToNewRecord() {
    await this.redirectTo(new Workshop(null));
  }

  async redirectToNil() {
    await this.redirectTo(null);
  }

  async redirectToPolymorphic() {
    await this.redirectTo([Symbol.for("internal"), new Workshop(5)]);
  }

  async redirectToPolymorphicStringArgs() {
    await this.redirectTo(["internal", new Workshop(5)]);
  }

  async redirectToParams() {
    await this.redirectTo(
      new Parameters({ status: 200, protocol: "javascript", f: "%0Aeval(name)" }),
    );
  }

  async redirectToWithBlock() {
    await this.redirectTo(() => "http://www.rubyonrails.org/");
  }

  async redirectToWithBlockAndAssigns() {
    this.url = "http://www.rubyonrails.org/";
    await this.redirectTo(function (this: RedirectController) {
      return this.url;
    });
  }

  async redirectToWithBlockAndOptions() {
    await this.redirectTo(() => ({ action: "hello_world" }));
  }

  async redirectToOutOfScopeBlock() {
    await this.redirectTo(Workshop.OUT_OF_SCOPE_BLOCK);
  }

  async redirectWithHeaderBreak() {
    await this.redirectTo("/lol\r\nwat");
  }

  async redirectWithNullBytes() {
    await this.redirectTo("\0/lol\r\nwat");
  }

  async redirectToExternalWithRescue() {
    try {
      await this.redirectTo("http://www.rubyonrails.org/", { allowOtherHost: false });
    } catch (e) {
      if (!(e instanceof UnsafeRedirectError)) throw e;
      await this.render({ plain: "caught error" });
    }
  }

  rescueErrors(e: unknown) {
    throw e;
  }

  protected dashboardUrl(id: unknown, message: unknown) {
    return this.urlFor({ action: "dashboard", params: { id, message } });
  }
}

async function withLogger(block: (logger: MockLogger) => Promise<void>): Promise<void> {
  const logger = new MockLogger();
  const oldLogger = Base.logger;
  Base.logger = logger as unknown as typeof Base.logger;
  try {
    await block(logger);
  } finally {
    Base.logger = oldLogger;
  }
}

function assertLogged(pattern: RegExp, logger: MockLogger): void {
  assert(
    logger.logged(":warn").some((msg) => pattern.test(msg)),
    `Expected to find log matching ${rbInspect(pattern)} in: ${rbInspect(logger.logged(":warn"))}`,
  );
}

function assertNotLogged(pattern: RegExp, logger: MockLogger): void {
  assert(
    !logger.logged(":warn").some((msg) => pattern.test(msg)),
    `Expected not to find log matching ${rbInspect(pattern)} in: ${rbInspect(logger.logged(":warn"))}`,
  );
}

async function withPathRelativeRedirect(
  action: ActionOnRedirect,
  block: () => Promise<void>,
): Promise<void> {
  const oldConfig = Base.actionOnPathRelativeRedirect;
  Base.actionOnPathRelativeRedirect = action;
  try {
    await block();
  } finally {
    Base.actionOnPathRelativeRedirect = oldConfig;
  }
}

async function withRaiseOnOpenRedirects(block: () => Promise<void>): Promise<void> {
  const oldRaiseOnOpenRedirects = Base.raiseOnOpenRedirects;
  Base.raiseOnOpenRedirects = true;
  try {
    await block();
  } finally {
    Base.raiseOnOpenRedirects = oldRaiseOnOpenRedirects;
  }
}

async function withActionOnOpenRedirect(
  action: ActionOnRedirect,
  block: () => Promise<void>,
): Promise<void> {
  const oldAction = Base.actionOnOpenRedirect;
  Base.actionOnOpenRedirect = action;
  try {
    await block();
  } finally {
    Base.actionOnOpenRedirect = oldAction;
  }
}

async function withAllowedRedirectHosts(
  { hosts }: { hosts: string[] },
  block: () => Promise<void>,
): Promise<void> {
  const oldAllowedRedirectHosts = Base.allowedRedirectHosts;
  Base.allowedRedirectHosts = hosts;
  try {
    await block();
  } finally {
    Base.allowedRedirectHosts = oldAllowedRedirectHosts;
  }
}

describe("RedirectTest", () => {
  class RedirectTest extends TestCase {
    static {
      this.tests(RedirectController);
    }
  }

  let tc: RedirectTest;
  const assertResponse = (type: number | string): void => tc.assertResponse(type);
  const assertRedirectedTo: OmitThisParameter<TestCase["assertRedirectedTo"]> = (...args) =>
    tc.assertRedirectedTo(...args);

  beforeEach(async ({ task }) => {
    tc = new RedirectTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("simple redirect", async () => {
    await tc.get("simpleRedirect");
    assertResponse(":redirect");
    assertEqual("http://test.host/redirect/hello_world", tc.redirectToUrl());
  });

  it("redirect with header break", async () => {
    await tc.get("redirectWithHeaderBreak");
    assertResponse(":redirect");
    assertEqual("http://test.host/lolwat", tc.redirectToUrl());
  });

  it("redirect with null bytes", async () => {
    await tc.get("redirectWithNullBytes");
    assertResponse(":redirect");
    assertEqual("http://test.host/lolwat", tc.redirectToUrl());
  });

  it("redirect with no status", async () => {
    await tc.get("simpleRedirect");
    assertResponse(302);
    assertEqual("http://test.host/redirect/hello_world", tc.redirectToUrl());
  });

  it("redirect with status", async () => {
    await tc.get("redirectWithStatus");
    assertResponse(301);
    assertEqual("http://test.host/redirect/hello_world", tc.redirectToUrl());
  });

  it("redirect with status hash", async () => {
    await tc.get("redirectWithStatusHash");
    assertResponse(301);
    assertEqual("http://test.host/redirect/hello_world", tc.redirectToUrl());
  });

  it("redirect with protocol", async () => {
    await tc.get("redirectWithProtocol");
    assertResponse(302);
    assertEqual("https://test.host/redirect/hello_world", tc.redirectToUrl());
  });

  it("url redirect with status", async () => {
    await tc.get("urlRedirectWithStatus");
    assertResponse(301);
    assertEqual("http://www.example.com", tc.redirectToUrl());
  });

  it("url redirect with status hash", async () => {
    await tc.get("urlRedirectWithStatusHash");
    assertResponse(301);
    assertEqual("http://www.example.com", tc.redirectToUrl());
  });

  it("relative url redirect with status", async () => {
    await tc.get("relativeUrlRedirectWithStatus");
    assertResponse(302);
    assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
  });

  it("relative url redirect with status hash", async () => {
    await tc.get("relativeUrlRedirectWithStatusHash");
    assertResponse(301);
    assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
  });

  it("relative url redirect host with port", async () => {
    tc.request.host = "test.host:1234";
    await tc.get("relativeUrlRedirectWithStatus");
    assertResponse(302);
    assertEqual("http://test.host:1234/things/stuff", tc.redirectToUrl());
  });

  it("simple redirect using options", async () => {
    await tc.get("hostRedirect");
    assertResponse(":redirect");
    assertRedirectedTo({ action: "other_host", onlyPath: false, host: "other.test.host" });
  });

  it("module redirect", async () => {
    await tc.get("moduleRedirect");
    assertResponse(":redirect");
    assertRedirectedTo("http://test.host/module_test/module_redirect/hello_world");
  });

  it("module redirect using options", async () => {
    await tc.get("moduleRedirect");
    assertResponse(":redirect");
    assertRedirectedTo({ controller: "module_test/module_redirect", action: "hello_world" });
  });

  it("redirect to url", async () => {
    await tc.get("redirectToUrl");
    assertResponse(":redirect");
    assertRedirectedTo("http://www.rubyonrails.org/");
  });

  it("redirect to url with stringlike", async () => {
    await tc.get("redirectToUrlWithStringlike");
    assertResponse(":redirect");
    assertRedirectedTo("http://www.rubyonrails.org/");
  });

  it("redirect to url with unescaped query string", async () => {
    await tc.get("redirectToUrlWithUnescapedQueryString");
    assertResponse(":redirect");
    assertRedirectedTo("http://example.com/query?status=new");
  });

  it("redirect to url with complex scheme", async () => {
    await tc.get("redirectToUrlWithComplexScheme");
    assertResponse(":redirect");
    assertEqual("x-test+scheme.complex:redirect", tc.redirectToUrl());
  });

  it("redirect to path relative url", async () => {
    await tc.get("redirectToPathRelativeUrl");
    assertResponse(":redirect");
    assertEqual("http://test.hostexample.com", tc.redirectToUrl());
  });

  it("redirect to url with path relative url starting with an at", async () => {
    await tc.get("redirectToPathRelativeUrlStartingWithAnAt");
    assertResponse(":redirect");
    assertEqual("http://test.host@example.com", tc.redirectToUrl());
  });

  it("redirect to query string url", async () => {
    await tc.get("redirectToQueryStringUrl");
    assertResponse(":redirect");
    assertEqual("http://test.host?foo=bar", tc.redirectToUrl());
  });

  it("redirect to url with network path reference", async () => {
    await tc.get("redirectToUrlWithNetworkPathReference");
    assertResponse(":redirect");
    assertEqual("//www.rubyonrails.org/", tc.redirectToUrl());
  });

  it("redirect back", async () => {
    const referer = "http://www.example.com/coming/from";
    tc.request.env["HTTP_REFERER"] = referer;

    await tc.get("redirectBackWithStatus");

    assertResponse(307);
    assertEqual(referer, tc.redirectToUrl());
  });

  it("redirect back with no referer", async () => {
    await tc.get("redirectBackWithStatus");

    assertResponse(307);
    assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
  });

  it("redirect back with no referer redirects to another host", async () => {
    await tc.get("redirectBackWithStatusAndFallbackLocationToAnotherHost");

    assertResponse(307);
    assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
  });

  it("safe redirect back from other host", async () => {
    tc.request.env["HTTP_REFERER"] = "http://another.host/coming/from";
    await tc.get("safeRedirectBackWithStatus");

    assertResponse(307);
    assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
  });

  it("safe redirect back from the same host", async () => {
    const referer = "http://test.host/coming/from";
    tc.request.env["HTTP_REFERER"] = referer;
    await tc.get("safeRedirectBackWithStatus");

    assertResponse(307);
    assertEqual(referer, tc.redirectToUrl());
  });

  it("safe redirect back with no referer", async () => {
    await tc.get("safeRedirectBackWithStatus");

    assertResponse(307);
    assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
  });

  it("safe redirect back with no referer redirects to another host", async () => {
    await tc.get("safeRedirectBackWithStatusAndFallbackLocationToAnotherHost");

    assertResponse(307);
    assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
  });

  it("safe redirect to root", async () => {
    await tc.get("safeRedirectToRoot");

    assertEqual("http://test.host/", tc.redirectToUrl());
  });

  it("redirect back with explicit fallback kwarg", async () => {
    const referer = "http://www.example.com/coming/from";
    tc.request.env["HTTP_REFERER"] = referer;

    await tc.get("redirectBackWithExplicitFallbackKwarg");

    assertResponse(307);
    assertEqual(referer, tc.redirectToUrl());
  });

  it("redirect to record", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.resources("workshops");

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      await tc.get("redirectToExistingRecord");
      assertEqual("http://test.host/workshops/5", tc.redirectToUrl());
      assertRedirectedTo(new Workshop(5));

      await tc.get("redirectToNewRecord");
      assertEqual("http://test.host/workshops", tc.redirectToUrl());
      assertRedirectedTo(new Workshop(null));
    });
  });

  it("polymorphic redirect", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.namespace("internal", () => {
          this.resources("workshops");
        });

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      await tc.get("redirectToPolymorphic");
      assertEqual("http://test.host/internal/workshops/5", tc.redirectToUrl());
      assertRedirectedTo([Symbol.for("internal"), new Workshop(5)]);
    });
  });

  it("polymorphic redirect with string args", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.namespace("internal", () => {
          this.resources("workshops");
        });

        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      const error = await assertRaises([ArgumentError], {}, async () => {
        await tc.get("redirectToPolymorphicStringArgs");
      });
      assertEqual("Please use symbols for polymorphic route arguments.", error.message);
    });
  });

  it("redirect to nil", async () => {
    const error = await assertRaise([ActionControllerError], {}, async () => {
      await tc.get("redirectToNil");
    });
    assertEqual("Cannot redirect to nil!", error.message);
  });

  it("redirect to params", async () => {
    const error = await assertRaise([UnfilteredParameters], {}, async () => {
      await tc.get("redirectToParams");
    });
    assertEqual("unable to convert unpermitted parameters to hash", error.message);
  });

  it("redirect to with block", async () => {
    await tc.get("redirectToWithBlock");
    assertResponse(":redirect");
    assertRedirectedTo("http://www.rubyonrails.org/");
  });

  it("redirect to with block and assigns", async () => {
    await tc.get("redirectToWithBlockAndAssigns");
    assertResponse(":redirect");
    assertRedirectedTo("http://www.rubyonrails.org/");
  });

  it("redirect to out of scope block", async () => {
    await tc.get("redirectToOutOfScopeBlock");
    assertResponse(":redirect");
    assertRedirectedTo("http://test.host/redirect/redirectToOutOfScopeBlock");
  });

  it("redirect to with block and accepted options", async () => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });

      await tc.get("redirectToWithBlockAndOptions");

      assertResponse(":redirect");
      assertRedirectedTo("http://test.host/redirect/hello_world");
    });
  });

  it("unsafe redirect", async () => {
    await withRaiseOnOpenRedirects(async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("unsafeRedirect");
      });

      assertEqual(
        'Unsafe redirect to "http://www.rubyonrails.org/", pass allow_other_host: true to redirect anyway.',
        error.message,
      );
    });
  });

  it("unsafe redirect back", async () => {
    await withRaiseOnOpenRedirects(async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("unsafeRedirectBack");
      });

      assertEqual(
        'Unsafe redirect to "http://www.rubyonrails.org/", pass allow_other_host: true to redirect anyway.',
        error.message,
      );
    });
  });

  it("unsafe redirect with malformed url", async () => {
    await withRaiseOnOpenRedirects(async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("unsafeRedirectMalformed");
      });

      assertEqual(
        'Unsafe redirect to "http:///www.rubyonrails.org/", pass allow_other_host: true to redirect anyway.',
        error.message,
      );
    });
  });

  it("unsafe redirect with protocol relative double slash url", async () => {
    await withRaiseOnOpenRedirects(async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("unsafeRedirectProtocolRelativeDoubleSlash");
      });

      assertEqual(
        'Unsafe redirect to "//www.rubyonrails.org/", pass allow_other_host: true to redirect anyway.',
        error.message,
      );
    });
  });

  it("unsafe redirect with protocol relative triple slash url", async () => {
    await withRaiseOnOpenRedirects(async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("unsafeRedirectProtocolRelativeTripleSlash");
      });

      assertEqual(
        'Unsafe redirect to "///www.rubyonrails.org/", pass allow_other_host: true to redirect anyway.',
        error.message,
      );
    });
  });

  it("unsafe redirect with illegal http header value character", async () => {
    await withRaiseOnOpenRedirects(async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("unsafeRedirectWithIllegalHttpHeaderValueCharacter");
      });

      const msg =
        "The redirect URL javascript:alert(document.domain)\b contains one or more illegal HTTP header field character. " +
        "Set of legal characters defined in https://datatracker.ietf.org/doc/html/rfc7230#section-3.2.6";

      assertEqual(msg, error.message);
    });
  });

  it("only path redirect", async () => {
    await withRaiseOnOpenRedirects(async () => {
      await tc.get("onlyPathRedirect");
      assertResponse(":redirect");
      assertRedirectedTo("/redirect/other_host");
    });
  });

  it("url from", async () => {
    await withRaiseOnOpenRedirects(async () => {
      await tc.get("safeRedirectWithFallback", {
        params: { redirect_url: "http://test.host/app" },
      });
      assertResponse(":redirect");
      assertRedirectedTo("http://test.host/app");
    });
  });

  it("url from fallback", async () => {
    await withRaiseOnOpenRedirects(async () => {
      await tc.get("safeRedirectWithFallback", {
        params: { redirect_url: "http://www.rubyonrails.org/" },
      });
      assertResponse(":redirect");
      assertRedirectedTo("http://test.host/fallback");

      await tc.get("safeRedirectWithFallback", { params: { redirect_url: "" } });
      assertResponse(":redirect");
      assertRedirectedTo("http://test.host/fallback");
    });
  });

  it("redirect to instrumentation", async () => {
    const notification = await assertNotification(
      "redirect_to.action_controller",
      { status: 302, location: "http://test.host/redirect/hello_world" },
      async () => {
        await tc.get("simpleRedirect");
      },
    );

    assertKindOf(Request, notification.payload.request);
  });

  it("redirect to external with rescue", async () => {
    await tc.get("redirectToExternalWithRescue");
    assertResponse(":ok");
  });

  it("redirect to path relative url with log", async () => {
    await withPathRelativeRedirect(":log", async () => {
      await withLogger(async (logger) => {
        await tc.get("redirectToPathRelativeUrl");
        assertResponse(":redirect");
        assertEqual("http://test.hostexample.com", tc.redirectToUrl());
        assertLogged(/Path relative URL redirect detected: "example.com"/, logger);
      });
    });
  });

  it("redirect to path relative url starting with an at with log", async () => {
    await withPathRelativeRedirect(":log", async () => {
      await withLogger(async (logger) => {
        await tc.get("redirectToPathRelativeUrlStartingWithAnAt");
        assertResponse(":redirect");
        assertEqual("http://test.host@example.com", tc.redirectToUrl());
        assertLogged(/Path relative URL redirect detected: "@example.com"/, logger);
      });
    });
  });

  it("redirect to path relative url starting with an at with notify", async () => {
    await withPathRelativeRedirect(":notify", async () => {
      const events: NotificationEvent[] = [];
      const subscriber = Notifications.subscribe(
        "unsafe_redirect.action_controller",
        (event: NotificationEvent) => {
          events.push(event);
        },
      );
      try {
        await tc.get("redirectToPathRelativeUrlStartingWithAnAt");

        assertResponse(":redirect");
        assertEqual("http://test.host@example.com", tc.redirectToUrl());

        assertEqual(1, events.length);
        const event = events[0];
        assertEqual("@example.com", event.payload.url);
        assertEqual('Path relative URL redirect detected: "@example.com"', event.payload.message);
        assertKindOf(Array, event.payload.stackTrace);
        assert(
          (event.payload.stackTrace as string[]).some((line) =>
            line.includes("redirectToPathRelativeUrlStartingWithAnAt"),
          ),
        );
      } finally {
        if (subscriber) Notifications.unsubscribe(subscriber);
      }
    });
  });

  it("redirect to path relative url with notify", async () => {
    await withPathRelativeRedirect(":notify", async () => {
      const events: NotificationEvent[] = [];
      const subscriber = Notifications.subscribe(
        "unsafe_redirect.action_controller",
        (event: NotificationEvent) => {
          events.push(event);
        },
      );
      try {
        await tc.get("redirectToPathRelativeUrl");

        assertResponse(":redirect");
        assertEqual("http://test.hostexample.com", tc.redirectToUrl());

        assertEqual(1, events.length);
        const event = events[0];
        assertEqual("example.com", event.payload.url);
        assertEqual('Path relative URL redirect detected: "example.com"', event.payload.message);
        assertKindOf(Array, event.payload.stackTrace);
        assert(
          (event.payload.stackTrace as string[]).some((line) =>
            line.includes("redirectToPathRelativeUrl"),
          ),
        );
      } finally {
        if (subscriber) Notifications.unsubscribe(subscriber);
      }
    });
  });

  it("redirect to path relative url with raise", async () => {
    await withPathRelativeRedirect(":raise", async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("redirectToPathRelativeUrl");
      });

      assertEqual('Path relative URL redirect detected: "example.com"', error.message);
    });
  });

  it("redirect to path relative url starting with an at with raise", async () => {
    await withPathRelativeRedirect(":raise", async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("redirectToPathRelativeUrlStartingWithAnAt");
      });

      assertEqual('Path relative URL redirect detected: "@example.com"', error.message);
    });
  });

  it("redirect to absolute url does not log", async () => {
    await withPathRelativeRedirect(":log", async () => {
      await withLogger(async (logger) => {
        await tc.get("redirectToUrl");
        assertResponse(":redirect");
        assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
        assertNotLogged(/Path relative URL redirect detected/, logger);
      });

      await withLogger(async (logger) => {
        await tc.get("relativeUrlRedirectWithStatus");
        assertResponse(":redirect");
        assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
        assertEmpty(logger.logged(":warn"));
      });
    });
  });

  it("redirect to absolute url does not notify", async () => {
    await withPathRelativeRedirect(":notify", async () => {
      const events: NotificationEvent[] = [];
      const subscriber = Notifications.subscribe(
        "unsafe_redirect.action_controller",
        (event: NotificationEvent) => {
          events.push(event);
        },
      );
      try {
        await tc.get("redirectToUrl");
        assertResponse(":redirect");
        assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
        assertEmpty(events);

        await tc.get("relativeUrlRedirectWithStatus");
        assertResponse(":redirect");
        assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
        assertEmpty(events);
      } finally {
        if (subscriber) Notifications.unsubscribe(subscriber);
      }
    });
  });

  it("redirect to absolute url does not raise", async () => {
    await withPathRelativeRedirect(":raise", async () => {
      await tc.get("redirectToUrl");
      assertResponse(":redirect");
      assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());

      await tc.get("relativeUrlRedirectWithStatus");
      assertResponse(":redirect");
      assertEqual("http://test.host/things/stuff", tc.redirectToUrl());

      await tc.get("redirectToUrlWithNetworkPathReference");
      assertResponse(":redirect");
      assertEqual("//www.rubyonrails.org/", tc.redirectToUrl());
    });
  });

  it("redirect to query string url does not trigger path relative warning with log", async () => {
    await withPathRelativeRedirect(":log", async () => {
      await withLogger(async (logger) => {
        await tc.get("redirectToQueryStringUrl");
        assertResponse(":redirect");
        assertEqual("http://test.host?foo=bar", tc.redirectToUrl());
        assertNotLogged(/Path relative URL redirect detected/, logger);
      });
    });
  });

  it("redirect to query string url does not trigger path relative warning with notify", async () => {
    await withPathRelativeRedirect(":notify", async () => {
      const events: NotificationEvent[] = [];
      const subscriber = Notifications.subscribe(
        "unsafe_redirect.action_controller",
        (event: NotificationEvent) => {
          events.push(event);
        },
      );
      try {
        await tc.get("redirectToQueryStringUrl");
        assertResponse(":redirect");
        assertEqual("http://test.host?foo=bar", tc.redirectToUrl());

        assertEmpty(
          events.filter((e) =>
            (e.payload.message as string | undefined)?.includes(
              "Path relative URL redirect detected",
            ),
          ),
        );
      } finally {
        if (subscriber) Notifications.unsubscribe(subscriber);
      }
    });
  });

  it("redirect to query string url does not trigger path relative warning with raise", async () => {
    await withPathRelativeRedirect(":raise", async () => {
      await tc.get("redirectToQueryStringUrl");
      assertResponse(":redirect");
      assertEqual("http://test.host?foo=bar", tc.redirectToUrl());
    });
  });

  it("redirect with allowed redirect hosts", async () => {
    await withRaiseOnOpenRedirects(async () => {
      await withAllowedRedirectHosts({ hosts: ["www.rubyonrails.org"] }, async () => {
        await tc.get("redirectToUrl");
        assertResponse(":redirect");
        assertRedirectedTo("http://www.rubyonrails.org/");
      });
    });
  });

  it("not redirect with allowed redirect hosts", async () => {
    await withRaiseOnOpenRedirects(async () => {
      await withAllowedRedirectHosts({ hosts: ["www.ruby-lang.org"] }, async () => {
        await assertRaise([UnsafeRedirectError], {}, async () => {
          await tc.get("redirectToUrl");
        });
      });
    });
  });

  it("redirect to external with action on open redirect log", async () => {
    await withActionOnOpenRedirect(":log", async () => {
      await withLogger(async (logger) => {
        await tc.get("redirectToUrl");
        assertResponse(":redirect");
        assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
        assertLogged(/Open redirect to "http:\/\/www.rubyonrails.org\/" detected/, logger);
      });
    });
  });

  it("redirect to external with action on open redirect notify", async () => {
    await withActionOnOpenRedirect(":notify", async () => {
      const events: NotificationEvent[] = [];
      const subscriber = Notifications.subscribe(
        "open_redirect.action_controller",
        (event: NotificationEvent) => {
          events.push(event);
        },
      );
      try {
        await tc.get("redirectToUrl");
        assertResponse(":redirect");
        assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());

        assertEqual(1, events.length);
        const event = events[0];
        assertEqual("http://www.rubyonrails.org/", event.payload.location);
        assertKindOf(Request, event.payload.request);
        assertKindOf(Array, event.payload.stackTrace);
      } finally {
        if (subscriber) Notifications.unsubscribe(subscriber);
      }
    });
  });

  it("redirect to external with action on open redirect raise", async () => {
    await withActionOnOpenRedirect(":raise", async () => {
      const error = await assertRaise([UnsafeRedirectError], {}, async () => {
        await tc.get("redirectToUrl");
      });
      assertEqual(
        'Unsafe redirect to "http://www.rubyonrails.org/", pass allow_other_host: true to redirect anyway.',
        error.message,
      );
    });
  });

  it("redirect to external with explicit allow other host false always raises", async () => {
    await withActionOnOpenRedirect(":log", async () => {
      await tc.get("redirectToExternalWithRescue");
      assertResponse(":ok");
      assertEqual("caught error", tc.response.body);
    });

    await withActionOnOpenRedirect(":notify", async () => {
      await tc.get("redirectToExternalWithRescue");
      assertResponse(":ok");
      assertEqual("caught error", tc.response.body);
    });

    await withActionOnOpenRedirect(":raise", async () => {
      await tc.get("redirectToExternalWithRescue");
      assertResponse(":ok");
      assertEqual("caught error", tc.response.body);
    });
  });

  it("redirect back with external referer and action on open redirect log", async () => {
    await withActionOnOpenRedirect(":log", async () => {
      tc.request.env["HTTP_REFERER"] = "http://www.rubyonrails.org/";
      await tc.get("redirectBackWithStatus");
      assertResponse(307);
      assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
    });
  });

  it("redirect back with external referer and action on open redirect notify", async () => {
    await withActionOnOpenRedirect(":notify", async () => {
      tc.request.env["HTTP_REFERER"] = "http://www.rubyonrails.org/";
      await tc.get("redirectBackWithStatus");
      assertResponse(307);
      assertEqual("http://www.rubyonrails.org/", tc.redirectToUrl());
    });
  });

  it("redirect back with external referer and action on open redirect raise", async () => {
    await withActionOnOpenRedirect(":raise", async () => {
      tc.request.env["HTTP_REFERER"] = "http://www.rubyonrails.org/";
      await tc.get("redirectBackWithStatus");
      assertResponse(307);
      assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
    });
  });

  it("redirect back with external referer and explicit allow other host false", async () => {
    await withActionOnOpenRedirect(":log", async () => {
      tc.request.env["HTTP_REFERER"] = "http://another.host/coming/from";
      await tc.get("safeRedirectBackWithStatus");
      assertResponse(307);
      assertEqual("http://test.host/things/stuff", tc.redirectToUrl());
    });
  });

  it("raise on open redirects overrides action on open redirect", async () => {
    await withActionOnOpenRedirect(":log", async () => {
      await withRaiseOnOpenRedirects(async () => {
        const error = await assertRaise([UnsafeRedirectError], {}, async () => {
          await tc.get("redirectToUrl");
        });
        assertMatch(/Unsafe redirect/, error.message);
      });
    });
  });

  it("action on open redirect does not affect internal redirects", async () => {
    await withActionOnOpenRedirect(":raise", async () => {
      await tc.get("simpleRedirect");
      assertResponse(":redirect");
      assertEqual("http://test.host/redirect/hello_world", tc.redirectToUrl());
    });
  });

  it("action on open redirect with allowed redirect hosts", async () => {
    await withActionOnOpenRedirect(":raise", async () => {
      await withAllowedRedirectHosts({ hosts: ["www.rubyonrails.org"] }, async () => {
        await tc.get("redirectToUrl");
        assertResponse(":redirect");
        assertRedirectedTo("http://www.rubyonrails.org/");
      });
    });
  });
});

const ModuleTest = {} as { ModuleRedirectController: typeof RedirectController };
constSet(TopLevel, "ModuleTest", ModuleTest);
constSet(
  ModuleTest,
  "ModuleRedirectController",
  class ModuleRedirectController extends RedirectController {
    override async moduleRedirect() {
      await this.redirectTo({ controller: "/redirect", action: "hello_world" });
    }
  },
);

describe("ModuleRedirectTest", () => {
  class ModuleRedirectTest extends TestCase {
    static {
      this.tests(ModuleTest.ModuleRedirectController);
    }
  }

  let tc: ModuleRedirectTest;
  const assertResponse = (type: number | string): void => tc.assertResponse(type);
  const assertRedirectedTo: OmitThisParameter<TestCase["assertRedirectedTo"]> = (...args) =>
    tc.assertRedirectedTo(...args);

  beforeEach(async ({ task }) => {
    tc = new ModuleRedirectTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("simple redirect", async () => {
    await tc.get("simpleRedirect");
    assertResponse(":redirect");
    assertEqual("http://test.host/module_test/module_redirect/hello_world", tc.redirectToUrl());
  });

  it("simple redirect using options", async () => {
    await tc.get("hostRedirect");
    assertResponse(":redirect");
    assertRedirectedTo({ action: "other_host", onlyPath: false, host: "other.test.host" });
  });

  it("module redirect", async () => {
    await tc.get("moduleRedirect");
    assertResponse(":redirect");
    assertEqual("http://test.host/redirect/hello_world", tc.redirectToUrl());
  });

  it("module redirect using options", async () => {
    await tc.get("moduleRedirect");
    assertResponse(":redirect");
    assertRedirectedTo({ controller: "/redirect", action: "hello_world" });
  });
});
