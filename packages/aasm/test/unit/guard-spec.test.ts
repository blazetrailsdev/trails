/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { ComplexActiveRecordExample } from "../models/active-record/complex-active-record-example.js";
import { Guardian } from "../models/guardian.js";
import "../support/receive.js";
import { loadSchema } from "../support/schema.js";
import "../test-helper.js";

describe("per-transition guards", () => {
  let guardian: any;
  beforeEach(() => {
    guardian = new Guardian();
  });

  it("allows the transition if the guard succeeds", async () => {
    await expect(guardian.useOneGuardThatSucceedsBang()).resolves.not.toThrow();
    expect(guardian.isBeta()).toBeTruthy();
  });

  it("stops the transition if the guard fails", async () => {
    await expect(guardian.useOneGuardThatFailsBang()).rejects.toThrow(InvalidTransition);
    expect(guardian.isAlpha()).toBeTruthy();
  });

  it("allows the transition if all guards succeeds", async () => {
    await expect(guardian.useGuardsThatSucceedBang()).resolves.not.toThrow();
    expect(guardian.isBeta()).toBeTruthy();
  });

  it("stops the transition if the first guard fails", async () => {
    await expect(guardian.useGuardsWhereTheFirstFailsBang()).rejects.toThrow(InvalidTransition);
    expect(guardian.isAlpha()).toBeTruthy();
  });

  it("stops the transition if the second guard fails", async () => {
    await expect(guardian.useGuardsWhereTheSecondFailsBang()).rejects.toThrow(InvalidTransition);
    expect(guardian.isAlpha()).toBeTruthy();
  });

  describe("with params", () => {
    it("using a Proc", async () => {
      expect(guardian).toReceive("innerGuard", { with: [{ flag: true }], returns: true });
      await guardian.useProcGuardWithParams({ flag: true });
    });

    it("using a lambda", async () => {
      expect(guardian).toReceive("innerGuard", { with: [{ flag: true }], returns: true });
      await guardian.useLambdaGuardWithParams({ flag: true });
    });
  });
});

describe("event guards", () => {
  let guardian: any;
  beforeEach(() => {
    guardian = new Guardian();
  });

  it("allows the transition if the event guards succeed", async () => {
    await expect(guardian.useEventGuardsThatSucceedBang()).resolves.not.toThrow();
    expect(guardian.isBeta()).toBeTruthy();
  });

  it("allows the transition if the event and transition guards succeed", async () => {
    await expect(guardian.useEventAndTransitionGuardsThatSucceedBang()).resolves.not.toThrow();
    expect(guardian.isBeta()).toBeTruthy();
  });

  it("stops the transition if the first event guard fails", async () => {
    await expect(guardian.useEventGuardsWhereTheFirstFailsBang()).rejects.toThrow(
      InvalidTransition,
    );
    expect(guardian.isAlpha()).toBeTruthy();
  });

  it("stops the transition if the second event guard fails", async () => {
    await expect(guardian.useEventGuardsWhereTheSecondFailsBang()).rejects.toThrow(
      InvalidTransition,
    );
    expect(guardian.isAlpha()).toBeTruthy();
  });

  it("stops the transition if the transition guard fails", async () => {
    await expect(guardian.useEventAndTransitionGuardsWhereThirdFailsBang()).rejects.toThrow(
      InvalidTransition,
    );
    expect(guardian.isAlpha()).toBeTruthy();
  });
});

describe("ActiveRecord per-transition guards", () => {
  loadSchema(ComplexActiveRecordExample);

  let example: any;
  beforeEach(() => {
    example = new ComplexActiveRecordExample();
  });

  it("should be able to increment", async () => {
    expect(await example.mayIncrement()).toBe(true);
  });
});
