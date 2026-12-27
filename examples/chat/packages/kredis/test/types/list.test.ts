import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Duration } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Kredis } from "../../lib/kredis.js";
import type { List } from "../../lib/types/list.js";
import "../test-helper.js";

function midnight(days: number): Time {
  return (Duration.days(days).fromNow() as Time).midnight();
}

describe("ListTest", () => {
  let list: List;

  beforeEach(async () => {
    list = await Kredis.list("mylist");
  });

  it("append", async () => {
    await list.append(["1", "2", "3"]);
    await list.push(4);
    expect(await list.elements()).toEqual(["1", "2", "3", "4"]);
  });

  it("append nothing", async () => {
    await list.append(["1", "2", "3"]);
    await list.append([]);
    expect(await list.toA()).toEqual(["1", "2", "3"]);
  });

  it("prepend", async () => {
    await list.prepend(["1", "2", "3"]);
    await list.prepend(4);
    expect(await list.elements()).toEqual(["4", "3", "2", "1"]);
  });

  it("prepend nothing", async () => {
    await list.prepend("1", "2", "3");
    await list.prepend([]);
    expect(await list.elements()).toEqual(["3", "2", "1"]);
  });

  it("remove", async () => {
    await list.append(["1", "2", "3", "4"]);
    await list.remove(["1", "2"]);
    await list.remove(3);
    expect(await list.elements()).toEqual(["4"]);
  });

  it("clear", async () => {
    await list.append(["1", "2", "3", "4"]);
    await list.clear();
    expect(await list.elements()).toEqual([]);
  });

  it("last", async () => {
    await list.append(["1", "2", "3"]);
    expect(await list.last()).toEqual("3");
  });

  it("last(n)", async () => {
    await list.append(["1", "2", "3"]);
    expect(await list.last(2)).toEqual(["2", "3"]);
  });

  it("typed as datetime", async () => {
    list = await Kredis.list("mylist", { typed: "datetime" });

    await list.append([
      midnight(1).inTimeZone("Pacific Time (US & Canada)"),
      midnight(2).inTimeZone("UTC"),
    ]);
    expect(await list.elements()).toEqualRuby([midnight(1), midnight(2)]);

    await list.remove(midnight(2));
    expect(await list.elements()).toEqualRuby([midnight(1)]);
  });

  it("exists?", async () => {
    expect(await list.isExists()).toBeFalsy();

    await list.append(["1", "2", "3"]);
    expect(await list.isExists()).toBeTruthy();
  });

  it("ltrim", async () => {
    await list.append(["1", "2", "3", "4"]);
    await list.ltrim(-3, -2);
    expect(await list.elements()).toEqual(["2", "3"]);
  });

  it("default", async () => {
    list = await Kredis.list("mylist", { default: ["1", "2", "3"] });

    expect(await list.elements()).toEqual(["1", "2", "3"]);
  });

  it("default empty array", async () => {
    list = await Kredis.list("mylist", { default: [] });

    expect(await list.elements()).toEqual([]);
  });

  it("default with nil", async () => {
    list = await Kredis.list("mylist", { default: null });

    expect(await list.elements()).toEqual([]);
  });

  it("default via proc", async () => {
    list = await Kredis.list("mylist", { default: () => ["1", "2", "3"] });

    expect(await list.elements()).toEqual(["1", "2", "3"]);
  });

  it("append with default", async () => {
    list = await Kredis.list("mylist", { default: () => ["1"] });
    await list.append(["2", "3"]);
    await list.append(4);
    expect(await list.elements()).toEqual(["1", "2", "3", "4"]);
  });

  it("prepend with default", async () => {
    list = await Kredis.list("mylist", { default: () => ["1"] });
    await list.prepend(["2", "3"]);
    await list.prepend(4);
    expect(await list.elements()).toEqual(["4", "3", "2", "1"]);
  });

  it("remove with default", async () => {
    list = await Kredis.list("mylist", { default: () => ["1", "2", "3", "4"] });
    await list.remove(["1", "2"]);
    await list.remove(3);
    expect(await list.elements()).toEqual(["4"]);
  });

  it("concurrent initialization with default", async () => {
    const threads = Array.from(
      { length: 5 },
      (_, i) =>
        new Thread(async () => (await Kredis.list("mylist", { default: [10, 20, 30] })).append(i)),
    );
    for (const thread of threads) await thread.join();

    expect(
      ((await (await Kredis.list("mylist", { typed: "integer" })).toA()) as number[]).sort(
        (a, b) => a - b,
      ),
    ).toEqual([0, 1, 2, 3, 4, 10, 20, 30]);
  });
});
