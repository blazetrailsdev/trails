import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { Slots } from "../../lib/types/slots.js";
import { stubRedisDown, times } from "../test-helper.js";

describe("SlotsTest", () => {
  let slots: Slots;

  beforeEach(async () => {
    slots = await Kredis.slots("myslots", { available: 3 });
  });

  it("reserve until no availability", async () => {
    expect(await slots.reserve()).toBeTruthy();
    expect(await slots.isAvailable()).toBeTruthy();

    expect(await slots.reserve()).toBeTruthy();
    expect(await slots.isAvailable()).toBeTruthy();

    expect(await slots.reserve()).toBeTruthy();
    expect(await slots.isAvailable()).toBeFalsy();

    expect(await slots.reserve()).toBeFalsy();
  });

  it("reserve and release", async () => {
    await slots.reserve();
    await slots.reserve();
    await slots.reserve();
    expect(await slots.isAvailable()).toBeFalsy();

    await slots.release();
    expect(await slots.isAvailable()).toBeTruthy();
  });

  it("release when slots are reserved", async () => {
    expect(await slots.release()).toBeFalsy();

    await times(3, async () => {
      expect(await slots.reserve()).toBeTruthy();
    });

    await times(3, async () => {
      expect(await slots.release()).toBeTruthy();
    });

    expect(await slots.release()).toBeFalsy();

    expect(await slots.taken()).toEqual(0);
  });

  it("reserve with block", async () => {
    expect(await slots.reserve()).toBeTruthy();
    expect(await slots.reserve()).toBeTruthy();

    expect(
      await slots.reserve(async () => {
        expect(await slots.isAvailable()).toBeFalsy();
        return false;
      }),
    ).toBeTruthy();

    expect(await slots.isAvailable()).toBeTruthy();
  });

  it("failed reserve with block", async () => {
    expect(await slots.reserve()).toBeTruthy();
    expect(await slots.reserve()).toBeTruthy();
    expect(await slots.reserve()).toBeTruthy();

    let ran = false;

    expect(await slots.reserve(() => (ran = true))).toBeFalsy();

    expect(ran).toBeFalsy();
  });

  it("reset", async () => {
    await times(3, async () => {
      expect(await slots.reserve()).toBeTruthy();
    });

    await slots.reset();

    await times(3, async () => {
      expect(await slots.reserve()).toBeTruthy();
    });
  });

  it("single slot", async () => {
    const slot = await Kredis.slot("myslot");
    expect(await slot.reserve()).toBeTruthy();
    expect(await slot.isAvailable()).toBeFalsy();
  });

  it("release single slot when reserved", async () => {
    const slot = await Kredis.slot("myslot");

    expect(await slot.release()).toBeFalsy();

    expect(await slot.reserve()).toBeTruthy();
    expect(await slot.release()).toBeTruthy();

    expect(await slot.release()).toBeFalsy();
  });

  it("failing open", async () => {
    await stubRedisDown(slots, async () => {
      expect(await slots.isAvailable()).toBeFalsy();

      expect(await slots.reserve()).toBeFalsy();

      let ran = false;
      expect(await slots.reserve(() => (ran = true))).toBeFalsy();
      expect(ran).toBeFalsy();
    });
  });

  it("exists?", async () => {
    expect(await slots.isExists()).toBeFalsy();

    await slots.reserve();
    expect(await slots.isExists()).toBeTruthy();
  });
});
