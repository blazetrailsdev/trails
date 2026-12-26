import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Benchmark } from "../lib/benchmark.js";
import { assertIncludes } from "../lib/testing/assertions.js";

describe("BenchmarkTest", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("realtime", async () => {
    const realtime = Benchmark.realtime(() => rbFSleep(0.01));
    await vi.advanceTimersByTimeAsync(100);
    const time = await realtime;
    assertIncludes(new Range(0.01, 0.02), time);
  });

  it("realtime millisecond", async () => {
    const realtime = Benchmark.realtime(":float_millisecond", () => rbFSleep(0.01));
    await vi.advanceTimersByTimeAsync(100);
    const ms = await realtime;
    assertIncludes(new Range(10, 20), ms);
  });
});
