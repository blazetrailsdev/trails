/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { MultipleTransitionsThatDifferOnlyByGuard } from "../models/multiple-transitions-that-differ-only-by-guard.js";
import "../test-helper.js";

describe("multiple transitions that differ only by guard", () => {
  let job: any;
  beforeEach(() => {
    job = new MultipleTransitionsThatDifferOnlyByGuard();
  });

  it("does not follow the first transition if its guard fails", async () => {
    await expect(job.go()).resolves.not.toThrow();
  });

  it("executes the second transition's callbacks", async () => {
    await job.go();
    expect(job.executedSecond).toBeTruthy();
  });
});
