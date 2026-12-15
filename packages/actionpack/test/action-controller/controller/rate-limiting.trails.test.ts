import { TooManyRequests } from "../../../lib/action-controller/metal/exceptions.js";
import { describe, it, expect, afterEach } from "vitest";
import { MemoryStore, Notifications } from "@blazetrails/activesupport";
import { rateLimiting } from "../../../lib/action-controller/metal/rate-limiting.js";
import { Base } from "../../../lib/action-controller/base.js";
import { API } from "../../../lib/action-controller/api.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";

const makeRequest = () =>
  new Request({
    REQUEST_METHOD: "GET",
    PATH_INFO: "/show",
    HTTP_HOST: "localhost",
    REMOTE_ADDR: "1.2.3.4",
  });

let subscriber: ReturnType<typeof Notifications.subscribe> | null = null;

afterEach(async () => {
  Notifications.unsubscribe(subscriber);
  subscriber = null;
});

describe("rateLimit integration through Base.beforeAction / dispatch", () => {
  it("raises TooManyRequests and short-circuits the action body once the limit is exceeded", async () => {
    const store = new MemoryStore();
    let actionRan = 0;

    class LimitedController extends Base {
      async show() {
        actionRan += 1;
        await this.head(200);
      }
    }
    LimitedController.rateLimit({ to: 1, within: 60, store });

    const r1 = new LimitedController();
    await r1.dispatch("show", makeRequest(), await Response.new());
    expect(r1.status).toBe(200);
    expect(actionRan).toBe(1);

    const r2 = new LimitedController();
    await expect(r2.dispatch("show", makeRequest(), await Response.new())).rejects.toThrow(
      TooManyRequests,
    );
    expect(actionRan).toBe(1);
    expect(await store.read("rate-limit:limited:1.2.3.4")).toBe(2);
  });

  it("instruments a rate_limit.action_controller event when the limit is exceeded", async () => {
    const events: Array<Record<string, unknown>> = [];
    subscriber = Notifications.subscribe("rate_limit.action_controller", (event) => {
      events.push(event.payload);
    });

    class InstrumentedController extends Base {
      async show() {
        await this.head(200);
      }
    }
    InstrumentedController.rateLimit({ to: 0, within: 60, store: new MemoryStore() });

    const c = new InstrumentedController();
    await expect(c.dispatch("show", makeRequest(), await Response.new())).rejects.toThrow(
      TooManyRequests,
    );
    expect(events).toHaveLength(1);
    expect(events[0].request).toBe(c.request);
  });

  it("is also wired onto ActionController::API (Rails api.rb:125 includes RateLimiting)", async () => {
    class PingApi extends API {
      async show() {
        await this.head(200);
      }
    }
    PingApi.rateLimit({ to: 0, within: 60, store: new MemoryStore() });

    const c = new PingApi();
    await expect(c.dispatch("show", makeRequest(), await Response.new())).rejects.toThrow(
      TooManyRequests,
    );
  });

  it("a prototype-method override of rateLimiting wins through rateLimit/beforeAction dispatch", async () => {
    const overrideCalls: string[] = [];

    class MethodOverrideController extends Base {
      async show() {
        await this.head(200);
      }
      async rateLimiting(args: Parameters<typeof rateLimiting>[0]): Promise<void> {
        overrideCalls.push("method-override");
        await rateLimiting.call(this, args);
      }
    }
    MethodOverrideController.rateLimit({ to: 1, within: 60, store: new MemoryStore() });

    const c = new MethodOverrideController();
    await c.dispatch("show", makeRequest(), await Response.new());
    expect(overrideCalls).toEqual(["method-override"]);
  });

  it("takes the cache store for an absent or undefined store, and passes a null one through", async () => {
    const cacheStore = new MemoryStore();

    class DefaultStoreController extends Base {
      async show() {
        await this.head(200);
      }
    }
    (DefaultStoreController as unknown as { cacheStore: MemoryStore }).cacheStore = cacheStore;
    DefaultStoreController.rateLimit({ to: 5, within: 60, store: undefined, name: undefined });

    await new DefaultStoreController().dispatch("show", makeRequest(), await Response.new());
    expect(await cacheStore.read("rate-limit:default_store:1.2.3.4")).toBe(1);

    class NullStoreController extends DefaultStoreController {}
    NullStoreController.rateLimit({ to: 5, within: 60, store: null as never });

    await expect(
      new NullStoreController().dispatch("show", makeRequest(), await Response.new()),
    ).rejects.toThrow(TypeError);
  });
});
