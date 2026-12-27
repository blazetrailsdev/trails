import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LogSubscriber as BaseLogSubscriber, Notifications } from "@blazetrails/activesupport";
import { TestHelper, type MockLogger } from "@blazetrails/activesupport/log-subscriber/test-helper";
import { LogSubscriber } from "../lib/kredis.js";
import "./test-helper.js";

describe("LogSubscriberTest", () => {
  const t = Object.create(TestHelper) as typeof TestHelper & { logger: MockLogger };

  beforeEach(() => {
    TestHelper.setup.call(t as never);
  });

  afterEach(() => {
    TestHelper.teardown.call(t as never);
    BaseLogSubscriber.logSubscribers().splice(0);
  });

  function instrument(name: string, payload: { message: string }): void {
    Notifications.instrument(name, payload);
    TestHelper.wait.call(t as never);
  }

  it("proxy", () => {
    BaseLogSubscriber.colorizeLogging = true;
    BaseLogSubscriber.attachTo("kredis", new LogSubscriber());

    instrument("proxy.kredis", { message: "foo" });

    expect(t.logger.logged(":debug").length).toEqual(1);
    expect(t.logger.logged(":debug").at(-1)).toMatch(
      // eslint-disable-next-line no-control-regex
      /\x1b\[1m\x1b\[33m {2}Kredis Proxy \(\d+\.\d+ms\) {2}foo\x1b\[0m/,
    );
  });

  it("migration", () => {
    BaseLogSubscriber.colorizeLogging = true;
    BaseLogSubscriber.attachTo("kredis", new LogSubscriber());

    instrument("migration.kredis", { message: "foo" });

    expect(t.logger.logged(":debug").length).toEqual(1);
    expect(t.logger.logged(":debug").at(-1)).toMatch(
      // eslint-disable-next-line no-control-regex
      /\x1b\[1m\x1b\[33m {2}Kredis Migration \(\d+\.\d+ms\) {2}foo\x1b\[0m/,
    );
  });

  it("meta", () => {
    BaseLogSubscriber.colorizeLogging = true;
    BaseLogSubscriber.attachTo("kredis", new LogSubscriber());

    instrument("meta.kredis", { message: "foo" });

    expect(t.logger.logged(":info").length).toEqual(1);
    expect(t.logger.logged(":info").at(-1)).toMatch(
      // eslint-disable-next-line no-control-regex
      /\x1b\[1m\x1b\[35m {2}Kredis {2}\(\d+\.\d+ms\) {2}foo\x1b\[0m/,
    );
  });
});
