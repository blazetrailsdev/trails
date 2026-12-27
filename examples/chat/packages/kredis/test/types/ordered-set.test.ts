import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { OrderedSet } from "../../lib/types/ordered-set.js";
import "../test-helper.js";

describe("OrderedSetTest", () => {
  let set: OrderedSet;

  beforeEach(async () => {
    set = await Kredis.orderedSet("ordered-set", { limit: 5 });
  });

  it("append", async () => {
    await set.append(["1", "2", "3"]);
    await set.append(["1", "2", "3", "4"]);
    expect(await set.elements()).toEqual(["1", "2", "3", "4"]);

    await set.push("5");
    expect(await set.elements()).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("appending the same element re-appends it", async () => {
    await set.append(["1", "2", "3"]);
    await set.append(["2"]);
    expect(await set.elements()).toEqual(["1", "3", "2"]);
  });

  it("mass append maintains ordering", async () => {
    set = await Kredis.orderedSet("ordered-set");

    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    const sample = () => {
      const pool = [...alphabet];
      return Array.from(
        { length: 10 },
        () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0],
      ).join("");
    };
    const thousandElements = Array.from({ length: 1000 }, sample);
    await set.append(thousandElements);
    expect(await set.elements()).toEqual(thousandElements);

    for (const element of thousandElements) await set.append(element);
    expect(await set.elements()).toEqual(thousandElements);
  });

  it("prepend", async () => {
    await set.prepend(["1", "2", "3"]);
    await set.prepend(["1", "2", "3", "4"]);
    expect(await set.elements()).toEqual(["4", "3", "2", "1"]);
  });

  it("append nothing", async () => {
    await set.append(["1", "2", "3"]);
    await set.append([]);
    expect(await set.elements()).toEqual(["1", "2", "3"]);
  });

  it("prepend nothing", async () => {
    await set.prepend(["1", "2", "3"]);
    await set.prepend([]);
    expect(await set.elements()).toEqual(["3", "2", "1"]);
  });

  it("typed as integers", async () => {
    set = await Kredis.orderedSet("mylist", { typed: "integer" });

    await set.append([1, 2]);
    await set.push(2);
    expect(await set.elements()).toEqual([1, 2]);

    await set.remove(2);
    expect(await set.elements()).toEqual([1]);

    await set.append(["1-a", 2]);

    expect(await set.elements()).toEqual([1, 2]);
  });

  it("exists?", async () => {
    expect(await set.isExists()).toBeFalsy();

    await set.append([1, 2]);
    expect(await set.isExists()).toBeTruthy();
  });

  it("include?", async () => {
    await set.append(["1", "2", "3", "4", "5"]);

    expect(await set.isInclude(1)).toBeTruthy();
    expect(await set.isInclude(6)).toBeFalsy();
  });

  it("appending over limit", async () => {
    await set.append(["1", "2", "3", "4", "5"]);
    await set.append(["6", "7", "8"]);
    expect(await set.elements()).toEqual(["4", "5", "6", "7", "8"]);
  });

  it("prepending over limit", async () => {
    await set.prepend(["1", "2", "3", "4", "5"]);
    await set.prepend(["6", "7", "8"]);
    expect(await set.elements()).toEqual(["8", "7", "6", "5", "4"]);
  });

  it("appending array with duplicates", async () => {
    await set.append(["1", "1", "1"]);
    expect(await set.elements()).toEqual(["1"]);
  });

  it("prepending array with duplicates", async () => {
    await set.prepend(["1", "1", "1"]);
    expect(await set.elements()).toEqual(["1"]);
  });

  it("limit can't be 0 or less", async () => {
    await expect(Kredis.orderedSet("ordered-set", { limit: -1 })).rejects.toThrow();
  });
});
