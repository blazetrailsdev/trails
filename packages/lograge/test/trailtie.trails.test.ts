import { afterEach, describe, expect, it } from "vitest";
import "@blazetrails/actioncable";
import { Base as ChannelBase } from "@blazetrails/actioncable/channel/base";
import { Base as ConnectionBase } from "@blazetrails/actioncable/connection/base";
import { Base as ServerBase } from "@blazetrails/actioncable/server/base";
import { Notifications, type NotificationEvent } from "@blazetrails/activesupport";
import { ActionController } from "@blazetrails/actionpack";
import type { RackApp } from "@blazetrails/rack";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Application, Trails } from "@blazetrails/trailties";
import { Logger as RackLogger } from "@blazetrails/trailties/rack/logger";
import { Lograge, SilentLogger } from "../lib/index.js";
import { messageLogger } from "./support/logger.js";

describe("Lograge::Trailtie", () => {
  afterEach(() => {
    Lograge.logger = null;
  });

  it("sets lograge up at boot when config.lograge.enabled is true", async () => {
    const logOutput = new StringIO();
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    const config = Trails.application!.config;
    config.eagerLoad = false;
    config.secretKeyBase = "secret";
    config.lograge.enabled = true;
    config.lograge.logger = messageLogger(logOutput);
    await Trails.initializeBang();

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

    expect(logOutput.string()).toMatch(/^method=GET path=\/users .*status=200 .*actionSeen=index/);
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
