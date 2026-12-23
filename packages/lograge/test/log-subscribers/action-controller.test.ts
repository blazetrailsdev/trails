import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { ExceptionWrapper } from "@blazetrails/actionpack";
import "@blazetrails/activerecord";
import {
  LogSubscriber,
  isBlank,
  isPresent,
  IsolatedExecutionState,
  NotificationEvent as Event,
  type Logger,
} from "@blazetrails/activesupport";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Json } from "../../lib/formatters/json.js";
import { KeyValue } from "../../lib/formatters/key-value.js";
import { ActionController } from "../../lib/log-subscribers/action-controller.js";
import { Lograge } from "../../lib/lograge.js";
import { messageLogger } from "../support/logger.js";

const now = () => Date.now() / 1000;

describe("Lograge::LogSubscribers::ActionController", () => {
  let logOutput: StringIO;
  let logger: Logger;
  let subscriber: ActionController;
  let event: Event;
  const eventParams = { foo: "bar" };

  beforeEach(() => {
    logOutput = new StringIO();
    logger = messageLogger(logOutput);
    subscriber = new ActionController();
    event = new Event("process_action.action_controller", now(), now(), "2", {
      status: 200,
      controller: "HomeController",
      action: "index",
      format: "application/json",
      method: "GET",
      path: "/home?foo=bar",
      params: eventParams,
      db_runtime: 0.02,
      view_runtime: 0.01,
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
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/^My test: {.*"data"\s*:\s*"value"/);
    });

    it("combines the output of a lambda properly", () => {
      Lograge.setCustomOptions((_event) => ({ data: "value" }));

      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/^My test: {.*"data"\s*:\s*"value"/);
    });

    it("works when the method returns nil", () => {
      Lograge.setCustomOptions((_event) => null);

      subscriber.processAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe("when processing a redirect", () => {
    const redirectEvent = () =>
      new Event("redirect_to.action_controller", now(), now(), "1", {
        location: "http://example.com",
        status: 302,
      });

    it("stores the location in a thread local variable", () => {
      subscriber.redirectTo(redirectEvent());
      expect(IsolatedExecutionState.get("lograge_location")).toEqual("http://example.com");
    });
  });

  describe("when processing unpermitted parameters", () => {
    const unpermittedParametersEvent = () =>
      new Event("unpermitted_parameters.action_controller", now(), now(), "1", {
        keys: ["foo", "bar"],
      });

    it("stores the parameters in a thread local variable", () => {
      subscriber.unpermittedParameters(unpermittedParametersEvent());
      expect(IsolatedExecutionState.get("lograge_unpermitted_params")).toEqual(["foo", "bar"]);
    });
  });

  describe("when processing an action with lograge output", () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
    });

    it("includes the URL in the log output", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toContain("/home");
    });

    it("does not include the query string in the url", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).not.toContain("?foo=bar");
    });

    it("starts the log line with the HTTP method", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/^method=GET /);
    });

    it("includes the status code", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toContain("status=200 ");
    });

    it("includes the controller and action", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toContain("controller=HomeController action=index");
    });

    it("includes the duration", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/duration=[.0-9]{4,4} /);
    });

    it("includes the view rendering time", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/view=0.01 /);
    });

    it("includes the database rendering time", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/db=0.02/);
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
        subscriber.processAction(event);
        expect(logOutput.string()).toMatch(/status=404 /);
        expect(logOutput.string()).toMatch(
          /error='ActiveRecord::RecordNotFound: Record not found' /,
        );
      });
    });

    it("returns an unknown status when no status or exception is found", () => {
      event.payload.status = null;
      event.payload.exception = null;
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/status=0 /);
    });

    describe("with a redirect", () => {
      beforeEach(() => {
        IsolatedExecutionState.set("lograge_location", "http://www.example.com?key=value");
      });

      it("adds the location to the log line", () => {
        subscriber.processAction(event);
        expect(logOutput.string()).toMatch(/location=http:\/\/www.example.com/);
      });

      it("removes the thread local variable", () => {
        subscriber.processAction(event);
        expect(IsolatedExecutionState.get("lograge_location")).toBeNull();
      });
    });

    it("does not include a location by default", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).not.toContain("location=");
    });

    describe("with unpermitted_parameters", () => {
      beforeEach(() => {
        IsolatedExecutionState.set("lograge_unpermitted_params", ["florb", "blarf"]);
      });

      it("adds the unpermitted_params to the log line", () => {
        subscriber.processAction(event);
        expect(logOutput.string()).toContain('unpermitted_params=["florb", "blarf"]');
      });

      it("removes the thread local variable", () => {
        subscriber.processAction(event);
        expect(IsolatedExecutionState.get("lograge_unpermitted_params")).toBeNull();
      });
    });

    it("does not include unpermitted_params by default", () => {
      subscriber.processAction(event);
      expect(logOutput.string()).not.toContain("unpermitted_params=");
    });

    describe("with memory allocations", () => {
      it("includes allocations when available", () => {
        const eventWithAllocations = rbObjDup(event);
        Object.defineProperty(eventWithAllocations, "allocations", { get: () => 231 });

        subscriber.processAction(eventWithAllocations);
        expect(logOutput.string()).toMatch(/allocations=231/);
      });

      it("fails gracefully when allocations are unavailable", () => {
        const eventWithoutAllocations = rbObjDup(event);
        Object.defineProperty(eventWithoutAllocations, "isRespondTo", {
          value: (mid: string) => mid !== "allocations",
        });

        subscriber.processAction(eventWithoutAllocations);
        expect(logOutput.string()).not.toMatch(/allocations=/);
      });
    });
  });

  describe("with custom_options configured for lograge output", () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
    });

    it("combines the hash properly for the output", () => {
      Lograge.setCustomOptions({ data: "value" });
      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/ data=value/);
    });

    it("combines the output of a lambda properly", () => {
      Lograge.setCustomOptions((_event) => ({ data: "value" }));

      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/ data=value/);
    });

    it("works when the method returns nil", () => {
      Lograge.setCustomOptions((_event) => null);

      subscriber.processAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe('when event payload includes a "custom_payload"', () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
    });

    it("incorporates the payload correctly", () => {
      event.payload.customPayload = { data: "value" };

      subscriber.processAction(event);
      expect(logOutput.string()).toMatch(/ data=value/);
    });

    it("works when custom_payload is nil", () => {
      event.payload.customPayload = null;

      subscriber.processAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe("when custom data uses String keys that match built-in Symbol keys", () => {
    afterEach(() => {
      Lograge.setCustomOptions(null);
    });

    it("overrides the built-in value instead of logging the key twice", () => {
      Lograge.formatter = new KeyValue();
      Lograge.setCustomOptions({ controller: "home" });

      subscriber.processAction(event);

      expect(logOutput.string()).toContain(" controller=home ");
      expect(logOutput.string().match(/controller=/g)!.length).toEqual(1);
    });

    it("produces JSON without duplicate keys", () => {
      Lograge.formatter = new Json();
      Lograge.setCustomOptions((_event) => ({ status: "ok" }));

      subscriber.processAction(event);

      expect(logOutput.string().match(/"status"/g)!.length).toEqual(1);
      expect(JSON.parse(logOutput.string())).toInclude({
        status: "ok",
        controller: "HomeController",
      });
    });

    it("lets custom_payload override custom_options regardless of key type", () => {
      Lograge.formatter = new KeyValue();
      Lograge.setCustomOptions({ ":data": "from_options" });
      event.payload.customPayload = { data: "from_payload" };

      subscriber.processAction(event);

      expect(logOutput.string()).toContain("data=from_payload");
      expect(logOutput.string()).not.toContain("data=from_options");
    });

    it("does not modify a custom_options Hash", () => {
      Lograge.formatter = new KeyValue();
      const options = Object.freeze({ data: "value" });
      Lograge.setCustomOptions(options);
      event.payload.customPayload = { data: "other" };

      subscriber.processAction(event);

      expect(options).toEqual({ data: "value" });
    });
  });

  describe("with before_format configured for lograge output", () => {
    beforeEach(() => {
      Lograge.formatter = new KeyValue();
      Lograge.setBeforeFormat(null);
    });

    it("outputs correctly", () => {
      Lograge.setBeforeFormat((data, payload) => {
        const [[dataKey, dataValue]] = Object.entries(data);
        const [[payloadKey, payloadValue]] = Object.entries(payload);
        return { [dataKey]: dataValue, [payloadKey]: payloadValue };
      });

      subscriber.processAction(event);

      expect(logOutput.string()).toContain("method=GET");
      expect(logOutput.string()).toContain("status=200");
    });

    it("works if the method returns nil", () => {
      Lograge.setBeforeFormat((_data, _payload) => null);

      subscriber.processAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });
  });

  describe("with ignore configured", () => {
    beforeEach(() => {
      Lograge.ignoreNothing();
    });

    it("does not log ignored controller actions given a single ignored action", () => {
      Lograge.ignoreActions("HomeController#index");
      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("does not log ignored controller actions given a single ignored action after a custom ignore", () => {
      Lograge.ignore((_event) => false);

      Lograge.ignoreActions("HomeController#index");
      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("logs non-ignored controller actions given a single ignored action", () => {
      Lograge.ignoreActions("FooController#bar");
      subscriber.processAction(event);
      expect(isPresent(logOutput.string())).toBeTruthy();
    });

    it("does not log ignored controller actions given multiple ignored actions", () => {
      Lograge.ignoreActions(["FooController#bar", "HomeController#index", "BarController#foo"]);
      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("logs non-ignored controller actions given multiple ignored actions", () => {
      Lograge.ignoreActions(["FooController#bar", "BarController#foo"]);
      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });

    it("does not log ignored events", () => {
      Lograge.ignore((event) => event.payload.method === "GET");

      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeTruthy();
    });

    it("logs non-ignored events", () => {
      Lograge.ignore((event) => event.payload.method === "foo");

      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });

    it("does not choke on nil ignore_actions input", () => {
      Lograge.ignoreActions(null);
      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });

    it("does not choke on nil ignore input", () => {
      Lograge.ignore(null);
      subscriber.processAction(event);
      expect(isBlank(logOutput.string())).toBeFalsy();
    });
  });

  it("will fallback to ActiveSupport's logger if one isn't configured", () => {
    Lograge.formatter = new KeyValue();
    Lograge.logger = null;
    LogSubscriber.logger = logger;

    subscriber.processAction(event);

    expect(isPresent(logOutput.string())).toBeTruthy();
  });
});
