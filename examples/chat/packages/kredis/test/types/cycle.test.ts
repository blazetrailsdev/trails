import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { Cycle } from "../../lib/types/cycle.js";
import { stubRedisDown } from "../test-helper.js";

describe("CycleTest", () => {
  let cycle: Cycle;

  beforeEach(async () => {
    cycle = await Kredis.cycle("mycycle", { values: ["one", "two", "three"] });
  });

  it("next", async () => {
    expect(await cycle.value()).toEqual("one");

    await cycle.next();
    expect(await cycle.value()).toEqual("two");

    await cycle.next();
    expect(await cycle.value()).toEqual("three");

    await cycle.next();
    expect(await cycle.value()).toEqual("one");
  });

  it("failing open", async () => {
    await stubRedisDown(cycle, () => cycle.next());
    expect(await cycle.value()).toEqual("one");
  });
});
