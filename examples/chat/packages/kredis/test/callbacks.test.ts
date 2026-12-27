import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../lib/kredis.js";
import type { Counter } from "../lib/types/counter.js";
import type { Cycle } from "../lib/types/cycle.js";
import type { Enum } from "../lib/types/enum.js";
import type { Flag } from "../lib/types/flag.js";
import type { Hash } from "../lib/types/hash.js";
import type { List } from "../lib/types/list.js";
import type { Scalar } from "../lib/types/scalar.js";
import type { Set } from "../lib/types/set.js";
import type { Slots } from "../lib/types/slots.js";
import "./test-helper.js";

describe("CallbacksTest", () => {
  let callbackCheck: unknown;

  beforeEach(() => {
    callbackCheck = null;
  });

  it("list with after_change proc callback", async () => {
    const names = await Kredis.list("names", {
      afterChange: async (list: List) => (callbackCheck = await list.elements()),
    });
    await names.append(["david", "kasper"]);

    expect(callbackCheck).toEqual(["david", "kasper"]);
  });

  it("flag with after_change proc callback", async () => {
    const special = await Kredis.flag("special", {
      afterChange: async (flag: Flag) => (callbackCheck = await flag.isMarked()),
    });
    await special.mark();

    expect(callbackCheck).toBeTruthy();
  });

  it("string with after_change proc callback", async () => {
    const address = await Kredis.string("address", {
      afterChange: async (scalar: Scalar) => (callbackCheck = await scalar.value()),
    });
    await address.setValue("Copenhagen");

    expect(callbackCheck).toEqual("Copenhagen");
  });

  it("slot with after_change proc callback", async () => {
    callbackCheck = true;
    const attention = await Kredis.slot("attention", {
      afterChange: async (slot: Slots) => (callbackCheck = await slot.isAvailable()),
    });
    await attention.reserve();

    expect(callbackCheck).toBeFalsy();
  });

  it("enum with after_change proc callback", async () => {
    const morning = await Kredis.enum("morning", {
      values: ["bright", "blue", "black"],
      default: "bright",
      afterChange: async (enum_: Enum) => (callbackCheck = await enum_.value()),
    });
    await morning.setValue("blue");

    expect(callbackCheck).toEqual("blue");
  });

  it("set with after_change proc callback", async () => {
    const vacations = await Kredis.set("vacations", {
      afterChange: async (set: Set) => (callbackCheck = await set.members()),
    });
    await vacations.add("paris");

    expect(callbackCheck).toEqual(["paris"]);
  });

  it("hash with after_change proc callback", async () => {
    const highScores = await Kredis.hash("high_scores", {
      typed: "integer",
      afterChange: async (hash: Hash) => (callbackCheck = await hash.entries()),
    });
    await highScores.update({ space_invaders: 100, pong: 42 });

    expect(callbackCheck).toEqualRuby({ space_invaders: 100, pong: 42 });
  });

  it("json with after_change proc callback", async () => {
    const settings = await Kredis.json("settings", {
      afterChange: async (json: Scalar) => (callbackCheck = await json.value()),
    });
    await settings.setValue({ color: "red", count: 2 });

    expect(callbackCheck).toEqual({ color: "red", count: 2 });
  });

  it("counter with after_change proc callback", async () => {
    const amount = await Kredis.counter("amount", {
      afterChange: async (counter: Counter) => (callbackCheck = await counter.value()),
    });
    await amount.increment();

    expect(callbackCheck).toEqual(1);
  });

  it("cycle with after_change proc callback", async () => {
    const amount = await Kredis.cycle("semaphore_light", {
      afterChange: async (cycle: Cycle) => (callbackCheck = await cycle.value()),
      values: ["green", "yellow", "red"],
    });

    await amount.next();
    expect(callbackCheck).toEqual("yellow");

    await amount.reset();
    expect(callbackCheck).toEqual("green");
  });

  it("unique list with after_change proc callback", async () => {
    const names = await Kredis.uniqueList("names", {
      afterChange: async (list: List) => (callbackCheck = await list.elements()),
    });
    await names.append(["david", "kasper"]);

    expect(callbackCheck).toEqual(["david", "kasper"]);
  });
});
