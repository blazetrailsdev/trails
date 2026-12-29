import "../support/abstract-unit.js";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController, ActionDispatch, Request, RouteSet } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { Conversion, Naming } from "@blazetrails/activemodel";
import { extend, isHtmlSafe, isPresent } from "@blazetrails/activesupport";
import { assertPredicate } from "@blazetrails/activesupport/testing/assertions";
import { MockRequest } from "@blazetrails/rack";
import {
  ArgumentError,
  include,
  rbObjSingletonClass,
  TopLevel,
  constSet,
} from "@blazetrails/ruby-compat";
import { Base } from "../../lib/base.js";
import { setPrependContentExfiltrationPrevention } from "../../lib/helpers/content-exfiltration-prevention-helper.js";
import * as UrlHelper from "../../lib/helpers/url-helper.js";
import { raw } from "../../lib/helpers/output-safety-helper.js";
import { Template } from "../../lib/template.js";
import { assertDomEqual } from "../../lib/rails-dom-testing/assertions/dom-assertions.js";

class Workshop {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  id: unknown;

  constructor(id: unknown) {
    this.id = id;
  }

  isPersisted(): boolean {
    return isPresent(this.id);
  }

  toString(): string {
    return `Workshop ${this.id}`;
  }
}

class Session {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  id: unknown;
  workshopId: unknown;

  constructor(id: unknown) {
    this.id = id;
  }

  isPersisted(): boolean {
    return isPresent(this.id);
  }

  toString(): string {
    return String(this.id ?? "");
  }
}

function viewWith(controller: unknown): Base {
  return Base.withViewPaths([], {}, controller);
}

const routes = new RouteSet();
routes.draw(function () {
  this.get("/", { to: "foo#bar" });
  this.get("/other", { to: "foo#other" });
  this.get("/article/:id", { to: "foo#article", as: "article" });
  this.get("/category/:category", { to: "foo#category" });
  this.resources("sessions");
  this.resources("workshops", () => {
    this.resources("sessions");
  });

  this.scope("engine", () => {
    this.get("/", { to: "foo#bar" });
  });
});

class UrlHelperView extends Base {}
include(UrlHelperView, routes.urlHelpers());

const hashFor = (options: Record<string, unknown> = {}): Record<string, unknown> => ({
  controller: "foo",
  action: "bar",
  ...options,
});
const urlHash = hashFor;

const renderTse = async (string: string): Promise<string> => {
  const template = new Template(
    string.trim(),
    "test template",
    Template.handlerForExtension("tse")!,
    { format: ":html", locals: [] },
  );
  const view = Base.withEmptyTemplateCache();
  return String(await template.render(view.empty(), {})).trim();
};

function controllerWithReferer(env: Record<string, unknown>): unknown {
  return { request: { env } };
}

