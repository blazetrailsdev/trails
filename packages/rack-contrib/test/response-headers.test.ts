/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors the `if Rack.release < "3"` arms of the spec */
import { Headers, Lint, MockRequest, release, type RackApp, type RackEnv } from "@blazetrails/rack";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { ResponseHeaders } from "../lib/contrib/response-headers.js";

describe("Rack::ResponseHeaders", () => {
  function responseHeader(app: RackApp, block: (headers: Headers) => unknown): Lint {
    return new Lint(new ResponseHeaders(app, block));
  }

  function env(): RackEnv {
    return MockRequest.envFor("", {});
  }

  it("yields a HeaderHash (rack 2) or Headers (rack 3) of response headers", async () => {
    const origHeaders = { "X-Foo": "foo", "X-Bar": "bar" };
    const app: RackApp = async () => [200, origHeaders, []];
    const headersKlass = Headers;
    const middleware = responseHeader(app, (headers) => {
      expect(headers).toBeInstanceOf(headersKlass);
      if (release() < "3") {
        expect(origHeaders).toEqualRuby(headers);
      } else {
        expect(origHeaders).toEqual({ "X-Foo": "foo", "X-Bar": "bar" });
      }
    });
    await middleware.call(env());
  });

  it("allows adding headers", async () => {
    const app: RackApp = async () => [200, { "X-Foo": "foo" }, []];
    const middleware = responseHeader(app, (headers) => {
      headers.set("X-Bar", "bar");
    });
    const r = await middleware.call(env());
    if (release() < "3") {
      expect(r[1]).toEqualRuby({ "X-Foo": "foo", "X-Bar": "bar" });
    } else {
      expect(r[1]).toEqualRuby({ "x-foo": "foo", "x-bar": "bar" });
    }
  });

  it("allows deleting headers", async () => {
    const app: RackApp = async () => [200, { "X-Foo": "foo", "X-Bar": "bar" }, []];
    const middleware = responseHeader(app, (headers) => {
      hashDelete(headers, "X-Bar");
    });
    const r = await middleware.call(env());
    if (release() < "3") {
      expect(r[1]).toEqualRuby({ "X-Foo": "foo" });
    } else {
      expect(r[1]).toEqualRuby({ "x-foo": "foo" });
    }
  });
});
