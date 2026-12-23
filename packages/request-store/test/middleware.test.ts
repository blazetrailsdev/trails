import { beforeEach, describe, expect, it } from "vitest";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { BodyProxy } from "@blazetrails/rack";
import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Middleware } from "../lib/middleware.js";
import { RequestStore } from "../lib/request-store.js";
import { RackApp, RackAppWithConstResponse } from "./test-helper.js";

describe("MiddlewareTest", () => {
  let app: RackApp;
  let middleware: Middleware;

  beforeEach(() => {
    app = new RackApp();
    middleware = new Middleware(app);
  });

  async function callMiddleware(opts: Record<string, unknown> = {}): Promise<BodyProxy> {
    const [, , proxy] = await middleware.call(opts);
    await (proxy as BodyProxy).close();
    return proxy as BodyProxy;
  }

  it("middleware resets store", async () => {
    for (let i = 0; i < 2; i++) await callMiddleware();

    expect(app.lastValue).toEqual(1);
    expect(RequestStore.store).toEqual({});
  });

  it("middleware does not mutate response and does not overflow stack", async () => {
    for (let i = 0; i < 10000; i++) await callMiddleware();

    const resp = await callMiddleware();
    expect(resp instanceof BodyProxy).toBeTruthy();
    expect(await resp.toArray()).toEqual(["response"]);
    expect(rbObjIvarGet(resp, "@body")).toEqual(["response"]);
  });

  it("middleware resets store on error", async () => {
    const e = await assertRaises([RuntimeError], {}, () => callMiddleware({ error: true }));

    expect(e.message).toEqual("FAIL");
    expect(RequestStore.store).toEqual({});
  });

  it("middleware begins store", async () => {
    await callMiddleware();
    expect(app.storeActive).toEqual(true);
  });

  it("middleware ends store", async () => {
    await callMiddleware();

    expect(RequestStore.isActive()).toEqual(false);
  });

  it("middleware ends store on error", async () => {
    await expect(callMiddleware({ error: true })).rejects.toThrow(RuntimeError);

    expect(RequestStore.isActive()).toEqual(false);
  });

  it("middleware stores until proxy closes", async () => {
    const [, , proxy] = await middleware.call({});

    expect(app.lastValue).toEqual(1);
    expect(RequestStore.isActive()).toBeTruthy();

    await (proxy as BodyProxy).close();

    expect(RequestStore.isActive()).toBeFalsy();
    expect(RequestStore.store.foo).toBeFalsy();
  });
});

describe("MiddlewareWithConstResponseTest", () => {
  let middleware: Middleware;

  beforeEach(() => {
    middleware = new Middleware(new RackAppWithConstResponse());
  });

  async function callMiddleware(opts: Record<string, unknown> = {}): Promise<BodyProxy> {
    const [, , proxy] = await middleware.call(opts);
    await (proxy as BodyProxy).close();
    return proxy as BodyProxy;
  }

  it("middleware does not mutate response and does not overflow stack", async () => {
    for (let i = 0; i < 10000; i++) await callMiddleware();

    const resp = await callMiddleware();
    expect(resp instanceof BodyProxy).toBeTruthy();
    expect(await resp.toArray()).toEqual(["response"]);
    expect(rbObjIvarGet(resp, "@body")).toEqual(["response"]);
  });
});
