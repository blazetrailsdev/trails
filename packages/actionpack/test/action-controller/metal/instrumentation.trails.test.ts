import { describe, it, expect, afterEach } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { Base } from "../../../lib/action-controller/base.js";
import { API } from "../../../lib/action-controller/api.js";
import { logProcessAction } from "../../../lib/action-controller/metal/instrumentation.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import { ParseError } from "../../../lib/action-dispatch/http/parameters.js";
import { Template } from "@blazetrails/actionview";
import { FixtureResolver } from "@blazetrails/actionview/testing/resolvers";

function subscribeOnce(name: string, sink: Record<string, unknown>[]): () => void {
  const subscriber = Notifications.subscribe(
    name,
    (event: { payload: Record<string, unknown> }) => {
      sink.push({ ...event.payload });
    },
  );
  return () => Notifications.unsubscribe(subscriber);
}

function newRequest(): Request {
  return new Request({
    REQUEST_METHOD: "GET",
    PATH_INFO: "/widgets",
    QUERY_STRING: "token=secret",
    HTTP_HOST: "localhost",
    HTTP_ACCEPT: "text/html",
  });
}

describe("ActionController::Instrumentation#process_action", () => {
  const teardown: Array<() => void> = [];
  afterEach(() => {
    while (teardown.length > 0) teardown.pop()!();
  });

  it("runs a controller's own appendInfoToPayload, cleanupViewRuntime and defaultUrlOptions", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));
    let cleanups = 0;
    const urls: unknown[] = [];

    class WidgetsController extends Base {
      async index(): Promise<void> {
        urls.push(this.urlFor({ host: "example.com", controller: "widgets", action: "index" }));
        await this.render({ plain: "ok" });
      }
      override appendInfoToPayload(payload: Record<string, unknown>): void | Promise<void> {
        payload.custom = this.actionName;
        return super.appendInfoToPayload(payload);
      }
      override cleanupViewRuntime<T>(block: () => T): T {
        cleanups++;
        return super.cleanupViewRuntime(block);
      }
      override get defaultUrlOptions(): Record<string, unknown> {
        return { ...super.defaultUrlOptions, locale: "de" };
      }
    }
    class WidgetsApi extends API {
      async index(): Promise<void> {
        await this.head(204);
      }
      override appendInfoToPayload(payload: Record<string, unknown>): void | Promise<void> {
        payload.custom = "api";
        return super.appendInfoToPayload(payload);
      }
      override cleanupViewRuntime<T>(block: () => T): T {
        return super.cleanupViewRuntime(block);
      }
    }
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("widgets", { to: "widgets#index" });
    });
    include(WidgetsController, routes.urlHelpers());
    await new WidgetsController().dispatch("index", newRequest(), await Response.new());
    await new WidgetsApi().dispatch("index", newRequest(), await Response.new());

    expect(events.map((e) => e.custom)).toEqual(["index", "api"]);
    expect(events[0].status).toBe(200);
    expect(cleanups).toBe(1);
    expect(urls).toEqual(["http://example.com/widgets?locale=de"]);
  });

  it("publishes start_processing with the eight-key raw_payload", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("start_processing.action_controller", events));

    class WidgetsController extends Base {
      static actions = ["index"];
      async index(): Promise<void> {
        await this.head(204);
      }
    }
    const request = newRequest();
    await new WidgetsController().dispatch("index", request, await Response.new());

    expect(events).toHaveLength(1);
    expect(Object.keys(events[0])).toEqual([
      "controller",
      "action",
      "request",
      "params",
      "headers",
      "format",
      "method",
      "path",
    ]);
    expect(events[0].controller).toBe("WidgetsController");
    expect(events[0].action).toBe("index");
    expect(events[0].request).toBe(request);
    expect(events[0].method).toBe("GET");
    expect(events[0].path).toBe(request.filteredPath());
    expect(events[0].format).toBe(request.format().ref());
    expect(events[0].format).toBe(":html");
    expect(isSymbol(events[0].format)).toBe(true);
  });

  it("publishes process_action with the response status", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));

    class WidgetsController extends Base {
      static actions = ["index"];
      async index(): Promise<void> {
        await this.head(204);
      }
    }
    const response = await Response.new();
    await new WidgetsController().dispatch("index", newRequest(), response);

    expect(events).toHaveLength(1);
    expect(events[0].status).toBe(204);
    expect(events[0].response).toBe(response);
  });

  it("publishes process_action with the status mapped from the raised error's class name", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));

    class WidgetsController extends Base {
      static actions = ["index"];
      index(): void {
        throw new ParseError("bad param");
      }
    }
    await expect(
      new WidgetsController().dispatch("index", newRequest(), await Response.new()),
    ).rejects.toThrow(ParseError);

    expect(events).toHaveLength(1);
    expect(events[0].status).toBe(400);
  });

  it("publishes process_action with the view_runtime the render measured", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));

    class WidgetsController extends Base {
      static actions = ["index"];
      async index(): Promise<void> {
        await this.render({ plain: "hello" });
      }
    }
    await new WidgetsController().dispatch("index", newRequest(), await Response.new());

    expect(events).toHaveLength(1);
    expect(typeof events[0].view_runtime).toBe("number");
    expect(events[0].view_runtime).toBeGreaterThanOrEqual(0);
  });

  it("publishes a view_runtime that covers a template render deferred to renderAsync", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));

    Template.registerTemplateHandler("html", {
      call: (_template: unknown, source: string) => {
        const until = Date.now() + 20;
        while (Date.now() < until);
        return `return ${JSON.stringify(source)};`;
      },
    });
    class SlowWidgetsController extends Base {
      static actions = ["index"];
      async index(): Promise<void> {
        await this.render({ template: "slow_widgets/index" });
      }
    }
    SlowWidgetsController.layout(false);
    SlowWidgetsController.prependViewPath(
      new FixtureResolver({ "slow_widgets/index.html.html": "hello" }),
    );

    await new SlowWidgetsController().dispatch("index", newRequest(), await Response.new());

    expect(events).toHaveLength(1);
    expect(events[0].view_runtime).toBeGreaterThanOrEqual(20);
  });

  it("log_process_action formats a String view_runtime through to_f", () => {
    expect(logProcessAction({ view_runtime: "12.5" })).toEqual(["Views: 12.5ms"]);
    expect(logProcessAction({ view_runtime: "abc" })).toEqual(["Views: 0.0ms"]);
    expect(logProcessAction({})).toEqual([]);
  });
});

