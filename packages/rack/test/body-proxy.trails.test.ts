import { rbFSend } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { BodyProxy } from "../lib/body-proxy.js";
import { ContentLength } from "../lib/content-length.js";
import { ETag } from "../lib/etag.js";
import { Head } from "../lib/head.js";
import type { RackHeaders } from "../lib/index.js";
import { Sendfile } from "../lib/sendfile.js";

describe("BodyProxy method_missing in the prototype chain", () => {
  it("lets a subclass with a #private field construct and forward", () => {
    class Sub extends BodyProxy {
      #tag = "sub";
      tag(): string {
        return this.#tag;
      }
    }
    const proxy = new Sub(["a"], () => {});
    expect(proxy.tag()).toBe("sub");
    expect((proxy as unknown as { toArray(): string[] }).toArray()).toEqual(["a"]);
    expect(proxy instanceof Sub).toBe(true);
    expect(Object.getPrototypeOf(proxy)).toBe(Sub.prototype);
  });
});

describe("BodyProxy over an async block", () => {
  let log: string[];
  const slow = (body: unknown, name: string) =>
    new BodyProxy(body, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(name);
    });
  beforeEach(() => (log = []));

  it("closes the inner body, then itself, before to_ary answers", async () => {
    const proxy = slow(slow(["a"], "inner"), "outer");
    expect(await rbFSend(proxy, "toAry")).toEqual(["a"]);
    expect(log).toEqual(["inner", "outer"]);
    expect(proxy.close()).toBeUndefined();
  });

  it("finishes the block before a raise from the inner close propagates", async () => {
    const raising = {
      close: () => {
        throw new Error("inner");
      },
    };
    await expect(slow(raising, "outer").close()).rejects.toThrow("inner");
    expect(log).toEqual(["outer"]);
  });

  it("is closed by the time each middleware in front of it answers", async () => {
    const app = async () => [200, {}, slow(["a"], "closed")] as [number, RackHeaders, unknown];
    const env = { REQUEST_METHOD: "HEAD" };
    for (const Middleware of [ETag, ContentLength, Head]) {
      log = [];
      await new Middleware(app).call(env);
      expect(log, Middleware.name).toEqual(["closed"]);
    }
  });

  it("is awaited by a Sendfile body's close", async () => {
    const body = Object.assign(slow([], "closed"), { toPath: () => "/tmp/a" });
    const app = async () => [200, {}, body] as [number, RackHeaders, unknown];
    const response = await new Sendfile(app, "x-sendfile").call({});
    await response[2].close();
    expect(log).toEqual(["closed"]);
  });
});
