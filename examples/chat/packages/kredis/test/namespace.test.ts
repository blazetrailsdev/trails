import { afterEach, describe, expect, it } from "vitest";
import { Kredis } from "../lib/kredis.js";
import "./test-helper.js";

describe("NamespaceTest", () => {
  afterEach(() => {
    Kredis.threadNamespace = null;
  });

  it("list with per-thread namespace", async () => {
    Kredis.threadNamespace = "test-1";
    let list = await Kredis.list("mylist");
    await list.append("one");
    expect(await list.elements()).toEqual(["one"]);

    Kredis.namespace = "test-2";
    list = await Kredis.list("mylist");
    expect(await list.elements()).toEqual([]);

    Kredis.namespace = "test-1";
    list = await Kredis.list("mylist");
    expect(await list.elements()).toEqual(["one"]);
  });
});