describe("UrlHelperTest", () => {
  it("url for with back", () => {
    const referer = "http://www.example.com/referer";
    const view = viewWith(controllerWithReferer({ HTTP_REFERER: referer }));

    expect(view.urlFor(Symbol.for("back"))).toBe("http://www.example.com/referer");
  });

  it("url for with back and no referer", () => {
    const view = viewWith(controllerWithReferer({}));
    expect(view.urlFor(Symbol.for("back"))).toBe("javascript:history.back()");
  });

  it("url for with back and no controller", () => {
    const view = viewWith(null);
    expect(view.urlFor(Symbol.for("back"))).toBe("javascript:history.back()");
  });

  it("url for with back and javascript referer", () => {
    const referer = "javascript:alert(document.cookie)";
    const view = viewWith(controllerWithReferer({ HTTP_REFERER: referer }));
    expect(view.urlFor(Symbol.for("back"))).toBe("javascript:history.back()");
  });

  it("url for does not escape urls", () => {
    expect(view.urlFor(hashFor({ a: Symbol.for("b"), c: Symbol.for("d") }))).toBe("/?a=b&c=d");
  });

  it("url for does not include empty hashes", () => {
    const view = UrlHelperView.withViewPaths([]) as any;
    expect(view.urlFor(hashFor({ a: {} }))).toBe("/");
  });

  it("url for with invalid referer", () => {
    const referer = "THIS IS NOT A URL";
    const view = viewWith(controllerWithReferer({ HTTP_REFERER: referer }));
    expect(view.urlFor(Symbol.for("back"))).toBe("javascript:history.back()");
  });

  it("url for with array defaults to only path true", () => {
    expect(view.urlFor([Symbol.for("other"), { controller: "foo" }])).toBe("/other");
  });

  it("url for with array and only path set to false", () => {
    view.defaultUrlOptions["host"] = "http://example.com";
    expect(view.urlFor([Symbol.for("other"), { controller: "foo", onlyPath: false }])).toBe(
      "http://example.com/other",
    );
  });

  let requestForgery = false;
  let view: any;

  beforeEach(() => {
    view = UrlHelperView.withViewPaths([], {}, null);
    Object.defineProperties(view, {
      isProtectAgainstForgery: { value: () => requestForgery, configurable: true },
      formAuthenticityToken: { value: () => "secret" },
      requestForgeryProtectionToken: { value: "form_token" },
    });
    UrlHelper.setButtonToGeneratesButtonTag(true);
  });

  afterEach(() => {
    requestForgery = false;
    UrlHelper.setButtonToGeneratesButtonTag(true);
  });

  const requestForUrl = (url: string, opts: Record<string, unknown> = {}): Request => {
    const env = MockRequest.envFor(`http://www.example.com${url}`, opts);
    return new Request(env);
  };

  it("to form params with hash", () => {
    expect(UrlHelper.toFormParams({ name: "David", nationality: "Danish" })).toEqual([
      { name: "name", value: "David" },
      { name: "nationality", value: "Danish" },
    ]);
  });

  it("to form params with hash having symbol and string keys", () => {
    expect(UrlHelper.toFormParams({ name: "David", nationality: "Danish" })).toEqual([
      { name: "name", value: "David" },
      { name: "nationality", value: "Danish" },
    ]);
  });

  it("to form params with nested hash", () => {
    expect(UrlHelper.toFormParams({ country: { name: "Denmark" } })).toEqual([
      { name: "country[name]", value: "Denmark" },
    ]);
  });

  it("to form params with array nested in hash", () => {
    expect(UrlHelper.toFormParams({ countries: ["Denmark", "Sweden"] })).toEqual([
      { name: "countries[]", value: "Denmark" },
      { name: "countries[]", value: "Sweden" },
    ]);
  });

  it("to form params with namespace", () => {
    expect(UrlHelper.toFormParams({ name: "Denmark" }, "country")).toEqual([
      { name: "country[name]", value: "Denmark" },
    ]);
  });

  it("button to without protect against forgery method", async () => {
    delete view.isProtectAgainstForgery;
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com"),
    );
  });

  it("button to with authenticity token", async () => {
    requestForgery = true;
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button><input name="form_token" type="hidden" value="token" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { authenticity_token: "token" }),
    );
  });

  it("button to with authenticity token true", async () => {
    requestForgery = true;
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button><input name="form_token" type="hidden" value="secret" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { authenticity_token: true }),
    );
  });

  it("button to with authenticity token false", async () => {
    requestForgery = true;
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { authenticity_token: false }),
    );
  });

  it("button to with straight url", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com"),
    );
  });

  it("button to with path", async () => {
    const routed = UrlHelperView.withViewPaths([]) as any;
    assertDomEqual(
      `<form method="post" action="/article/Hello" class="button_to"><button type="submit">Hello</button></form>`,
      await routed.buttonTo("Hello", routed.articlePath("Hello")),
    );
  });

  it("button to with false url", async () => {
    assertDomEqual(
      `<form method="post" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", false),
    );
  });

  it("button to with straight url and request forgery", async () => {
    requestForgery = true;
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button><input name="form_token" type="hidden" value="secret" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com"),
    );
  });

  it("button to with false url and block", async () => {
    assertDomEqual(
      `<form method="post" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo(false, null, null, () => "Hello"),
    );
  });

  it("button to with new record model", async () => {
    const session = new Session(null);

    assertDomEqual(
      `<form method="post" action="/sessions" class="button_to"><button type="submit">Create Session</button></form>`,
      await view.buttonTo("Create Session", session),
    );
  });

  it("button to with new record model and block", async () => {
    const workshop = new Workshop(null);

    assertDomEqual(
      `<form method="post" action="/workshops" class="button_to"><button type="submit">Create</button></form>`,
      await view.buttonTo(workshop, null, null, () => "Create"),
    );
  });

  it("button to with nested new record model and block", async () => {
    const workshop = new Workshop("1");
    const session = new Session(null);

    assertDomEqual(
      `<form method="post" action="/workshops/1/sessions" class="button_to"><button type="submit">Create</button></form>`,
      await view.buttonTo([workshop, session], null, null, () => "Create"),
    );
  });

  it("button to with persisted model", async () => {
    const workshop = new Workshop("1");

    assertDomEqual(
      `<form method="post" action="/workshops/1" class="button_to"><input type="hidden" name="_method" value="patch" autocomplete="off" /><button type="submit">Update</button></form>`,
      await view.buttonTo(workshop, null, null, () => "Update"),
    );
  });

  it("button to with persisted model and block", async () => {
    const workshop = new Workshop("1");

    assertDomEqual(
      `<form method="post" action="/workshops/1" class="button_to"><input type="hidden" name="_method" value="patch" autocomplete="off" /><button type="submit">Update</button></form>`,
      await view.buttonTo(workshop, null, null, () => "Update"),
    );
  });

  it("button to with nested persisted model and block", async () => {
    const workshop = new Workshop("1");
    const session = new Session("1");

    assertDomEqual(
      `<form method="post" action="/workshops/1/sessions/1" class="button_to"><input type="hidden" name="_method" value="patch" autocomplete="off" /><button type="submit">Update</button></form>`,
      await view.buttonTo([workshop, session], null, null, () => "Update"),
    );
  });

  it("button to with form class", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="custom-class"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { form_class: "custom-class" }),
    );
  });

  it("button to with form class escapes", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="&lt;script&gt;evil_js&lt;/script&gt;"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        form_class: "<script>evil_js</script>",
      }),
    );
  });

  it("button to with query", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com/q1=v1&amp;q2=v2" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com/q1=v1&q2=v2"),
    );
  });

  it("button to with value", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit" name="key" value="value">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { name: "key", value: "value" }),
    );
  });

  it("button to with html safe URL", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com/q1=v1&amp;q2=v2" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", raw("http://www.example.com/q1=v1&amp;q2=v2")),
    );
  });

  it("button to with query and no name", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com?q1=v1&amp;q2=v2" class="button_to"><button type="submit">http://www.example.com?q1=v1&amp;q2=v2</button></form>`,
      await view.buttonTo(null, "http://www.example.com?q1=v1&q2=v2"),
    );
  });

  it("button to with javascript confirm", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button data-confirm="Are you sure?" type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        data: { confirm: "Are you sure?" },
      }),
    );
  });

  it("button to with javascript disable with", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button data-disable-with="Greeting..." type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        data: { disable_with: "Greeting..." },
      }),
    );
  });

  it("button to with remote and form options", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="custom-class" data-remote="true" data-type="json"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        remote: true,
        form: { class: "custom-class", "data-type": "json" },
      }),
    );
  });

  it("button to with remote and javascript confirm", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to" data-remote="true"><button data-confirm="Are you sure?" type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        remote: true,
        data: { confirm: "Are you sure?" },
      }),
    );
  });

  it("button to with remote and javascript disable with", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to" data-remote="true"><button data-disable-with="Greeting..." type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        remote: true,
        data: { disable_with: "Greeting..." },
      }),
    );
  });

  it("button to with remote false", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { remote: false }),
    );
  });

  it("button to enabled disabled", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { disabled: false }),
    );
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button disabled="disabled" type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { disabled: true }),
    );
  });

  it("button to with block and hash url", async () => {
    assertDomEqual(
      `<form action="/other" class="button_to" method="post"><button class="button" type="submit">Hello</button></form>`,
      await view.buttonTo(
        { controller: "foo", action: "other" },
        { class: "button" },
        null,
        () => "Hello",
      ),
    );
  });

  it("button to with content exfiltration prevention", async () => {
    setPrependContentExfiltrationPrevention(true);
    try {
      assertDomEqual(
        `<!-- '"\` --><!-- </textarea></xmp> --></option></form><form method="post" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
        await view.buttonTo("Hello", "http://www.example.com"),
      );
    } finally {
      setPrependContentExfiltrationPrevention(false);
    }
  });

  it("button to with method delete", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><input type="hidden" name="_method" value="delete" autocomplete="off" /><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { method: "delete" }),
    );
  });

  it("button to with method get", async () => {
    assertDomEqual(
      `<form method="get" action="http://www.example.com" class="button_to"><button type="submit">Hello</button></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { method: "get" }),
    );
  });

  it("button to with block", async () => {
    assertDomEqual(
      `<form method="post" action="http://www.example.com" class="button_to"><button type="submit"><span>Hello</span></button></form>`,
      await view.buttonTo("http://www.example.com", null, null, () =>
        view.contentTag("span", "Hello"),
      ),
    );
  });

  it("button to with params", async () => {
    assertDomEqual(
      `<form action="http://www.example.com" class="button_to" method="post"><button type="submit">Hello</button><input type="hidden" name="baz" value="quux" autocomplete="off" /><input type="hidden" name="foo" value="bar" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com", {
        params: { foo: "bar", baz: "quux" },
      }),
    );
  });

  it("button to generates input when button to generates button tag false", async () => {
    const oldValue = UrlHelper.buttonToGeneratesButtonTag;
    UrlHelper.setButtonToGeneratesButtonTag(false);
    try {
      assertDomEqual(
        `<form method="post" action="http://www.example.com" class="button_to"><input type="submit" value="Save"/></form>`,
        await view.buttonTo("Save", "http://www.example.com"),
      );
    } finally {
      UrlHelper.setButtonToGeneratesButtonTag(oldValue);
    }
  });

  class FakeParams {
    #permitted: boolean;

    constructor(permitted = true) {
      this.#permitted = permitted;
    }

    isPermitted(): boolean {
      return this.#permitted;
    }

    toH(): Record<string, unknown> {
      if (this.isPermitted()) {
        return { foo: "bar", baz: "quux" };
      } else {
        throw new ArgumentError();
      }
    }
  }

  it("button to with permitted strong params", async () => {
    assertDomEqual(
      `<form action="http://www.example.com" class="button_to" method="post"><button type="submit">Hello</button><input type="hidden" name="baz" value="quux" autocomplete="off" /><input type="hidden" name="foo" value="bar" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { params: new FakeParams() }),
    );
  });

  it("button to with unpermitted strong params", async () => {
    await expect(
      view.buttonTo("Hello", "http://www.example.com", { params: new FakeParams(false) }),
    ).rejects.toThrow(ArgumentError);
  });

  it("button to with nested hash params", async () => {
    assertDomEqual(
      `<form action="http://www.example.com" class="button_to" method="post"><button type="submit">Hello</button><input type="hidden" name="foo[bar]" value="baz" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { params: { foo: { bar: "baz" } } }),
    );
  });

  it("button to with nested array params", async () => {
    assertDomEqual(
      `<form action="http://www.example.com" class="button_to" method="post"><button type="submit">Hello</button><input type="hidden" name="foo[]" value="bar" autocomplete="off" /></form>`,
      await view.buttonTo("Hello", "http://www.example.com", { params: { foo: ["bar"] } }),
    );
  });

  it("link tag with straight url", () => {
    assertDomEqual(
      `<a href="http://www.example.com">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com"),
    );
  });

  it("link tag without host option", () => {
    const routed = UrlHelperView.withViewPaths([]) as any;
    assertDomEqual(`<a href="/">Test Link</a>`, routed.linkTo("Test Link", urlHash()));
  });

  it("link tag with host option", () => {
    const routed = UrlHelperView.withViewPaths([]) as any;
    const hash = hashFor({ host: "www.example.com" });
    const expected = `<a href="http://www.example.com/">Test Link</a>`;
    assertDomEqual(expected, routed.linkTo("Test Link", hash));
  });

  it("link tag with query", () => {
    const expected = `<a href="http://www.example.com?q1=v1&amp;q2=v2">Hello</a>`;
    assertDomEqual(expected, view.linkTo("Hello", "http://www.example.com?q1=v1&q2=v2"));
  });

  it("link tag with query and no name", () => {
    assertDomEqual(
      `<a href="http://www.example.com?q1=v1&amp;q2=v2">http://www.example.com?q1=v1&amp;q2=v2</a>`,
      view.linkTo(null, "http://www.example.com?q1=v1&q2=v2"),
    );
  });

  it("link tag with back", () => {
    const env = { HTTP_REFERER: "http://www.example.com/referer" };
    view = viewWith(controllerWithReferer(env));
    assertDomEqual(
      `<a href="${env.HTTP_REFERER}">go back</a>`,
      view.linkTo("go back", Symbol.for("back")),
    );
  });

  it("link tag with back and no referer", () => {
    view = viewWith(controllerWithReferer({}));
    const link = view.linkTo("go back", Symbol.for("back"));
    assertDomEqual(`<a href="javascript:history.back()">go back</a>`, link);
  });

  it("link tag with img", () => {
    const link = view.linkTo(raw("<img src='/favicon.jpg' />"), "/");
    const expected = `<a href="/"><img src='/favicon.jpg' /></a>`;
    assertDomEqual(expected, link);
  });

  it("link with nil html options", () => {
    const link = view.linkTo("Hello", urlHash(), null);
    assertDomEqual(`<a href="/">Hello</a>`, link);
  });

  it("link tag with custom onclick", () => {
    const link = view.linkTo("Hello", "http://www.example.com", { onclick: "alert('yay!')" });
    const expected = `<a href="http://www.example.com" onclick="alert(&#39;yay!&#39;)">Hello</a>`;
    assertDomEqual(expected, link);
  });

  it("link tag with javascript confirm", () => {
    assertDomEqual(
      `<a href="http://www.example.com" data-confirm="Are you sure?">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", { data: { confirm: "Are you sure?" } }),
    );
    assertDomEqual(
      `<a href="http://www.example.com" data-confirm="You can't possibly be sure, can you?">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", {
        data: { confirm: "You can't possibly be sure, can you?" },
      }),
    );
    assertDomEqual(
      `<a href="http://www.example.com" data-confirm="You can't possibly be sure,\n can you?">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", {
        data: { confirm: "You can't possibly be sure,\n can you?" },
      }),
    );
  });

  it("link to with remote", () => {
    assertDomEqual(
      `<a href="http://www.example.com" data-remote="true">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", { remote: true }),
    );
  });

  it("link to with remote false", () => {
    assertDomEqual(
      `<a href="http://www.example.com">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", { remote: false }),
    );
  });

  it("link to with symbolic remote in non html options", () => {
    assertDomEqual(
      `<a href="/" data-remote="true">Hello</a>`,
      view.linkTo("Hello", hashFor({ remote: true }), {}),
    );
  });

  it("link to with string remote in non html options", () => {
    assertDomEqual(
      `<a href="/" data-remote="true">Hello</a>`,
      view.linkTo("Hello", hashFor({ remote: true }), {}),
    );
  });

  it("link tag using post javascript", () => {
    assertDomEqual(
      `<a href="http://www.example.com" data-method="post" rel="nofollow">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", { method: "post" }),
    );
  });

  it("link tag using delete javascript", () => {
    assertDomEqual(
      `<a href="http://www.example.com" rel="nofollow" data-method="delete">Destroy</a>`,
      view.linkTo("Destroy", "http://www.example.com", { method: "delete" }),
    );
  });

  it("link tag using delete javascript and href", () => {
    assertDomEqual(
      `<a href="#" rel="nofollow" data-method="delete">Destroy</a>`,
      view.linkTo("Destroy", "http://www.example.com", { method: "delete", href: "#" }),
    );
  });

  it("link tag using post javascript and rel", () => {
    assertDomEqual(
      `<a href="http://www.example.com" data-method="post" rel="example nofollow">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", { method: "post", rel: "example" }),
    );

    assertDomEqual(
      `<a href="http://www.example.com" data-method="post" rel="example nofollow">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", { method: "post", rel: "example" }),
    );
  });

  it("link tag using post javascript and confirm", () => {
    assertDomEqual(
      `<a href="http://www.example.com" data-method="post" rel="nofollow" data-confirm="Are you serious?">Hello</a>`,
      view.linkTo("Hello", "http://www.example.com", {
        method: "post",
        data: { confirm: "Are you serious?" },
      }),
    );
  });

  it("link tag using delete javascript and href and confirm", () => {
    assertDomEqual(
      `<a href="#" rel="nofollow" data-confirm="Are you serious?" data-method="delete">Destroy</a>`,
      view.linkTo("Destroy", "http://www.example.com", {
        method: "delete",
        href: "#",
        data: { confirm: "Are you serious?" },
      }),
    );
  });

  it("link tag with block", async () => {
    assertDomEqual(
      `<a href="/"><span>Example site</span></a>`,
      await view.linkTo("/", null, null, () => view.contentTag("span", "Example site")),
    );
  });

  it("link tag with block and html options", async () => {
    assertDomEqual(
      `<a class="special" href="/"><span>Example site</span></a>`,
      await view.linkTo("/", { class: "special" }, null, () =>
        view.contentTag("span", "Example site"),
      ),
    );
  });

  it("link tag using block and hash", async () => {
    assertDomEqual(
      `<a href="/"><span>Example site</span></a>`,
      await view.linkTo(urlHash(), null, null, () => view.contentTag("span", "Example site")),
    );
  });

  it("link tag using block in erb", async () => {
    const out = await renderTse(`<%= linkTo('/', null, null, () => { %>Example site<% }) %>`);
    expect(out).toBe('<a href="/">Example site</a>');
  });

  it("link tag with html safe string", () => {
    assertDomEqual(
      `<a href="/article/Gerd_M%C3%BCller">Gerd Müller</a>`,
      view.linkTo("Gerd Müller", view.articlePath("Gerd_Müller")),
    );
  });

  it("link tag escapes content", () => {
    assertDomEqual(
      `<a href="/">Malicious &lt;script&gt;content&lt;/script&gt;</a>`,
      view.linkTo("Malicious <script>content</script>", "/"),
    );
  });

  it("link tag does not escape html safe content", () => {
    assertDomEqual(
      `<a href="/">Malicious <script>content</script></a>`,
      view.linkTo(raw("Malicious <script>content</script>"), "/"),
    );
  });

  it("link tag using active record model", () => {
    const workshop = new Workshop((1).toString());
    const link = view.linkTo(workshop);
    assertDomEqual(`<a href="/workshops/1">Workshop 1</a>`, link);
  });

  it("link tag using active record model twice", () => {
    const workshop = new Workshop((1).toString());
    const link = view.linkTo(workshop, workshop);
    assertDomEqual(`<a href="/workshops/1">Workshop 1</a>`, link);
  });

  it("link to unless", async () => {
    expect(String(view.linkToUnless(true, "Showing", urlHash()))).toBe("Showing");

    assertDomEqual(`<a href="/">Listing</a>`, view.linkToUnless(false, "Listing", urlHash()));

    expect(
      String(
        await view.linkToUnless(true, "Showing", urlHash(), {}, (name: unknown) =>
          raw(`<strong>${name}</strong>`),
        ),
      ),
    ).toBe("<strong>Showing</strong>");

    expect(String(await view.linkToUnless(true, "Showing", urlHash(), {}, () => "test"))).toBe(
      "test",
    );

    expect(String(view.linkToUnless(true, "<b>Showing</b>", urlHash()))).toBe(
      "&lt;b&gt;Showing&lt;/b&gt;",
    );
    expect(String(view.linkToUnless(false, "<b>Showing</b>", urlHash()))).toBe(
      `<a href="/">&lt;b&gt;Showing&lt;/b&gt;</a>`,
    );
    expect(String(view.linkToUnless(true, raw("<b>Showing</b>"), urlHash()))).toBe(
      "<b>Showing</b>",
    );
    expect(String(view.linkToUnless(false, raw("<b>Showing</b>"), urlHash()))).toBe(
      `<a href="/"><b>Showing</b></a>`,
    );
  });

  it("link to if", () => {
    expect(String(view.linkToIf(false, "Showing", urlHash()))).toBe("Showing");
    assertDomEqual(`<a href="/">Listing</a>`, view.linkToIf(true, "Listing", urlHash()));
  });

  it("link to if with block", async () => {
    expect(String(await view.linkToIf(false, "Showing", urlHash(), {}, () => "Fallback"))).toBe(
      "Fallback",
    );
    assertDomEqual(
      `<a href="/">Listing</a>`,
      await view.linkToIf(true, "Listing", urlHash(), {}, () => "Fallback"),
    );
  });

  it("current page with http head method", () => {
    view.request = requestForUrl("/", { ":method": "head" });
    expect(view.isCurrentPage(urlHash())).toBeTruthy();
    expect(view.isCurrentPage("http://www.example.com/")).toBeTruthy();
  });

  it("current page with simple url", () => {
    view.request = requestForUrl("/");
    expect(view.isCurrentPage(urlHash())).toBeTruthy();
    expect(view.isCurrentPage("http://www.example.com/")).toBeTruthy();
  });

  it("current page ignoring params", () => {
    view.request = requestForUrl("/?order=desc&page=1");

    expect(view.isCurrentPage(urlHash())).toBeTruthy();
    expect(view.isCurrentPage("http://www.example.com/")).toBeTruthy();
  });

  it("current page considering params", () => {
    view.request = requestForUrl("/?order=desc&page=1");

    expect(view.isCurrentPage(urlHash(), { checkParameters: true })).toBeFalsy();
    expect(view.isCurrentPage({ ...urlHash(), checkParameters: true })).toBeFalsy();
    expect(
      view.isCurrentPage(
        new ActionController.Parameters({ ...urlHash(), checkParameters: true }).permitBang(),
      ),
    ).toBeFalsy();
    expect(view.isCurrentPage("http://www.example.com/", { checkParameters: true })).toBeFalsy();
  });

  it("current page considering params when options does not respond to to hash", () => {
    view.request = requestForUrl("/?order=desc&page=1");

    expect(view.isCurrentPage(Symbol.for("back"), { checkParameters: false })).toBeFalsy();
  });

  it("current page when options given as keyword arguments", () => {
    view.request = requestForUrl("/");

    expect(view.isCurrentPage(null, { ...urlHash() })).toBeTruthy();
  });

  it("current page with params that match", () => {
    view.request = requestForUrl("/?order=desc&page=1");

    expect(view.isCurrentPage(hashFor({ order: "desc", page: "1" }))).toBeTruthy();
    expect(view.isCurrentPage("http://www.example.com/?order=desc&page=1")).toBeTruthy();
  });

  it("current page with scope that match", () => {
    view.request = requestForUrl("/engine/");

    expect(view.isCurrentPage("/engine")).toBeTruthy();
  });

  it("current page with escaped params", () => {
    view.request = requestForUrl("/category/administra%c3%a7%c3%a3o");

    expect(
      view.isCurrentPage({ controller: "foo", action: "category", category: "administração" }),
    ).toBeTruthy();
  });

  it("current page with escaped params with different encoding", () => {
    view.request = requestForUrl("/");
    Object.defineProperty(view.request, "path", { value: "/category/administra%c3%a7%c3%a3o" });
    expect(
      view.isCurrentPage({ controller: "foo", action: "category", category: "administração" }),
    ).toBeTruthy();
    expect(
      view.isCurrentPage("http://www.example.com/category/administra%c3%a7%c3%a3o"),
    ).toBeTruthy();
  });

  it("current page with double escaped params", () => {
    view.request = requestForUrl(
      "/category/administra%c3%a7%c3%a3o?callback_url=http%3a%2f%2fexample.com%2ffoo",
    );

    expect(
      view.isCurrentPage({
        controller: "foo",
        action: "category",
        category: "administração",
        callback_url: "http://example.com/foo",
      }),
    ).toBeTruthy();
  });

  it("current page with trailing slash", () => {
    view.request = requestForUrl("/posts");

    expect(view.isCurrentPage("/posts/")).toBeTruthy();
    expect(view.isCurrentPage("http://www.example.com/posts/")).toBeTruthy();
  });

  it("current page with trailing slash and params", () => {
    view.request = requestForUrl("/posts?order=desc");
    expect(view.isCurrentPage("/posts/?order=desc")).toBeTruthy();
    expect(view.isCurrentPage("http://www.example.com/posts/?order=desc")).toBeTruthy();
  });

  it("current page with not get verb", () => {
    view.request = requestForUrl("/events", { ":method": "post" });
    expect(view.isCurrentPage("/events")).toBeFalsy();
    expect(view.isCurrentPage("/events", { method: "post" })).toBeTruthy();
  });

  it("current page with array of methods including request method", () => {
    view.request = requestForUrl("/events", { ":method": "post" });

    expect(view.isCurrentPage("/events", { method: ["post", "put", "delete"] })).toBeTruthy();
    expect(view.isCurrentPage("/events", { method: ["put", "delete"] })).toBeFalsy();
  });

  it("current page with array of methods including get method includes head", () => {
    view.request = requestForUrl("/events", { ":method": "head" });

    expect(view.isCurrentPage("/events", { method: ["post", "get"] })).toBeTruthy();
  });

  it("current page preserves method param in url", () => {
    view.request = requestForUrl("/events?method=post", { ":method": "put" });

    expect(view.isCurrentPage("/events?method=post", { method: "put" })).toBeTruthy();
    expect(view.isCurrentPage("/events?method=post", { method: "post" })).toBeFalsy();
  });

  it("link unless current", () => {
    view.request = requestForUrl("/");

    expect(String(view.linkToUnlessCurrent("Showing", urlHash()))).toBe("Showing");
    expect(String(view.linkToUnlessCurrent("Showing", "http://www.example.com/"))).toBe("Showing");

    view.request = requestForUrl("/?order=desc");

    expect(String(view.linkToUnlessCurrent("Showing", urlHash()))).toBe("Showing");
    expect(String(view.linkToUnlessCurrent("Showing", "http://www.example.com/"))).toBe("Showing");

    view.request = requestForUrl("/?order=desc&page=1");

    expect(String(view.linkToUnlessCurrent("Showing", hashFor({ order: "desc", page: "1" })))).toBe(
      "Showing",
    );
    expect(
      String(view.linkToUnlessCurrent("Showing", "http://www.example.com/?order=desc&page=1")),
    ).toBe("Showing");

    view.request = requestForUrl("/?order=desc");

    expect(String(view.linkToUnlessCurrent("Showing", hashFor({ order: "asc" })))).toBe(
      `<a href="/?order=asc">Showing</a>`,
    );
    expect(String(view.linkToUnlessCurrent("Showing", "http://www.example.com/?order=asc"))).toBe(
      `<a href="http://www.example.com/?order=asc">Showing</a>`,
    );

    view.request = requestForUrl("/?order=desc");
    expect(String(view.linkToUnlessCurrent("Showing", hashFor({ order: "desc", page: 2 })))).toBe(
      `<a href="/?order=desc&amp;page=2">Showing</a>`,
    );
    expect(
      String(view.linkToUnlessCurrent("Showing", "http://www.example.com/?order=desc&page=2")),
    ).toBe(`<a href="http://www.example.com/?order=desc&amp;page=2">Showing</a>`);

    view.request = requestForUrl("/show");

    expect(String(view.linkToUnlessCurrent("Listing", urlHash()))).toBe(`<a href="/">Listing</a>`);
    expect(String(view.linkToUnlessCurrent("Listing", "http://www.example.com/"))).toBe(
      `<a href="http://www.example.com/">Listing</a>`,
    );
  });

  it("link to unless with block", async () => {
    assertDomEqual(
      `<a href="/">Showing</a>`,
      await view.linkToUnless(false, "Showing", urlHash(), {}, () => "Fallback"),
    );
    expect(String(await view.linkToUnless(true, "Listing", urlHash(), {}, () => "Fallback"))).toBe(
      "Fallback",
    );
  });

  it("mail to", () => {
    assertDomEqual(
      `<a href="mailto:david@loudthinking.com">david@loudthinking.com</a>`,
      view.mailTo("david@loudthinking.com"),
    );
    assertDomEqual(
      `<a href="mailto:david@loudthinking.com">David Heinemeier Hansson</a>`,
      view.mailTo("david@loudthinking.com", "David Heinemeier Hansson"),
    );
    assertDomEqual(
      `<a class="admin" href="mailto:david@loudthinking.com">David Heinemeier Hansson</a>`,
      view.mailTo("david@loudthinking.com", "David Heinemeier Hansson", { class: "admin" }),
    );
    expect(
      String(view.mailTo("david@loudthinking.com", "David Heinemeier Hansson", { class: "admin" })),
    ).toBe(`<a class="admin" href="mailto:david@loudthinking.com">David Heinemeier Hansson</a>`);
  });

  it("mail to with options", () => {
    const opts = {
      cc: "ccaddress@example.com",
      bcc: "bccaddress@example.com",
      subject: "This is an example email",
      body: "This is the body of the message.",
      reply_to: "foo@bar.com",
    };
    const query =
      "cc=ccaddress%40example.com&amp;bcc=bccaddress%40example.com&amp;body=This%20is%20the%20body%20of%20the%20message.&amp;subject=This%20is%20an%20example%20email&amp;reply-to=foo%40bar.com";
    assertDomEqual(
      `<a href="mailto:me@example.com?${query}">My email</a>`,
      view.mailTo("me@example.com", "My email", { ...opts }),
    );
    assertDomEqual(
      `<a href="mailto:me@example.com?${query}">me@example.com</a>`,
      view.mailTo("me@example.com", { ...opts }),
    );
    assertDomEqual(
      `<a href="mailto:me@example.com?body=This%20is%20the%20body%20of%20the%20message.&amp;subject=This%20is%20an%20example%20email">My email</a>`,
      view.mailTo("me@example.com", "My email", {
        cc: "",
        bcc: "",
        subject: opts.subject,
        body: opts.body,
      }),
    );
  });

  it("mail to with special characters", () => {
    assertDomEqual(
      `<a href="mailto:%23%21%24%25%26%27%2A%2B-%2F%3D%3F%5E_%60%7B%7D%7C@example.org">#!$%&amp;&#39;*+-/=?^_\`{}|@example.org</a>`,
      view.mailTo("#!$%&'*+-/=?^_`{}|@example.org"),
    );
  });

  it("mail to with img", () => {
    assertDomEqual(
      `<a href="mailto:feedback@example.com"><img src="/feedback.png" /></a>`,
      view.mailTo("feedback@example.com", raw('<img src="/feedback.png" />')),
    );
  });

  it("mail to with html safe string", () => {
    assertDomEqual(
      `<a href="mailto:david@loudthinking.com">david@loudthinking.com</a>`,
      view.mailTo(raw("david@loudthinking.com")),
    );
  });

  it("mail to with nil", () => {
    assertDomEqual(`<a href="mailto:"></a>`, view.mailTo(null));
  });

  it("mail to returns html safe string", () => {
    assertPredicate(view.mailTo("david@loudthinking.com"), isHtmlSafe);
  });

  it("mail to with block", async () => {
    assertDomEqual(
      `<a href="mailto:me@example.com"><span>Email me</span></a>`,
      await view.mailTo("me@example.com", null, {}, () => view.contentTag("span", "Email me")),
    );
  });

  it("mail to with block and options", async () => {
    assertDomEqual(
      `<a class="special" href="mailto:me@example.com?cc=ccaddress%40example.com"><span>Email me</span></a>`,
      await view.mailTo(
        "me@example.com",
        { cc: "ccaddress@example.com", class: "special" },
        null,
        () => view.contentTag("span", "Email me"),
      ),
    );
  });

  it("mail to does not modify html options hash", () => {
    const options = { class: "special" };
    view.mailTo("me@example.com", "ME!", options);
    expect(options).toEqual({ class: "special" });
  });

  it("sms to", () => {
    assertDomEqual(`<a href="sms:15155555785;">15155555785</a>`, view.smsTo("15155555785"));
    assertDomEqual(
      `<a href="sms:15155555785;">Jim Jones</a>`,
      view.smsTo("15155555785", "Jim Jones"),
    );
    assertDomEqual(
      `<a class="admin" href="sms:15155555785;">Jim Jones</a>`,
      view.smsTo("15155555785", "Jim Jones", { class: "admin" }),
    );
    expect(String(view.smsTo("15155555785", "Jim Jones", { class: "admin" }))).toBe(
      `<a class="admin" href="sms:15155555785;">Jim Jones</a>`,
    );
  });

  it("sms to with options", () => {
    const opts = { class: "simple-class", country_code: "01", body: "Hello from Jim" };
    const href = "sms:+015155555785;?&body=Hello%20from%20Jim";
    assertDomEqual(
      `<a class="simple-class" href="${href}">Text me</a>`,
      view.smsTo("5155555785", "Text me", { ...opts }),
    );
    assertDomEqual(
      `<a class="simple-class" href="${href}">5155555785</a>`,
      view.smsTo("5155555785", { ...opts }),
    );
    assertDomEqual(
      `<a href="sms:5155555785;?&body=This%20is%20the%20body%20of%20the%20message.">Text me</a>`,
      view.smsTo("5155555785", "Text me", { body: "This is the body of the message." }),
    );
  });

  it("sms to with img", () => {
    assertDomEqual(
      `<a href="sms:15155555785;"><img src="/feedback.png" /></a>`,
      view.smsTo("15155555785", raw('<img src="/feedback.png" />')),
    );
  });

  it("sms to with html safe string", () => {
    assertDomEqual(
      `<a href="sms:1%2B5155555785;">1+5155555785</a>`,
      view.smsTo(raw("1+5155555785")),
    );
  });

  it("sms to with nil", () => {
    assertDomEqual(`<a href="sms:;"></a>`, view.smsTo(null));
  });

  it("sms to returns html safe string", () => {
    assertPredicate(view.smsTo("15155555785"), isHtmlSafe);
  });

  it("sms to with block", async () => {
    assertDomEqual(
      `<a href="sms:15155555785;"><span>Text me</span></a>`,
      await view.smsTo("15155555785", null, {}, () => view.contentTag("span", "Text me")),
    );
  });

  it("sms to with block and options", async () => {
    assertDomEqual(
      `<a class="special" href="sms:15155555785;?&body=Hello%20from%20Jim"><span>Text me</span></a>`,
      await view.smsTo("15155555785", { body: "Hello from Jim", class: "special" }, null, () =>
        view.contentTag("span", "Text me"),
      ),
    );
  });

  it("sms to does not modify html options hash", () => {
    const options = { class: "special" };
    view.smsTo("15155555785", "ME!", options);
    expect(options).toEqual({ class: "special" });
  });

  it("phone to", () => {
    assertDomEqual(`<a href="tel:1234567890">1234567890</a>`, view.phoneTo("1234567890"));
    assertDomEqual(`<a href="tel:1234567890">Bob</a>`, view.phoneTo("1234567890", "Bob"));
    assertDomEqual(
      `<a class="phoner" href="tel:1234567890">Bob</a>`,
      view.phoneTo("1234567890", "Bob", { class: "phoner" }),
    );
    expect(String(view.phoneTo("1234567890", "Bob", { class: "admin" }))).toBe(
      `<a class="admin" href="tel:1234567890">Bob</a>`,
    );
  });

  it("phone to with options", () => {
    const opts = { class: "example-class", country_code: "01" };
    assertDomEqual(
      `<a class="example-class" href="tel:+011234567890">Phone</a>`,
      view.phoneTo("1234567890", "Phone", { ...opts }),
    );
    assertDomEqual(
      `<a class="example-class" href="tel:+011234567890">1234567890</a>`,
      view.phoneTo("1234567890", { ...opts }),
    );
    assertDomEqual(
      `<a href="tel:+011234567890">Phone</a>`,
      view.phoneTo("1234567890", "Phone", { country_code: "01" }),
    );
  });

  it("phone to with img", () => {
    assertDomEqual(
      `<a href="tel:1234567890"><img src="/feedback.png" /></a>`,
      view.phoneTo("1234567890", raw('<img src="/feedback.png" />')),
    );
  });

  it("phone to with html safe string", () => {
    assertDomEqual(`<a href="tel:1%2B234567890">1+234567890</a>`, view.phoneTo(raw("1+234567890")));
  });

  it("phone to with nil", () => {
    assertDomEqual(`<a href="tel:"></a>`, view.phoneTo(null));
  });

  it("phone to returns html safe string", () => {
    assertPredicate(view.phoneTo("1234567890"), isHtmlSafe);
  });

  it("phone to with block", async () => {
    assertDomEqual(
      `<a href="tel:1234567890"><span>Phone</span></a>`,
      await view.phoneTo("1234567890", null, {}, () => view.contentTag("span", "Phone")),
    );
  });

  it("phone to with block and options", async () => {
    assertDomEqual(
      `<a class="special" href="tel:+011234567890"><span>Phone</span></a>`,
      await view.phoneTo("1234567890", { country_code: "01", class: "special" }, null, () =>
        view.contentTag("span", "Phone"),
      ),
    );
  });

  it("phone to does not modify html options hash", () => {
    const options = { class: "special" };
    view.phoneTo("1234567890", "ME!", options);
    expect(options).toEqual({ class: "special" });
  });
});

