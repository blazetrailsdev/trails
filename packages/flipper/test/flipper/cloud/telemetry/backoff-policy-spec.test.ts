import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { env as ENV, envReplace, envUpdate } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BackoffPolicy } from "../../../../lib/cloud/telemetry/backoff-policy.js";

describe("Flipper::Cloud::Telemetry::BackoffPolicy", () => {
  let originalEnv: Record<string, string | undefined>;

  beforeEach(() => {
    originalEnv = { ...ENV };
  });

  afterEach(() => {
    envReplace(originalEnv);
  });

  describe("#initialize", () => {
    it("with no options", () => {
      const policy = new BackoffPolicy();
      expect(policy.minTimeoutMs).toEqual(30_000);
      expect(policy.maxTimeoutMs).toEqual(120_000);
      expect(policy.multiplier).toEqual(1.5);
      expect(policy.randomizationFactor).toEqual(0.5);
    });

    it("with options", () => {
      const policy = new BackoffPolicy({
        minTimeoutMs: 1234,
        maxTimeoutMs: 5678,
        multiplier: 24,
        randomizationFactor: 0.4,
      });
      expect(policy.minTimeoutMs).toEqual(1234);
      expect(policy.maxTimeoutMs).toEqual(5678);
      expect(policy.multiplier).toEqual(24);
      expect(policy.randomizationFactor).toEqual(0.4);
    });

    it("with min higher than max", () => {
      expect(() => new BackoffPolicy({ minTimeoutMs: 2, maxTimeoutMs: 1 })).toThrow(
        new ArgumentError(":min_timeout_ms (2) must be <= :max_timeout_ms (1)"),
      );
    });

    it("with invalid min_timeout_ms", () => {
      expect(() => new BackoffPolicy({ minTimeoutMs: -1 })).toThrow(
        new ArgumentError(":min_timeout_ms must be >= 0 but was -1"),
      );
    });

    it("with invalid max_timeout_ms", () => {
      expect(() => new BackoffPolicy({ maxTimeoutMs: -1 })).toThrow(
        new ArgumentError(":max_timeout_ms must be >= 0 but was -1"),
      );
    });

    it("from env", () => {
      envUpdate({
        FLIPPER_BACKOFF_MIN_TIMEOUT_MS: "1000",
        FLIPPER_BACKOFF_MAX_TIMEOUT_MS: "2000",
        FLIPPER_BACKOFF_MULTIPLIER: "1.9",
        FLIPPER_BACKOFF_RANDOMIZATION_FACTOR: "0.1",
      });

      const policy = new BackoffPolicy();
      expect(policy.minTimeoutMs).toEqual(1000);
      expect(policy.maxTimeoutMs).toEqual(2000);
      expect(policy.multiplier).toEqual(1.9);
      expect(policy.randomizationFactor).toEqual(0.1);
    });
  });

  describe("#next_interval", () => {
    it("works", () => {
      const policy = new BackoffPolicy({
        minTimeoutMs: 1_000,
        maxTimeoutMs: 10_000,
        multiplier: 2,
        randomizationFactor: 0.5,
      });

      expect(policy.nextInterval()).toBeWithinDelta(1000, 500);
      expect(policy.nextInterval()).toBeWithinDelta(2000, 1000);
      expect(policy.nextInterval()).toBeWithinDelta(4000, 2000);
      expect(policy.nextInterval()).toBeWithinDelta(8000, 4000);
    });

    it("caps maximum duration at max_timeout_secs", () => {
      const policy = new BackoffPolicy({
        minTimeoutMs: 1_000,
        maxTimeoutMs: 10_000,
        multiplier: 2,
        randomizationFactor: 0.5,
      });
      for (let i = 0; i < 10; i++) policy.nextInterval();
      expect(policy.nextInterval()).toBeWithinDelta(10_000, 10_000 * 0.1);
    });
  });

  it("can reset", () => {
    const policy = new BackoffPolicy({
      minTimeoutMs: 1_000,
      maxTimeoutMs: 10_000,
      multiplier: 2,
      randomizationFactor: 0.5,
    });
    for (let i = 0; i < 10; i++) policy.nextInterval();

    expect(policy.attempts).toEqual(10);
    policy.reset();
    expect(policy.attempts).toEqual(0);
  });
});
