import { afterEach, describe, expect, it } from "vitest";
import { NotificationEvent as Event } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Lograge } from "../lib/index.js";
import { messageLogger } from "./support/logger.js";

describe("Lograge", () => {
  const event = new Event("process_action.action_controller", 0, 1, "id", { user: 24 });

  afterEach(() => {
    Lograge.setCustomOptions(null);
    Lograge.setBeforeFormat(null);
    Lograge.logger = null;
    Lograge.formatter = null;
    Lograge.ignoreNothing();
  });

  it("calls custom options that respond to call", () => {
    Lograge.setCustomOptions({ call: (e: Event) => ({ user: e.payload.user }) });
    expect(Lograge.customOptions(event)).toEqual({ user: 24 });
  });

  it("does not read ignore tests from the class-level writer", () => {
    Lograge.setIgnoreTests([() => true]);
    expect(Lograge.isIgnore(event)).toBe(false);
  });

  it("keeps the data when before format answers false", () => {
    Lograge.setBeforeFormat((() => false) as never);
    const data = { status: 200 };
    expect(Lograge.beforeFormat(data, {})).toBe(data);
  });

  it("logs the custom payload when custom options answer false", () => {
    const logOutput = new StringIO();
    Lograge.logger = messageLogger(logOutput);
    Lograge.formatter = new Lograge.Formatters.KeyValue();
    Lograge.setCustomOptions((() => false) as never);
    const payload = { status: 200, path: "/", customPayload: { user: 24 } };
    new Lograge.LogSubscribers.ActionController().processAction(
      new Event("process_action.action_controller", 0, 1, "id", payload),
    );
    expect(logOutput.string()).toContain("user=24");
  });

  it("logs the custom options when the custom payload is false", () => {
    const logOutput = new StringIO();
    Lograge.logger = messageLogger(logOutput);
    Lograge.formatter = new Lograge.Formatters.KeyValue();
    Lograge.setCustomOptions({ user: 24 });
    const payload = { status: 200, path: "/", customPayload: false };
    new Lograge.LogSubscribers.ActionController().processAction(
      new Event("process_action.action_controller", 0, 1, "id", payload),
    );
    expect(logOutput.string()).toContain("user=24");
  });
});