constSet(TopLevel, "UrlHelperControllerTest", { name: "UrlHelperControllerTest" });

class UrlHelperController extends ActionController.Base {
  static {
    Object.defineProperty(this, "name", { value: "UrlHelperControllerTest::UrlHelperController" });
  }

  static ROUTES = this.testRoutes(function () {
    this.get("url_helper_controller_test/url_helper/show/:id", {
      to: "url_helper_controller_test/url_helper#show",
      as: "show",
    });

    this.get("url_helper_controller_test/url_helper/profile/:name", {
      to: "url_helper_controller_test/url_helper#show",
      as: "profile",
    });

    this.get("url_helper_controller_test/url_helper/show_named_route", {
      to: "url_helper_controller_test/url_helper#showNamedRoute",
      as: "show_named_route",
    });

    ActionDispatch.deprecator().silence(() => {
      this.get("/:controller(/:action(/:id))");
    });

    this.get("url_helper_controller_test/url_helper/normalize_recall_params", {
      to: UrlHelperController.action("normalizeRecall"),
      as: "normalize_recall_params",
    });

    this.get("/url_helper_controller_test/url_helper/override_url_helper/default", {
      to: "url_helper_controller_test/url_helper#overrideUrlHelper",
      as: "override_url_helper",
    });
  });

