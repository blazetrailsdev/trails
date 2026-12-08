import { describe, expect, it } from "vitest";
import { ActionMailbox, VERSION, deprecator, version } from "../lib/index.js";

describe("ActionMailbox", () => {
  it("declares the action_mailbox.rb accessors at their defaults", () => {
    expect(ActionMailbox.ingress).toBeNull();
    expect(ActionMailbox.incinerate).toBe(true);
    expect(ActionMailbox.incinerateAfter.inDays()).toBe(30);
    expect(ActionMailbox.queues).toEqual({});
    expect(ActionMailbox.storageService).toBeNull();
  });

  it("answers its version and a memoized deprecator", () => {
    expect(VERSION.STRING).toBe("8.1.4.1");
    expect(version().toString()).toBe("8.1.4.1");
    expect(ActionMailbox.deprecator()).toBe(deprecator());
  });
});
