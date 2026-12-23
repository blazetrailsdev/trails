import { afterEach, beforeAll, describe, expect, it } from "vitest";
import "@blazetrails/actioncable";
import { Base as ChannelBase } from "@blazetrails/actioncable/channel/base";
import { Base as ConnectionBase } from "@blazetrails/actioncable/connection/base";
import { Base as ServerBase } from "@blazetrails/actioncable/server/base";
import {
  IsolatedExecutionState,
  Notifications,
  type NotificationEvent,
} from "@blazetrails/activesupport";
import { ActionController } from "@blazetrails/actionpack";
import type { RackApp } from "@blazetrails/rack";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Application, Trails } from "@blazetrails/trailties";
import { Logger as RackLogger } from "@blazetrails/trailties/rack/logger";
import { Lograge, SilentLogger } from "../lib/index.js";
import { messageLogger } from "./support/logger.js";

describe("Lograge::Trailtie", () => {
  const logOutput = new StringIO();

  beforeAll(async () => {
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    const config = Trails.application!.config;
    config.eagerLoad = false;
    config.secretKeyBase = "secret";
    config.lograge.enabled = true;
    config.lograge.logger = messageLogger(logOutput);
    await Trails.initializeBang();
  });

  afterEach(() => {
    Lograge.logger = null;
  });

  it("sets lograge up at boot when config.lograge.enabled is true", async () => {
    expect(Lograge.formatter).toBeInstanceOf(Lograge.Formatters.KeyValue);
    expect(Trails.application!.deprecators.get("lograge")).toBe(Lograge.deprecator());

    const response = await new RackLogger((async () => [200, {}, ["ok"]]) as never).call({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
    });
    expect(response[0]).toEqual(200);
    expect(logOutput.string()).toEqual("");

    await Notifications.instrument(
      "process_action.action_controller",
      {
        method: "GET",
        path: "/users?id=1",
        format: "html",
        controller: "UsersController",
        action: "index",
        status: 200,
      },
      async () => {},
    );
    expect(logOutput.string()).toMatch(
      /^method=GET path=\/users format=html controller=UsersController action=index status=200 allocations=\d+ duration=\d+\.\d\d$/,
    );
  });

  it("clears the location and unpermitted params when a request ends, also after a raise", async () => {
    const { executor } = Trails.application!;
    const leaveState = () => {
      IsolatedExecutionState.set("lograge_location", "http://example.com");
      IsolatedExecutionState.set("lograge_unpermitted_params", ["foo"]);
    };
    const seen = () => [
      IsolatedExecutionState.isKey("lograge_location"),
      IsolatedExecutionState.isKey("lograge_unpermitted_params"),
    ];

    await executor.wrap(async () => {
      leaveState();
      expect(seen()).toEqual([true, true]);
    });
    expect(await executor.wrap(async () => seen())).toEqual([false, false]);

    await expect(
      executor.wrap(async () => {
        leaveState();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await executor.wrap(async () => seen())).toEqual([false, false]);
  });

  it("logs a custom payload that a controller resolves asynchronously", async () => {
    const logOutput = new StringIO();
    Lograge.logger = messageLogger(logOutput);
    class UsersController extends ActionController.Base {
      async index(): Promise<void> {
        await this.render({ plain: "ok" });
      }
    }
    Lograge.logrageConfig().customPayload(async (controller: UsersController) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { actionSeen: controller.actionName };
    });
    Lograge.extendBaseClass(UsersController);

    await (UsersController.action("index") as RackApp)({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/users",
      "rack.input": new StringIO(""),
    });

    expect(logOutput.string()).toMatch(
      /^method=GET path=\/users format=html .*status=200 .*actionSeen=index/,
    );
  });

  it("logs a custom payload under a controller override that calls super synchronously", async () => {
    const logOutput = new StringIO();
    Lograge.logger = messageLogger(logOutput);
    class BaseController extends ActionController.Base {
      async index(): Promise<void> {
        await this.render({ plain: "ok" });
      }
    }
    class UsersController extends BaseController {}
    Lograge.logrageConfig().customPayload((controller: UsersController) => ({
      actionSeen: controller.actionName,
    }));
    Lograge.extendBaseClass(BaseController);
    const overrideSynchronously = (klass: typeof BaseController) => {
      klass.prototype.appendInfoToPayload = function (payload) {
        void BaseController.prototype.appendInfoToPayload.call(this, payload);
      };
    };
    overrideSynchronously(UsersController);
    const env = () => ({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/users",
      "rack.input": new StringIO(""),
    });

    await (UsersController.action("index") as RackApp)(env());
    expect(logOutput.string()).toMatch(/actionSeen=index/);

    class RaisingController extends BaseController {}
    Lograge.logrageConfig().customPayload(() => {
      throw new Error("boom");
    });
    Lograge.extendBaseClass(BaseController);
    overrideSynchronously(RaisingController);
    await expect((RaisingController.action("index") as RackApp)(env())).rejects.toThrow("boom");
  });

  it("instruments channels and connections, and silences the cable server's logger", async () => {
    const events: Record<string, unknown>[] = [];
    const subscriber = Notifications.subscribe(/\.action_cable$/, (event: NotificationEvent) => {
      events.push({ name: event.name, ...event.payload });
    });
    try {
      class ChatChannel extends ChannelBase {}
      const channel = Object.create(ChatChannel.prototype) as {
        subscribeToChannel(): Promise<void>;
      };
      await Promise.resolve(channel.subscribeToChannel()).catch(() => {});
      class ApplicationConnection extends ConnectionBase {}
      const connection = Object.create(ApplicationConnection.prototype, {
        request: { value: { params: { room: "1" } } },
      }) as { handleClose(): Promise<void> };
      await Promise.resolve(connection.handleClose()).catch(() => {});
    } finally {
      Notifications.unsubscribe(subscriber);
    }
    expect(events).toContainEqual(
      expect.objectContaining({
        name: "subscribe.action_cable",
        channelClass: "ChatChannel",
        action: "subscribe",
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        name: "disconnect.action_cable",
        connectionClass: "ApplicationConnection",
        action: "disconnect",
        data: { room: "1" },
      }),
    );
    expect((ServerBase as unknown as { logger: unknown }).logger).toBeInstanceOf(SilentLogger);
  });
});
