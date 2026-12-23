import { afterEach, describe, expect, it } from "vitest";
import { NotificationEvent as Event } from "@blazetrails/activesupport";
import { Lograge } from "../lib/index.js";

describe("Lograge", () => {
  const event = new Event("process_action.action_controller", 0, 1, "id", { user: 24 });

  afterEach(() => {
    Lograge.setCustomOptions(null);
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
});
