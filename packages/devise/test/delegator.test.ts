import { describe, expect, it } from "vitest";
import "./test-helper.js";
import { Devise } from "../lib/index.js";
import { Delegator } from "../lib/delegator.js";

describe("DelegatorTest", () => {
  function delegator(): Delegator {
    return new Delegator();
  }

  it("failure_app returns default failure app if no warden options in env", () => {
    expect(delegator().failureApp({})).toBe(Devise.FailureApp);
  });

  it("failure_app returns default failure app if no scope in warden options", () => {
    expect(delegator().failureApp({ "warden.options": {} })).toBe(Devise.FailureApp);
  });

  it("failure_app returns associated failure app by scope in the given environment", () => {
    expect(delegator().failureApp({ "warden.options": { scope: "manager" } })).toBeInstanceOf(
      Function,
    );
  });
});
