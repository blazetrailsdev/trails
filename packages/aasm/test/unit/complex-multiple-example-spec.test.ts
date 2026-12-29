/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { ComplexExampleMultiple } from "../models/complex-example.js";
import "../test-helper.js";

describe("on initialization", () => {
  let auth: any;
  beforeEach(() => {
    auth = new ComplexExampleMultiple();
  });

  it("should be in the initial state", async () => {
    expect(auth.aasm("left").currentState).toBe("pending");
    expect(auth.aasm("right").currentState).toBe("pending");
  });

  it("should have an activation code", async () => {
    expect(auth.hasActivationCode()).toBeTruthy();
    expect(auth.activationCode).toBe("12");
  });
});

describe("when being unsuspended", () => {
  let auth: any;
  beforeEach(() => {
    auth = new ComplexExampleMultiple();
  });

  it("should be able to unsuspend", async () => {
    await auth.leftActivateBang();
    await auth.leftSuspendBang();
    expect(await auth.mayLeftUnsuspend()).toBe(true);

    await auth.rightActivateBang();
    await auth.rightSuspendBang();
    expect(await auth.mayRightUnsuspend()).toBe(true);
  });

  it("should not be able to unsuspend into active", async () => {
    await auth.leftSuspendBang();
    expect(await auth.mayLeftUnsuspend("active")).not.toBe(true);

    await auth.rightActivateBang();
    await auth.rightSuspendBang();
    expect(await auth.mayRightUnsuspend("active")).toBe(true);
  });

  it("should be able to wait into waiting if polite", async () => {
    await auth.leftSuspendBang();
    expect(await auth.mayLeftWait("waiting", "please")).toBe(true);
    await auth.leftWaitBang("please");

    await auth.rightSuspendBang();
    expect(await auth.mayRightWait("waiting")).toBe(false);
    await auth.rightWaitBang("please");
  });

  it("should not be able to be unsuspended into active if not polite", async () => {
    await auth.leftSuspendBang();
    expect(await auth.mayLeftWait("waiting")).not.toBe(true);
    expect(await auth.mayLeftWait("waiting", "rude")).not.toBe(true);
    await expect(auth.leftWaitBang("rude")).rejects.toThrow(InvalidTransition);
    await expect(auth.leftWaitBang()).rejects.toThrow(InvalidTransition);
  });

  it("should not be able to be unpassified", async () => {
    await auth.leftActivateBang();
    await auth.leftSuspendBang();
    await auth.leftUnsuspendBang();

    expect(await auth.mayLeftUnpassify()).not.toBe(true);
    await expect(auth.leftUnpassifyBang()).rejects.toThrow(InvalidTransition);
  });

  it("should be active if previously activated", async () => {
    await auth.leftActivateBang();
    await auth.leftSuspendBang();
    await auth.leftUnsuspendBang();

    expect(auth.aasm("left").currentState).toBe("active");
  });

  it("should be pending if not previously activated, but an activation code is present", async () => {
    await auth.leftSuspendBang();
    await auth.leftUnsuspendBang();

    expect(auth.aasm("left").currentState).toBe("pending");
  });

  it("should be passive if not previously activated and there is no activation code", async () => {
    auth.activationCode = null;
    await auth.leftSuspendBang();
    await auth.leftUnsuspendBang();

    expect(auth.aasm("left").currentState).toBe("passive");
  });

  it("should be able to fire known events", async () => {
    expect(await auth.aasm("left").mayFireEvent("left_activate")).toBe(true);
    expect(await auth.aasm("right").mayFireEvent("right_activate")).toBe(true);
  });

  it("should not be able to fire unknown events", async () => {
    expect(await auth.aasm("left").mayFireEvent("unknown")).toBe(false);
    expect(await auth.aasm("right").mayFireEvent("unknown")).toBe(false);
  });

  it("should be able to fire event by name", async () => {
    expect(await auth.aasm("left").fire("left_activate")).toBe(true);
    expect(auth.aasm("left").currentState).toBe("active");

    expect(await auth.aasm("right").fire("right_activate")).toBe(true);
    expect(auth.aasm("right").currentState).toBe("active");
  });

  it("should be able to fire! event by name", async () => {
    expect(await auth.aasm("left").fireBang("left_activate")).toBe(true);
    expect(auth.aasm("left").currentState).toBe("active");

    expect(await auth.aasm("right").fireBang("right_activate")).toBe(true);
    expect(auth.aasm("right").currentState).toBe("active");
  });
});
