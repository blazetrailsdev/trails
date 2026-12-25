/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors the `if Rack.release < "3"` arms of the spec */
import {
  Builder,
  Lint,
  MockRequest,
  release,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ResponseCache } from "../lib/contrib/response-cache.js";

describe("Rack::ResponseCache", () => {
  let cache: Record<string, unknown>;
  let defDiskCache: string;
  let defValue: string[];
  let defPath: string;
  let defApp: RackApp;

  async function request(
    opts: {
      cache?: string | object;
      rcBlock?: (env: RackEnv, res: RackResponse) => unknown;
      meth?: "get" | "post" | "put" | "delete";
      path?: string;
      headers?: Record<string, string>;
    } = {},
    block?: RackApp,
  ): Promise<void> {
    await new MockRequest(
      new Lint(new ResponseCache(block ?? defApp, opts.cache ?? cache, opts.rcBlock)),
    )[opts.meth ?? "get"](opts.path ?? defPath, opts.headers ?? {});
  }

  beforeEach(() => {
    cache = {};
    defDiskCache = File.join(import.meta.dirname, "response_cache_test_disk_cache");
    defValue = ["rack-response-cache"];
    defPath = "/path/to/blah";
    defApp = async (env) => [
      200,
      { "Content-Type": (env["CT"] as string | undefined) ?? "text/html" },
      defValue,
    ];
  });

  afterEach(() => {
    FileUtils.rmRf(defDiskCache);
  });

  it("should cache results to disk if cache is a string", async () => {
    await request({ cache: defDiskCache });
    expect(File.read(File.join(defDiskCache, "path", "to", "blah.html"))).toBe(defValue[0]);
    await request({ path: "/path/3", cache: defDiskCache });
    expect(File.read(File.join(defDiskCache, "path", "3.html"))).toBe(defValue[0]);
  });

  it("should cache results to given cache if cache is not a string", async () => {
    await request();
    expect(cache).toEqual({ "/path/to/blah.html": defValue });
    await request({ path: "/path/3" });
    expect(cache).toEqual({ "/path/to/blah.html": defValue, "/path/3.html": defValue });
  });

  it("should run a case-insenstive lookup of the Content-Type header", async () => {
    const body = ["ok"];
    await request({}, async (_env) => [200, { "content-type": "text/html" }, body]);
    expect(cache).toEqual({ "/path/to/blah.html": body });
    await request({}, async (_env) => [200, { "ConTENT-TyPe": "text/html" }, body]);
    expect(cache).toEqual({ "/path/to/blah.html": body });
  });

  it("should not CACHE RESults if request method is not GET", async () => {
    await request({ meth: "post" });
    expect(cache).toEqual({});
    await request({ meth: "put" });
    expect(cache).toEqual({});
    await request({ meth: "delete" });
    expect(cache).toEqual({});
  });

  it("should not cache results if there is a query string", async () => {
    await request({ path: "/path/to/blah?id=1" });
    expect(cache).toEqual({});
    await request({ path: "/path/to/?id=1" });
    expect(cache).toEqual({});
    await request({ path: "/?id=1" });
    expect(cache).toEqual({});
  });

  it("should cache results if there is an empty query string", async () => {
    await request({ path: "/?" });
    expect(cache).toEqual({ "/index.html": defValue });
  });

  it("should not cache results if the request is not successful (status 200)", async () => {
    await request({}, async (_env) => [404, { "Content-Type": "text/html" }, [""]]);
    expect(cache).toEqual({});
    await request({}, async (_env) => [500, { "Content-Type": "text/html" }, [""]]);
    expect(cache).toEqual({});
    await request({}, async (_env) => [302, { "Content-Type": "text/html" }, [""]]);
    expect(cache).toEqual({});
  });

  it("should not cache results if the block returns nil or false", async () => {
    await request({ rcBlock: () => false });
    expect(cache).toEqual({});
    await request({ rcBlock: () => null });
    expect(cache).toEqual({});
  });

  it("should cache results to path returned by block", async () => {
    await request({ rcBlock: () => "1" });
    expect(cache).toEqual({ "1": defValue });
    await request({ rcBlock: () => "2" });
    expect(cache).toEqual({ "1": defValue, "2": defValue });
  });

  it("should pass the environment and response to the block", async () => {
    let e: RackEnv = {};
    let r: unknown = null;
    await request({
      rcBlock: (env, res) => {
        [e, r] = [env, [res[0], rbObjDup(res[1]), rbObjDup(res[2])]];
        return null;
      },
    });
    expect(e["PATH_INFO"]).toBe(defPath);
    expect(e["REQUEST_METHOD"]).toBe("GET");
    expect(e["QUERY_STRING"]).toBe("");
    if (release() < "3") {
      expect(r).toEqualRuby([200, { "Content-Type": "text/html" }, ["rack-response-cache"]]);
    } else {
      expect(r).toEqualRuby([200, { "content-type": "text/html" }, ["rack-response-cache"]]);
    }
  });

  it("should unescape the path by default", async () => {
    await request({ path: "/path%20with%20spaces" });
    expect(cache).toEqual({ "/path with spaces.html": defValue });
    await request({ path: "/path%3chref%3e" });
    expect(cache).toEqual({ "/path with spaces.html": defValue, "/path<href>.html": defValue });
  });

  it("should cache html, css, and xml responses by default", async () => {
    await request({ path: "/a" });
    expect(cache).toEqual({ "/a.html": defValue });
    await request({ path: "/b", headers: { CT: "text/xml" } });
    expect(cache).toEqual({ "/a.html": defValue, "/b.xml": defValue });
    await request({ path: "/c", headers: { CT: "text/css" } });
    expect(cache).toEqual({ "/a.html": defValue, "/b.xml": defValue, "/c.css": defValue });
  });

  it("should cache responses by default with the extension added if not already present", async () => {
    await request({ path: "/a.html" });
    expect(cache).toEqual({ "/a.html": defValue });
    await request({ path: "/b.xml", headers: { CT: "text/xml" } });
    expect(cache).toEqual({ "/a.html": defValue, "/b.xml": defValue });
    await request({ path: "/c.css", headers: { CT: "text/css" } });
    expect(cache).toEqual({ "/a.html": defValue, "/b.xml": defValue, "/c.css": defValue });
  });

  it("should not delete existing extensions", async () => {
    await request({ path: "/d.css", headers: { CT: "text/html" } });
    expect(cache).toEqual({ "/d.css.html": defValue });
  });

  it("should cache html responses with empty basename to index.html by default", async () => {
    await request({ path: "/" });
    expect(cache).toEqual({ "/index.html": defValue });
    await request({ path: "/blah/" });
    expect(cache).toEqual({ "/index.html": defValue, "/blah/index.html": defValue });
    await request({ path: "/blah/2/" });
    expect(cache).toEqual({
      "/index.html": defValue,
      "/blah/index.html": defValue,
      "/blah/2/index.html": defValue,
    });
  });

  it("should raise an error if a cache argument is not provided", async () => {
    const app = new Lint(
      new Builder(null, {}, (b) => {
        b.use(ResponseCache);
        b.run(async (_env) => [200, { "Content-Type": "text/plain" }, []]);
      }),
    );
    await expect(new MockRequest(app).get("/")).rejects.toThrow(ArgumentError);
  });
});
