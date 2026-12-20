import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Deadline } from "../lib/deadline.js";
import { DeadlineExceededError } from "../lib/dalli.js";

describe("Dalli::Deadline", () => {
  it("counts down the time left", () => {
    const deadline = new Deadline(10);

    expect(deadline.remaining()).toBeGreaterThan(9);
    expect(deadline.remaining()).toBeLessThanOrEqual(10);
  });

  it("clamps to the time left when that is shorter", () => {
    const deadline = new Deadline(0.5);

    expect(deadline.clamp(0.1)).toBeCloseTo(0.1);
    expect(deadline.clamp(5)).toBeLessThanOrEqual(0.5);
  });

  it("raises once the deadline has passed", () => {
    const deadline = new Deadline(0);

    expect(() => deadline.clamp(1)).toThrow(DeadlineExceededError);
  });

  it("takes minimum and error", () => {
    const deadline = new Deadline(0.5);

    expect(() => deadline.clamp(1, { minimum: 1, error: ArgumentError })).toThrow(ArgumentError);
  });

  it("rejects anything but a finite number of seconds", () => {
    for (const seconds of [null, "1", NaN, Infinity]) {
      expect(() => new Deadline(seconds)).toThrow(ArgumentError);
    }
  });
});