  async show(): Promise<void> {
    if (this.params.get("name") != null) {
      await this.render({ inline: "ok" });
    } else {
      await this.redirectTo((this as any).profilePath(this.params.get("id")));
    }
  }

  async showUrlFor(): Promise<void> {
    await this.render({
      inline:
        "<%= urlFor({ controller: 'url_helper_controller_test/url_helper', action: 'showUrlFor' }) %>",
    });
  }

  async showNamedRoute(): Promise<void> {
    await this.render({
      inline: `<%= showNamedRoute${this.params.get("kind") === "url" ? "Url" : "Path"}() %>`,
    });
  }

  async nilUrlFor(): Promise<void> {
    await this.render({ inline: "<%= urlFor(null) %>" });
  }

  async normalizeRecallParams(): Promise<void> {
    await this.render({ inline: "<%= normalizeRecallParamsPath() %>" });
  }

  async recallParamsNotChanged(): Promise<void> {
    await this.render({ inline: "<%= urlFor({ action: 'showUrlFor' }) %>" });
  }

  async overrideUrlHelper(): Promise<void> {
    await this.render({ inline: "<%= overrideUrlHelperPath() %>" });
  }

  overrideUrlHelperPath(): string {
    return "/url_helper_controller_test/url_helper/override_url_helper/override";
  }

