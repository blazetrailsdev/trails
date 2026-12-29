/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { GuardianWithoutFromSpecified } from "../models/guardian-without-from-specified.js";
import "../test-helper.js";

describe("transitions without from specified", () => {
  let guardian: any;
  beforeEach(() => {
    guardian = new GuardianWithoutFromSpecified();
  });

  it("allows the transitions if guard succeeds", async () => {
    await expect(guardian.useGuardsWhereTheFirstFailsBang()).resolves.not.toThrow();
    expect(guardian.isGamma()).toBeTruthy();
  });
});
