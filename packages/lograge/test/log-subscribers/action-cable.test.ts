import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ExceptionWrapper } from "@blazetrails/actionpack";
import "@blazetrails/activerecord";
import {
  LogSubscriber,
  isBlank,
  isPresent,
  NotificationEvent as Event,
  type Logger,
} from "@blazetrails/activesupport";
import { JSON } from "@blazetrails/ruby-compat/json";
import { StringIO } from "@blazetrails/ruby-compat/string-io";

import { KeyValue } from "../../lib/formatters/key-value.js";
import { ActionCable } from "../../lib/log-subscribers/action-cable.js";
import { Lograge } from "../../lib/lograge.js";
import { messageLogger } from "../support/logger.js";

const now = () => Date.now() / 1000;

describe("Lograge::LogSubscribers::ActionCable", () => {
  let logOutput: StringIO;
  let logger: Logger;
  let subscriber: ActionCable;
  let event: Event;
  const eventParams = { foo: "bar" };

  beforeEach(() => {
    logOutput = new StringIO();
    logger = messageLogger(logOutput);
    subscriber = new ActionCable();
    event = new Event("perform_action.action_cable", now(), now(), "2", {
      channelClass: "ActionCableChannel",
      data: eventParams,
      action: "pong",
    });
  });

  beforeEach(() => {
    Lograge.logger = logger;
  });

  describe("with custom_options configured for cee output", () => {
    beforeEach(() => {
      Lograge.formatter = { call: (data) => `My test: ${JSON.dump(data)}` };
    });

    it("combines the hash properly for the output", () => {
      Lograge.setCustomOptions({ data: "value" });
      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/^My test: {.*"data"\s*:\s*"value"/);
    });

    it("combines the output of a lambda properly", () => {
      Lograge.setCustomOptions((_event) => ({ data: "value" }));

      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/^My test: {.*"data"\s*:\s*"value"/);
    });

    it("works when the method returns nil", () => {
      Lograge.setCustomOptions((_event) => null);

      subscriber.performAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe("when processing an action with lograge output", () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
    });

    it("includes the controller and action", () => {
      subscriber.performAction(event);
      expect(logOutput.string()).toContain("controller=ActionCableChannel action=pong");
    });

    it("includes the duration", () => {
      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/duration=[.0-9]{2,4}/);
    });

    describe("when an `ActiveRecord::RecordNotFound` is raised", () => {
      const exception = "ActiveRecord::RecordNotFound";
      let originalRescueResponses: typeof ExceptionWrapper.rescueResponses;

      beforeEach(() => {
        originalRescueResponses = ExceptionWrapper.rescueResponses;
        ExceptionWrapper.rescueResponses = {
          ...originalRescueResponses,
          [exception]: ":not_found",
        };
      });

      afterEach(() => {
        ExceptionWrapper.rescueResponses = originalRescueResponses;
      });

      beforeEach(() => {
        event.payload.exception = [exception, "Record not found"];
        event.payload.status = null;
      });

      it("adds a 404 status", () => {
        subscriber.performAction(event);
        expect(logOutput.string()).toMatch(/status=404 /);
        expect(logOutput.string()).toMatch(
          /error='ActiveRecord::RecordNotFound: Record not found' /,
        );
      });
    });

    it("returns a default status when no status or exception is found", () => {
      event.payload.status = null;
      event.payload.exception = null;
      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/status=200 /);
    });

    it("does not include a location by default", () => {
      subscriber.performAction(event);
      expect(logOutput.string()).not.toContain("location=");
    });
  });

  describe("with custom_options configured for lograge output", () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
    });

    it("combines the hash properly for the output", () => {
      Lograge.setCustomOptions({ data: "value" });
      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/ data=value/);
    });

    it("combines the output of a lambda properly", () => {
      Lograge.setCustomOptions((_event) => ({ data: "value" }));

      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/ data=value/);
    });

    it("works when the method returns nil", () => {
      Lograge.setCustomOptions((_event) => null);

      subscriber.performAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe('when event payload includes a "custom_payload"', () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
    });

    it("incorporates the payload correctly", () => {
      event.payload.customPayload = { data: "value" };

      subscriber.performAction(event);
      expect(logOutput.string()).toMatch(/ data=value/);
    });

    it("works when custom_payload is nil", () => {
      event.payload.customPayload = null;

      subscriber.performAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe("with before_format configured for lograge output", () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
      Lograge.setBeforeFormat(null);
    });

    it("outputs correctly", () => {
      Lograge.setBeforeFormat((data, payload) => ({ status: data.status, action: payload.action }));

      subscriber.performAction(event);

      expect(logOutput.string()).toContain("action=pong");
      expect(logOutput.string()).toContain("status=200");
    });

    it("works if the method returns nil", () => {
      Lograge.setBeforeFormat((_data, _payload) => null);

      subscriber.performAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe("with ignore configured", () => {
    beforeEach(() => {
      Lograge.ignoreNothing();
    });

    it("does not log ignored controller actions given a single ignored action", () => {
      Lograge.ignoreActions("ActionCableChannel#pong");
      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("does not log ignored controller actions given a single ignored action after a custom ignore", () => {
      Lograge.ignore((_event) => false);

      Lograge.ignoreActions("ActionCableChannel#pong");
      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("logs non-ignored controller actions given a single ignored action", () => {
      Lograge.ignoreActions("ActionCableChannel#bar");
      subscriber.performAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });

    it("does not log ignored controller actions given multiple ignored actions", () => {
      Lograge.ignoreActions([
        "ActionCableChannel#bar",
        "ActionCableChannel#pong",
        "OtherChannel#foo",
      ]);
      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("logs non-ignored controller actions given multiple ignored actions", () => {
      Lograge.ignoreActions(["ActionCableChannel#bar", "OtherChannel#foo"]);
      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });

    it("does not log ignored events", () => {
      Lograge.ignore((event) => event.payload.action === "pong");

      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("logs non-ignored events", () => {
      Lograge.ignore((event) => event.payload.action === "foo");

      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });

    it("does not choke on nil ignore_actions input", () => {
      Lograge.ignoreActions(null);
      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });

    it("does not choke on nil ignore input", () => {
      Lograge.ignore(null);
      subscriber.performAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });
  });

  describe("other actions", () => {
    for (const actionName of ["subscribe", "unsubscribe", "connect", "disconnect"]) {
      beforeEach(() => {
        event = new Event(`${actionName}.action_cable`, now(), now(), "2", {
          channelClass: "ActionCableChannel",
          data: eventParams,
          action: "pong",
        });
      });

      it("generates output", () => {
        subscriber.performAction(event);
        expect(logOutput.string()).toContain("controller=ActionCableChannel action=pong");
      });
    }
  });

  it("will fallback to ActiveSupport's logger if one isn't configured", () => {
    Lograge.formatter = new KeyValue();
    Lograge.logger = null;
    LogSubscriber.logger = logger;

    subscriber.performAction(event);

    expect(isPresent(logOutput.string())).toBeTruthy();
  });
});
