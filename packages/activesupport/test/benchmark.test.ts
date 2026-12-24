import { describe, it } from "vitest";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Benchmark } from "../lib/benchmark.js";
import { assertIncludes } from "../lib/testing/assertions.js";

describe("BenchmarkTest", () => {
  it("realtime", async () => {
    const time = await Benchmark.realtime(() => rbFSleep(0.01));
    assertIncludes(new Range(0.01, 0.02), time);
  });

  it("realtime millisecond", async () => {
    const ms = await Benchmark.realtime(":float_millisecond", () => rbFSleep(0.01));
    assertIncludes(new Range(10, 20), ms);
  });
});
