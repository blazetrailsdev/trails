import { describe, it, expect, vi } from "vitest";
import type { TestContext } from "vitest";
import { freezeTime, travelBack, travelTo } from "../lib/testing/time-helpers.js";

import { Time } from "@blazetrails/date";
import { currentTimeInstant } from "../lib/time-travel.js";

describe("TimeTravelTest", () => {
  it("the clock resolves finer than a millisecond, as Time.now does", () => {
    let subMillisecond = false;

    for (let i = 0; i < 1_000 && !subMillisecond; i++) {
      const millisecond = Date.now();
      const first = currentTimeInstant().epochNanoseconds;
      let later = first;
      while (later === first && Date.now() === millisecond) {
        later = currentTimeInstant().epochNanoseconds;
      }
      if (later !== first && Date.now() === millisecond) subMillisecond = true;
    }

    expect(subMillisecond).toBe(true);
  });

  it("a free travelTo stubs on the running test case", (context: TestContext) => {
    travelTo(new Date(2004, 10, 24));
    expect((context.testCase as unknown as { _simpleStubs?: unknown })._simpleStubs).toBeDefined();
  });
});

describe("freeze_time arguments", () => {
  const time = Time.at(86_400);

  it("freezes with options and no block", async () => {
    freezeTime({ withUsec: true });
    try {
      const frozen = currentTimeInstant().epochNanoseconds;
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(currentTimeInstant().epochNanoseconds).toBe(frozen);
    } finally {
      travelBack();
    }
  });

  it.each<[string, (block: () => void) => void]>([
    ["block", (block) => freezeTime(block)],
    ["options, block", (block) => freezeTime({ withUsec: true }, block)],
    ["time, block", (block) => freezeTime(time, block)],
    ["time, options, block", (block) => freezeTime(time, {}, block)],
  ])("yields and travels back: %s", (_name, freeze) => {
    const block = vi.fn();
    freeze(block);
    expect(block).toHaveBeenCalledOnce();
    expect(Math.abs(Date.now() - currentTimeInstant().epochMilliseconds)).toBeLessThan(5000);
  });

  it("returns the block's value, and stays frozen until an async block settles", async () => {
    expect(freezeTime(() => "value")).toBe("value");

    const result = freezeTime(time, async () => {
      await Promise.resolve();
      return currentTimeInstant().epochMilliseconds;
    });
    expect(await result).toBe(86_400_000);
    expect(Math.abs(Date.now() - currentTimeInstant().epochMilliseconds)).toBeLessThan(5000);
  });

  it("freezes at the given time inside the block", () => {
    let seen: number | null = null;
    freezeTime(time, () => {
      seen = currentTimeInstant().epochMilliseconds;
    });
    expect(seen).toBe(86_400_000);
  });
});
