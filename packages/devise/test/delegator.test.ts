import { describe, expect, it } from "vitest";
import "./test-helper.js";
import { Delegator } from "../lib/delegator.js";
import { FailureApp } from "../lib/failure-app.js";

describe("DelegatorTest", () => {
  const delegator = () => new Delegator();

  it("failure_app returns default failure app if no warden options in env", () => {
    expect(delegator().failureApp({})).toBe(FailureApp);
  });

  it("failure_app returns default failure app if no scope in warden options", () => {
    expect(delegator().failureApp({ "warden.options": {} })).toBe(FailureApp);
  });

  it("failure_app returns associated failure app by scope in the given environment", () => {
    expect(delegator().failureApp({ "warden.options": { scope: "manager" } })).toBeTypeOf(
      "function",
    );
  });
});
