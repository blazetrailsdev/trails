import { Lint, MockRequest, Request, Response, type RackApp } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { MatchData } from "@blazetrails/ruby-compat/match-data";
import { beforeEach, describe, expect, it } from "vitest";
import { SimpleEndpoint } from "../lib/contrib/simple-endpoint.js";
import { toA } from "./support/to-a.js";

type Params = ConstructorParameters<typeof SimpleEndpoint>[1];
type Block = ConstructorParameters<typeof SimpleEndpoint>[2];

describe("Rack::SimpleEndpoint", () => {
  let app: RackApp;

  beforeEach(() => {
    app = async () => {
      const r = new Response();
      r.write("Downstream app");
      return r.finish();
    };
  });

  function simpleEndpoint(app: RackApp, params: Params, block: Block): Lint {
    return new Lint(new SimpleEndpoint(app, params, block));
  }

  it("calls downstream app when no match", async () => {
    const endpoint = simpleEndpoint(app, "/foo", () => "bar");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/baz"));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["Downstream app"]);
  });

  it("calls downstream app when path matches but method does not", async () => {
    const endpoint = simpleEndpoint(app, { "/foo": "get" }, () => "bar");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/foo", { ":method": "post" }));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["Downstream app"]);
  });

  it("calls downstream app when path matches but block returns :pass", async () => {
    const endpoint = simpleEndpoint(app, "/foo", () => ":pass");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/foo"));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["Downstream app"]);
  });

  it("returns endpoint response when path matches", async () => {
    const endpoint = simpleEndpoint(app, "/foo", () => "bar");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/foo"));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["bar"]);
  });

  it("returns endpoint response when path and single method requirement match", async () => {
    const endpoint = simpleEndpoint(app, { "/foo": "get" }, () => "bar");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/foo"));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["bar"]);
  });

  it("returns endpoint response when path and one of multiple method requirements match", async () => {
    const endpoint = simpleEndpoint(app, { "/foo": ["get", "post"] }, () => "bar");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/foo", { ":method": "post" }));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["bar"]);
  });

  it("returns endpoint response when path matches regex", async () => {
    const endpoint = simpleEndpoint(app, /foo/, () => "bar");
    const [status, , body] = await endpoint.call(MockRequest.envFor("/bar/foo"));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["bar"]);
  });

  it("block yields Rack::Request and Rack::Response objects", async () => {
    const endpoint = simpleEndpoint(app, "/foo", (req, res) => {
      expect(req).toBeInstanceOf(Request);
      expect(res).toBeInstanceOf(Response);
      return true;
    });
    await endpoint.call(MockRequest.envFor("/foo"));
  });

  it("block yields MatchData object when Regex path matcher specified", async () => {
    const endpoint = simpleEndpoint(app, /foo(.+)/, (_req, _res, match) => {
      expect(match).toBeInstanceOf(MatchData);
      expect(match!.get(1)).toBe("bar");
      return true;
    });
    await endpoint.call(MockRequest.envFor("/foobar"));
  });

  it("block does NOT yield MatchData object when String path matcher specified", async () => {
    const endpoint = simpleEndpoint(app, "/foo", (_req, _res, match) => {
      expect(match).toBeNull();
      return true;
    });
    await endpoint.call(MockRequest.envFor("/foo"));
  });

  it("response honors headers set in block", async () => {
    const endpoint = simpleEndpoint(app, "/foo", (_req, res) => {
      res.setHeader("X-Foo", "bar");
      return "baz";
    });
    const [status, headers, body] = await endpoint.call(MockRequest.envFor("/foo"));
    expect(status).toBe(200);
    expect(hashAref(headers, "x-foo")).toBe("bar");
    expect(await toA(body)).toEqual(["baz"]);
  });

  it("sets Content-Length header", async () => {
    const endpoint = simpleEndpoint(app, "/foo", (_req, _res) => "bar");
    const [, headers] = await endpoint.call(MockRequest.envFor("/foo"));
    expect(hashAref(headers, "content-length")).toBe("3");
  });
});
