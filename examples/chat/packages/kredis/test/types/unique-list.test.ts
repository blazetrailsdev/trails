import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { UniqueList } from "../../lib/types/unique-list.js";
import "../test-helper.js";

describe("UniqueListTest", () => {
  let list: UniqueList;

  beforeEach(async () => {
    list = await Kredis.uniqueList("myuniquelist", { limit: 5 });
  });

  it("append", async () => {
    await list.append(["1", "2", "3"]);
    await list.append(["1", "2", "3", "4"]);
    expect(await list.elements()).toEqual(["1", "2", "3", "4"]);

    await list.push("5");
    expect(await list.elements()).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("prepend", async () => {
    await list.prepend(["1", "2", "3"]);
    await list.prepend(["1", "2", "3", "4"]);
    expect(await list.elements()).toEqual(["4", "3", "2", "1"]);
  });

  it("append nothing", async () => {
    await list.append(["1", "2", "3"]);
    await list.append([]);
    expect(await list.elements()).toEqual(["1", "2", "3"]);
  });

  it("prepend nothing", async () => {
    await list.prepend(["1", "2", "3"]);
    await list.prepend([]);
    expect(await list.elements()).toEqual(["3", "2", "1"]);
  });

  it("typed as integers", async () => {
    list = await Kredis.uniqueList("mylist", { typed: "integer" });

    await list.append([1, 2]);
    await list.push(2);
    expect(await list.elements()).toEqual([1, 2]);

    await list.remove(2);
    expect(await list.elements()).toEqual([1]);

    await list.append(["1-a", 2]);

    expect(await list.elements()).toEqual([1, 2]);
  });

  it("exists?", async () => {
    expect(await list.isExists()).toBeFalsy();

    await list.append([1, 2]);
    expect(await list.isExists()).toBeTruthy();
  });

  it("appending over limit", async () => {
    await list.append(["1", "2", "3", "4", "5"]);
    await list.append(["6", "7", "8"]);
    expect(await list.elements()).toEqual(["4", "5", "6", "7", "8"]);
  });

  it("prepending over limit", async () => {
    await list.prepend(["1", "2", "3", "4", "5"]);
    await list.prepend(["6", "7", "8"]);
    expect(await list.elements()).toEqual(["8", "7", "6", "5", "4"]);
  });

  it("appending array with duplicates", async () => {
    await list.append(["1", "1", "1"]);
    expect(await list.elements()).toEqual(["1"]);
  });

  it("prepending array with duplicates", async () => {
    await list.prepend(["1", "1", "1"]);
    expect(await list.elements()).toEqual(["1"]);
  });

  it("default", async () => {
    list = await Kredis.uniqueList("myuniquelist", { default: ["1", "2", "3"] });

    expect(await list.elements()).toEqual(["1", "2", "3"]);
  });

  it("default via proc", async () => {
    list = await Kredis.uniqueList("myuniquelist", { default: () => ["1", "2", "3", "3"] });

    expect(await list.elements()).toEqual(["1", "2", "3"]);
  });

  it("prepend with default", async () => {
    list = await Kredis.uniqueList("myuniquelist", { default: ["1", "2", "3"] });
    await list.prepend(["6", "7", "8"]);
    expect(await list.elements()).toEqual(["8", "7", "6", "1", "2", "3"]);
  });
});
