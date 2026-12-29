/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { ComplexExample } from "../models/complex-example.js";
import "../test-helper.js";

describe("on initialization", () => {
  let auth: any;
  beforeEach(() => {
    auth = new ComplexExample();
  });

  it("should be in the pending state", async () => {
    expect(auth.aasm().currentState).toBe("pending");
  });

  it("should have an activation code", async () => {
    expect(auth.hasActivationCode()).toBeTruthy();
    expect(auth.activationCode).not.toBeNull();
  });
});

describe("when being unsuspended", () => {
  let auth: any;
  beforeEach(() => {
    auth = new ComplexExample();
  });

  it("should be able to be unsuspended", async () => {
    await auth.activateBang();
    await auth.suspendBang();
    expect(await auth.mayUnsuspend()).toBe(true);
  });

  it("should not be able to be unsuspended into active", async () => {
    await auth.suspendBang();
    expect(await auth.mayUnsuspend("active")).not.toBe(true);
  });

  it("should be able to be unsuspended into active if polite", async () => {
    await auth.suspendBang();
    expect(await auth.mayWait("waiting", "please")).toBe(true);
    await auth.waitBang("please");
  });

  it("should not be able to be unsuspended into active if not polite", async () => {
    await auth.suspendBang();
    expect(await auth.mayWait("waiting")).not.toBe(true);
    expect(await auth.mayWait("waiting", "rude")).not.toBe(true);
    await expect(auth.waitBang("rude")).rejects.toThrow(InvalidTransition);
    await expect(auth.waitBang()).rejects.toThrow(InvalidTransition);
  });

  it("should not be able to be unpassified", async () => {
    await auth.activateBang();
    await auth.suspendBang();
    await auth.unsuspendBang();

    expect(await auth.mayUnpassify()).not.toBe(true);
    await expect(auth.unpassifyBang()).rejects.toThrow(InvalidTransition);
  });

  it("should be active if previously activated", async () => {
    await auth.activateBang();
    await auth.suspendBang();
    await auth.unsuspendBang();

    expect(auth.aasm().currentState).toBe("active");
  });

  it("should be pending if not previously activated, but an activation code is present", async () => {
    await auth.suspendBang();
    await auth.unsuspendBang();

    expect(auth.aasm().currentState).toBe("pending");
  });

  it("should be passive if not previously activated and there is no activation code", async () => {
    auth.activationCode = null;
    await auth.suspendBang();
    await auth.unsuspendBang();

    expect(auth.aasm().currentState).toBe("passive");
  });

  it("should be able to fire known events", async () => {
    expect(await auth.aasm().mayFireEvent("activate")).toBe(true);
  });

  it("should be able to fire event by name", async () => {
    expect(await auth.aasm().fire("activate")).toBe(true);
    expect(auth.aasm().currentState).toBe("active");
  });

  it("should be able to fire! event by name", async () => {
    expect(await auth.aasm().fireBang("activate")).toBe(true);
    expect(auth.aasm().currentState).toBe("active");
  });

  it("should not be able to fire unknown events", async () => {
    expect(await auth.aasm().mayFireEvent("unknown")).toBe(false);
  });

  it("should raise AASM::UndefinedState when firing unknown events", async () => {
    await expect(auth.aasm().fire("unknown")).rejects.toThrow("Event :unknown doesn't exist");
  });

  it("should raise AASM::UndefinedState when firing unknown bang events", async () => {
    await expect(auth.aasm().fireBang("unknown")).rejects.toThrow("Event :unknown! doesn't exist");
  });
});
