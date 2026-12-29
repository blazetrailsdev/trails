/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { GuardArgumentsCheck } from "../models/guard-arguments-check.js";
import "../test-helper.js";

describe("nil as first argument", () => {
  let guard: any;
  beforeEach(() => {
    guard = new GuardArgumentsCheck();
  });

  it("does not raise errors", async () => {
    await expect(guard.markAsReviewed(null, "second arg")).resolves.not.toThrow();
  });
});
