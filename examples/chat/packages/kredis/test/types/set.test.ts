import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { Set } from "../../lib/types/set.js";
import { stubRedisDown } from "../test-helper.js";

describe("SetTest", () => {
  let set: Set;

  beforeEach(async () => {
    set = await Kredis.set("myset");
  });

  it("add", async () => {
    await set.add(["1", "2", "3"]);
    await set.push(4);
    await set.push(4);
    expect(await set.members()).toEqual(["1", "2", "3", "4"]);
  });

  it("add nothing", async () => {
    await set.add(["1", "2", "3"]);
    await set.add([]);
    expect(await set.toA()).toEqual(["1", "2", "3"]);
  });

  it("remove", async () => {
    await set.add(["1", "2", "3", "4"]);
    await set.remove([["2", "3"]]);
    await set.remove("1");
    expect(await set.members()).toEqual(["4"]);
  });

  it("remove nothing", async () => {
    await set.add(["1", "2", "3", "4"]);
    await set.remove([]);
    expect(await set.members()).toEqual(["1", "2", "3", "4"]);
  });

  it("replace", async () => {
    await set.add(["1", "2", "3", "4"]);
    await set.replace(["5", "6"]);
    expect(await set.members()).toEqual(["5", "6"]);
  });

  it("include", async () => {
    await set.add("1", "2", "3", "4");
    expect(await set.isInclude("1")).toBeTruthy();
    expect(await set.isInclude("5")).toBeFalsy();

    expect(await set.isInclude("1")).toBeTruthy();
  });

  it("size", async () => {
    await set.add(["1", "2", "3", "4"]);
    expect(await set.size()).toEqual(4);
  });

  it("take", async () => {
    await set.add("1");
    expect(await set.take()).toEqual("1");

    await set.add(["1", "2", "3", "4"]);
    expect(["1", "2", "3", "4"].includes((await set.take()) as string)).toBeTruthy();
  });

  it("clear", async () => {
    await set.add("1");
    await set.clear();
    expect(await set.members()).toEqual([]);
  });

  it("typed as floats", async () => {
    set = await Kredis.set("mylist", { typed: "float" });

    await set.add(1.5, 2.7);
    await set.push(2.7);
    expect(await set.members()).toEqual([1.5, 2.7]);

    await set.remove(2.7);
    expect(await set.members()).toEqual([1.5]);

    expect(await set.take()).toEqual(1.5);
  });

  it("failing open", async () => {
    await stubRedisDown(set, async () => {
      await set.add("1");
      expect(await set.members()).toEqual([]);
      expect(await set.size()).toEqual(0);
    });
  });

  it("exists?", async () => {
    expect(await set.isExists()).toBeFalsy();

    await set.add(["1", "2", "3"]);
    expect(await set.isExists()).toBeTruthy();
  });

  it("srandmember", async () => {
    set = await Kredis.set("mylist", { typed: "float" });
    await set.add(1.5, 2.7);

    expect([1.5, 2.7].includes(await set.sample())).toBeTruthy();
    expect((await set.sample(2)).sort()).toEqual([1.5, 2.7]);
  });

  it("smove", async () => {
    await set.add(["1", "2"]);
    const anotherSet = await Kredis.set("another_set");
    await anotherSet.add(["3"]);

    expect(await set.smove(anotherSet.key, "2")).toBeTruthy();
    expect(await set.members()).toEqual(["1"]);
    expect(await anotherSet.members()).toEqual(["2", "3"]);
  });

  it("move with set", async () => {
    await set.add(["x", "y"]);
    const anotherSet = await Kredis.set("another_set");
    await anotherSet.add(["z"]);

    expect(await set.move(anotherSet, "y")).toBeTruthy();
    expect(await set.members()).toEqual(["x"]);
    expect(await anotherSet.members()).toEqual(["y", "z"]);
  });

  it("move with key", async () => {
    await set.add(["a", "b"]);
    const anotherSet = await Kredis.set("another_set");
    await anotherSet.add(["c"]);

    expect(await set.move(anotherSet.key, "b")).toBeTruthy();
    expect(await set.members()).toEqual(["a"]);
    expect(await anotherSet.members()).toEqual(["b", "c"]);
  });

  it("default", async () => {
    set = await Kredis.set("mylist", { default: ["1", "2", "3"] });
    expect(await set.members()).toEqual(["1", "2", "3"]);
  });

  it("default is an empty array", async () => {
    set = await Kredis.set("mylist", { default: [] });
    expect(await set.members()).toEqual([]);
  });

  it("default is nil", async () => {
    set = await Kredis.set("mylist", { default: null });
    expect(await set.members()).toEqual([]);
  });

  it("default via proc", async () => {
    set = await Kredis.set("mylist", { default: () => ["3", "3", "1", "2"] });
    expect(await set.members()).toEqual(["1", "2", "3"]);
  });

  it("add with default", async () => {
    set = await Kredis.set("mylist", { typed: "integer", default: () => ["1", "2", "3"] });
    await set.add(["5", "6", "7"]);
    expect(await set.members()).toEqual([1, 2, 3, 5, 6, 7]);
  });

  it("remove with default", async () => {
    set = await Kredis.set("mylist", { default: () => ["1", "2", "3", "4"] });
    await set.remove(["2", "3"]);
    await set.remove("1");
    expect(await set.members()).toEqual(["4"]);
  });

  it("replace with default", async () => {
    set = await Kredis.set("mylist", { typed: "integer", default: () => ["1", "2", "3"] });
    await set.add(["5", "6", "7"]);
    await set.replace(["8", "9", "10"]);
    expect(await set.members()).toEqual([8, 9, 10]);
  });
});
