import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "@blazetrails/vitest-matchers";
import { ActionController } from "@blazetrails/actionpack";
import { LogSubscriber as ActionViewLogSubscriber } from "@blazetrails/actionview/log-subscriber";
import {
  Start as ActionViewStructuredEventStart,
  StructuredEventSubscriber as ActionViewStructuredEventSubscriber,
} from "@blazetrails/actionview/structured-event-subscriber";
import { Notifications, OrderedOptions as BaseOrderedOptions } from "@blazetrails/activesupport";
import { Date } from "@blazetrails/date";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Formatter } from "../lib/namespaces.js";
import { Lograge } from "../lib/lograge.js";
import { OrderedOptions } from "../lib/ordered-options.js";
import { CustomListener } from "./support/custom-listener.js";

type Config = Record<string, unknown> & { lograge: OrderedOptions };

function appConfigWith(block: (config: Config) => void) {
  const config = new BaseOrderedOptions() as unknown as Config;
  block(config);
  return { config: config as never };
}

describe("Lograge", () => {
  describe("when removing Rails' log subscribers", () => {
    beforeAll(() => {
      ActionController.StructuredEventSubscriber.detachFrom("action_controller");
      ActionViewStructuredEventSubscriber.detachFrom("action_view");
      for (const name of ["render_template.action_view", "render_layout.action_view"]) {
        for (const listener of Lograge.notificationListenersFor(name)) {
          if (listener.delegate instanceof ActionViewStructuredEventStart) {
            Notifications.unsubscribe(listener);
          }
        }
      }
    });

    afterAll(() => {
      ActionController.StructuredEventSubscriber.attachTo("action_controller");
      ActionViewStructuredEventSubscriber.attachTo("action_view");
    });

    afterEach(() => {
      ActionController.LogSubscriber.attachTo("action_controller");
      ActionViewLogSubscriber.attachTo("action_view");
    });

    it("removes subscribers for controller events", async () => {
      const listeners = () => Lograge.notificationListenersFor("process_action.action_controller");
      await expect(() => Lograge.removeExistingLogSubscriptions()).toChange(listeners, { to: [] });
    });

    it("removes subscribers for all events", async () => {
      const listeners = () => Lograge.notificationListenersFor("render_template.action_view");
      await expect(() => Lograge.removeExistingLogSubscriptions()).toChange(listeners, { to: [] });
    });

    for (const eventName of ["render_template.action_view", "process_action.action_controller"]) {
      describe(`with event_name ${eventName}`, () => {
        it("does not remove subscribers that aren't from Rails", () => {
          const procSubscriber = Notifications.subscribe(eventName, () => {});
          const customSubscriber = Notifications.subscribe(
            eventName,
            new CustomListener() as never,
          );
          const anonymousSubscriber = Notifications.subscribe(
            eventName,
            new (class extends CustomListener {})() as never,
          );

          Lograge.removeExistingLogSubscriptions();

          const listeners = Lograge.notificationListenersFor(eventName);
          expect(listeners).toContainExactly(procSubscriber, customSubscriber, anonymousSubscriber);
        });
      });
    }
  });

  describe("keep_original_rails_log option", () => {
    describe("when keep_original_rails_log is true", () => {
      const appConfig = appConfigWith((config) => {
        config.actionDispatch = { rackCache: false };
        config.lograge = new BaseOrderedOptions() as never;
        config.lograge.keepOriginalTrailsLog = true;
      });

      it("does not remove Rails' subscribers", async () => {
        const removeExistingLogSubscriptions = vi.spyOn(Lograge, "removeExistingLogSubscriptions");
        await Lograge.setup(appConfig);
        expect(removeExistingLogSubscriptions).not.toHaveBeenCalled();
        removeExistingLogSubscriptions.mockRestore();
      });
    });
  });

  describe("disabling rack_cache verbosity", () => {
    const setup = async (configOption: { rackCache: unknown }) => {
      await Lograge.setup(
        appConfigWith((config) => {
          config.actionDispatch = configOption;
          config.lograge = new BaseOrderedOptions() as never;
          config.lograge.keepOriginalTrailsLog = true;
        }),
      );
    };

    describe("when rack_cache is false", () => {
      const configOption = { rackCache: false };

      it("does not change config option", async () => {
        await expect(() => setup(configOption)).not.toChange(() => configOption.rackCache);
      });
    });

    describe("when rack_cache is a hash", () => {
      const configOption = { rackCache: { foo: "bar", verbose: true } };

      it("sets verbose to false", async () => {
        await expect(() => setup(configOption)).toChange(() => configOption.rackCache.verbose, {
          to: false,
        });
      });
    });

    describe("when rack_cache is true", () => {
      const configOption = { rackCache: true };

      it("does not change config option", async () => {
        await expect(() => setup(configOption)).not.toChange(() => configOption.rackCache);
      });
    });
  });

  describe("handling custom_payload option", () => {
    const payload = { timestamp: Date.parse("5-11-1955") };
    let subject: Record<string, unknown>;

    async function appendInfoToPayload(
      name: "Base" | "API",
      baseControllerClass?: string | string[],
    ): Promise<void> {
      class Controller {
        static logger(): void {}

        appendInfoToPayload(payload: Record<string, unknown>): void {
          Object.assign(payload, { appended: true });
        }

        currentUserId(): string {
          return "24601";
        }
      }
      const namespace = TopLevel.ActionController as unknown as Record<string, unknown>;
      const original = namespace[name];
      constSet(namespace as never, name, Controller);
      try {
        await Lograge.setup(
          appConfigWith((config) => {
            config.actionDispatch = { rackCache: false };
            config.lograge = new OrderedOptions();
            if (baseControllerClass) config.lograge.baseControllerClass = baseControllerClass;
            config.lograge.customPayload((c: Controller) => ({ userId: c.currentUserId() }));
          }),
        );
        subject = { ...payload };
        await new Controller().appendInfoToPayload(subject);
      } finally {
        constSet(namespace as never, name, original);
      }
    }

    it("is expected to eq(payload.merge(appended: true, custom_payload: { user_id: '24601' }))", async () => {
      await appendInfoToPayload("Base");
      expect(subject).toEqual({
        ...payload,
        appended: true,
        customPayload: { userId: "24601" },
      });
    });

    describe("when base_controller_class option is set", () => {
      it("is expected to eq(payload.merge(appended: true, custom_payload: { user_id: '24601' }))", async () => {
        await appendInfoToPayload("API", "ActionController::API");
        expect(subject).toEqual({
          ...payload,
          appended: true,
          customPayload: { userId: "24601" },
        });
      });

      describe("when base_controller_class is an array", () => {
        it("is expected to eq(payload.merge(appended: true, custom_payload: { user_id: '24601' }))", async () => {
          await appendInfoToPayload("API", ["ActionController::API"]);
          expect(subject).toEqual({
            ...payload,
            appended: true,
            customPayload: { userId: "24601" },
          });
        });
      });
    });
  });

  describe("deprecated log_format interpreter", () => {
    async function subject(format: string | null): Promise<Formatter | null> {
      const appConfig = appConfigWith((config) => {
        config.actionDispatch = { rackCache: false };
        config.lograge = new BaseOrderedOptions() as never;
        config.lograge.logFormat = format;
      });
      await Lograge.deprecator().silence(() => Lograge.setup(appConfig));
      return Lograge.formatter;
    }

    describe(":cee", () => {
      it("is an instance of Lograge::Formatters::Cee", async () => {
        expect(await subject("cee")).toBeInstanceOf(Lograge.Formatters.Cee);
      });
    });

    describe(":raw", () => {
      it("is an instance of Lograge::Formatters::Raw", async () => {
        expect(await subject("raw")).toBeInstanceOf(Lograge.Formatters.Raw);
      });
    });

    describe(":logstash", () => {
      it("is an instance of Lograge::Formatters::Logstash", async () => {
        expect(await subject("logstash")).toBeInstanceOf(Lograge.Formatters.Logstash);
      });
    });

    describe(":graylog2", () => {
      it("is an instance of Lograge::Formatters::Graylog2", async () => {
        expect(await subject("graylog2")).toBeInstanceOf(Lograge.Formatters.Graylog2);
      });
    });

    describe(":lograge", () => {
      it("is an instance of Lograge::Formatters::KeyValue", async () => {
        expect(await subject("lograge")).toBeInstanceOf(Lograge.Formatters.KeyValue);
      });
    });

    describe("default", () => {
      it("is an instance of Lograge::Formatters::KeyValue", async () => {
        expect(await subject(null)).toBeInstanceOf(Lograge.Formatters.KeyValue);
      });
    });
  });
});