describe("ActionController::API process_action chain (api.rb:139-143)", () => {
  const teardown: Array<() => void> = [];
  afterEach(() => {
    while (teardown.length > 0) teardown.pop()!();
  });

  it("publishes process_action from the Instrumentation module API includes", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));

    class WidgetsController extends API {
      static actions = ["index"];
      async index(): Promise<void> {
        await this.head(204);
      }
    }
    await new WidgetsController().dispatch("index", newRequest(), await Response.new());

    expect(events).toHaveLength(1);
    expect(events[0].controller).toBe("WidgetsController");
    expect(events[0].status).toBe(204);
  });

  it("instruments send_data through the DataStreaming module beneath it", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("send_data.action_controller", events));

    class WidgetsController extends API {
      static actions = ["index"];
      async index(): Promise<void> {
        await this.sendData("hello", { filename: "hello.txt" });
      }
    }
    const response = await Response.new();
    await new WidgetsController().dispatch("index", newRequest(), response);

    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("hello.txt");
    expect(response.body).toBe("hello");
  });

  it("rescues an action's error through the Rescue module API includes", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("process_action.action_controller", events));

    class WidgetsController extends API {
      static actions = ["index"];
      index(): void {
        throw new ParseError("bad param");
      }
    }
    (WidgetsController as unknown as typeof Base).rescueFrom(ParseError, {
      async with(this: API) {
        await this.head(400);
      },
    });
    const response = await Response.new();
    await new WidgetsController().dispatch("index", newRequest(), response);

    expect(response.status).toBe(400);
    expect(events).toHaveLength(1);
    expect(events[0].status).toBe(400);
  });
});

describe("ActionController::Instrumentation#redirect_to", () => {
  const teardown: Array<() => void> = [];
  afterEach(() => {
    while (teardown.length > 0) teardown.pop()!();
  });

  it("publishes redirect_to with the request, status and filtered location", async () => {
    const events: Record<string, unknown>[] = [];
    teardown.push(subscribeOnce("redirect_to.action_controller", events));
    class RedirectorController extends Base {
      async filterableRedirector(): Promise<void> {
        await this.redirectTo("http://secret.foo.bar/", { status: 301 });
      }
    }
    const request = newRequest();
    request.env["action_dispatch.redirect_filter"] = ["secret"];
    const controller = new RedirectorController();
    await controller.dispatch(
      "filterableRedirector",
      request,
      await RedirectorController.makeResponseBang(request),
    );

    expect(events).toHaveLength(1);
    expect(events[0].request).toBe(controller.request);
    expect(events[0].status).toBe(301);
    expect(events[0].location).toBe("[FILTERED]");
  });

  it("returns the status redirect_to assigns", async () => {
    let result: unknown;
    class RedirectorController extends Base {
      async redirector(): Promise<void> {
        result = await this.redirectTo("http://foo.bar/");
      }
    }
    await new RedirectorController().dispatch("redirector", newRequest(), await Response.new());
    expect(result).toBe(302);
  });
});

describe("ActionController::Instrumentation#send_file / #send_data (instrumentation.rb:36-47)", () => {
  it("instruments send_data with the options and send_file with the path merged in", async () => {
    const data: Record<string, unknown>[] = [];
    const file: Record<string, unknown>[] = [];
    const offData = subscribeOnce("send_data.action_controller", data);
    const offFile = subscribeOnce("send_file.action_controller", file);
    try {
      const c = new (class extends Base {})();
      c.setRequestBang(newRequest());
      await c.setResponseBang(await Response.new());
      await c.sendData("hi", { filename: "a.txt" });
      expect(data).toEqual([{ filename: "a.txt" }]);

      const missing = new (class extends Base {})();
      await missing.setResponseBang(await Response.new());
      expect(() => missing.sendFile("/nonexistent/file", { type: "text/plain" })).toThrow(
        /Cannot read file/,
      );
      expect(file[0]).toMatchObject({ type: "text/plain", path: "/nonexistent/file" });
    } finally {
      offData();
      offFile();
    }
  });
});