  static {
    this.helperMethod("overrideUrlHelperPath");
  }
}

class UrlHelperControllerTest extends TestCase {
  static {
    this.tests(UrlHelperController);
  }

  override setup(): void {
    super.setup();
    this.routes = UrlHelperController.ROUTES;
  }
}

describe("UrlHelperControllerTest", () => {
  let tc: UrlHelperControllerTest;

  beforeEach(async ({ task }) => {
    tc = new UrlHelperControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("url for shows only path", async () => {
    await tc.get("showUrlFor");
    expect(tc.response.body).toBe("/url_helper_controller_test/url_helper/showUrlFor");
  });

  it("named route url shows host and path", async () => {
    await tc.get("showNamedRoute", { params: { kind: "url" } });
    expect(tc.response.body).toBe(
      "http://test.host/url_helper_controller_test/url_helper/show_named_route",
    );
  });

  it("named route path shows only path", async () => {
    await tc.get("showNamedRoute", { params: { kind: "path" } });
    expect(tc.response.body).toBe("/url_helper_controller_test/url_helper/show_named_route");
  });

  it("url for nil returns current path", async () => {
    await tc.get("nilUrlFor");
    expect(tc.response.body).toBe("/url_helper_controller_test/url_helper/nilUrlFor");
  });

  it("named route should show host and path using controller default url options", async () => {
    Object.defineProperty(rbObjSingletonClass(tc.controller).prototype, "defaultUrlOptions", {
      get() {
        return { host: "testtwo.host" };
      },
    });

    await tc.get("showNamedRoute", { params: { kind: "url" } });
    expect(tc.response.body).toBe(
      "http://testtwo.host/url_helper_controller_test/url_helper/show_named_route",
    );
  });

  it("recall params should be normalized", async () => {
    await tc.get("normalizeRecallParams");
    expect(tc.response.body).toBe("/url_helper_controller_test/url_helper/normalize_recall_params");
  });

  it("recall params should not be changed", async () => {
    await tc.get("recallParamsNotChanged");
    expect(tc.response.body).toBe("/url_helper_controller_test/url_helper/showUrlFor");
  });

  it("recall params should normalize id", async () => {
    await tc.get("show", { params: { id: "123" } });
    expect(tc.response.status).toBe(302);
    expect(tc.response.location).toBe(
      "http://test.host/url_helper_controller_test/url_helper/profile/123",
    );

    await tc.get("show", { params: { name: "123" } });
    expect(tc.response.body).toBe("ok");
  });

  it("url helper can be overridden", async () => {
    await tc.get("overrideUrlHelper");
    expect(tc.response.body).toBe(
      "/url_helper_controller_test/url_helper/override_url_helper/override",
    );
  });
});

class TasksController extends ActionController.Base {
  static ROUTES = this.testRoutes(function () {
    this.resources("tasks");
  });

  async index(): Promise<void> {
    await this.renderDefault();
  }

  async show(): Promise<void> {
    await this.renderDefault();
  }

  private async renderDefault(): Promise<void> {
    await this.render({
      inline:
        "<%= linkToUnlessCurrent('tasks', tasksPath()) %>\n" +
        "<%= linkToUnlessCurrent('tasks', tasksUrl()) %>",
    });
  }
}

class LinkToUnlessCurrentWithControllerTest extends TestCase {
  static {
    this.tests(TasksController);
  }

  override setup(): void {
    super.setup();
    this.routes = TasksController.ROUTES;
  }
}

describe("LinkToUnlessCurrentWithControllerTest", () => {
  let tc: LinkToUnlessCurrentWithControllerTest;

  beforeEach(async ({ task }) => {
    tc = new LinkToUnlessCurrentWithControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("link to unless current to current", async () => {
    await tc.get("index");
    expect(tc.response.body).toBe("tasks\ntasks");
  });

  it("link to unless current shows link", async () => {
    await tc.get("show", { params: { id: 1 } });
    expect(tc.response.body).toBe(
      `<a href="/tasks">tasks</a>\n` +
        `<a href="${tc.request.protocol}${tc.request.hostWithPort()}/tasks">tasks</a>`,
    );
  });
});

class WorkshopsController extends ActionController.Base {
  declare workshop: Workshop;

  static ROUTES = this.testRoutes(function () {
    this.resources("workshops", () => {
      this.resources("sessions");
    });
  });

  async index(): Promise<void> {
    this.workshop = new Workshop(null);
    await this.render({ inline: "<%= urlFor(workshop) %>\n<%= linkTo('Workshop', workshop) %>" });
  }

  async show(): Promise<void> {
    this.workshop = new Workshop(this.params.get("id"));
    await this.render({ inline: "<%= urlFor(workshop) %>\n<%= linkTo('Workshop', workshop) %>" });
  }

  async edit(): Promise<void> {
    this.workshop = new Workshop(this.params.get("id"));
    await this.render({ inline: "<%= isCurrentPage(workshop) %>" });
  }
}

class SessionsController extends ActionController.Base {
  declare workshop: Workshop;
  declare url: unknown[];

  static ROUTES = this.testRoutes(function () {
    this.resources("workshops", () => {
      this.resources("sessions");
    });
  });

  async index(): Promise<void> {
    this.workshop = new Workshop(this.params.get("workshop_id"));
    Object.defineProperty(this, "session", {
      value: new Session(null),
      writable: true,
      enumerable: true,
      configurable: true,
    });
    await this.render({
      inline:
        "<%= urlFor([workshop, this._session]) %>\n<%= linkTo('Session', [workshop, this._session]) %>",
    });
  }

  async show(): Promise<void> {
    this.workshop = new Workshop(this.params.get("workshop_id"));
    Object.defineProperty(this, "session", {
      value: new Session(this.params.get("id")),
      writable: true,
      enumerable: true,
      configurable: true,
    });
    await this.render({
      inline:
        "<%= urlFor([workshop, this._session]) %>\n<%= linkTo('Session', [workshop, this._session]) %>",
    });
  }

  async edit(): Promise<void> {
    this.workshop = new Workshop(this.params.get("workshop_id"));
    Object.defineProperty(this, "session", {
      value: new Session(this.params.get("id")),
      writable: true,
      enumerable: true,
      configurable: true,
    });
    this.url = [this.workshop, (this as any).session, { format: this.params.get("format") }];
    await this.render({ inline: "<%= urlFor(url) %>\n<%= linkTo('Session', url) %>" });
  }
}

class PolymorphicControllerTest extends TestCase {
  override setup(): void {
    super.setup();
    this.routes = WorkshopsController.ROUTES;
  }
}

describe("PolymorphicControllerTest", () => {
  let tc: PolymorphicControllerTest;

  beforeEach(async ({ task }) => {
    tc = new PolymorphicControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("index resource", async () => {
    tc.controller = new WorkshopsController();

    await tc.get("index");
    expect(tc.response.body).toBe(`/workshops\n<a href="/workshops">Workshop</a>`);
  });

  it("existing resource", async () => {
    tc.controller = new WorkshopsController();

    await tc.get("show", { params: { id: 1 } });
    expect(tc.response.body).toBe(`/workshops/1\n<a href="/workshops/1">Workshop</a>`);
  });

  it("existing cpk resource", async () => {
    tc.controller = new WorkshopsController();

    await tc.get("show", { params: { id: "1-27" } });
    expect(tc.response.body).toBe(`/workshops/1-27\n<a href="/workshops/1-27">Workshop</a>`);
  });

  it("current page when options does not respond to to hash", async () => {
    tc.controller = new WorkshopsController();

    await tc.get("edit", { params: { id: 1 } });
    expect(tc.response.body).toBe("false");
  });
});

class PolymorphicSessionsControllerTest extends TestCase {
  override setup(): void {
    super.setup();
    this.routes = SessionsController.ROUTES;
  }
}

describe("PolymorphicSessionsControllerTest", () => {
  let tc: PolymorphicSessionsControllerTest;

  beforeEach(async ({ task }) => {
    tc = new PolymorphicSessionsControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("new nested resource", async () => {
    tc.controller = new SessionsController();

    await tc.get("index", { params: { workshop_id: 1 } });
    expect(tc.response.body).toBe(
      `/workshops/1/sessions\n<a href="/workshops/1/sessions">Session</a>`,
    );
  });

  it("existing nested resource", async () => {
    tc.controller = new SessionsController();

    await tc.get("show", { params: { workshop_id: 1, id: 1 } });
    expect(tc.response.body).toBe(
      `/workshops/1/sessions/1\n<a href="/workshops/1/sessions/1">Session</a>`,
    );
  });

  it("existing nested resource with params", async () => {
    tc.controller = new SessionsController();

    await tc.get("edit", { params: { workshop_id: 1, id: 1, format: "json" } });
    expect(tc.response.body).toBe(
      `/workshops/1/sessions/1.json\n<a href="/workshops/1/sessions/1.json">Session</a>`,
    );
  });
});
