import { beforeEach, describe, expect, it } from "vitest";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";

const { Memory } = Flipper.Adapters;

describe("Missing features after preloading", () => {
  let source: OperationLogger;
  let flipper: DSL;

  beforeEach(async () => {
    source = new OperationLogger(new Memory());
    flipper = Flipper.new(source);
    await flipper.enable("known");
    flipper.memoize = true;
    await flipper.preloadAll();
    source.reset();
  });

  it("serves unknown feature checks from the complete snapshot", async () => {
    expect(await flipper.isEnabled("missing")).toBe(false);
    expect(await flipper.isEnabled("another")).toBe(false);
    expect(source.count("get")).toEqual(0);
  });

  it("serves unknown feature preloads from the complete snapshot", async () => {
    const features = await flipper.preload(["missing", "another"]);
    expect(await Promise.all(features.map((feature) => feature.isEnabled()))).toEqual([
      false,
      false,
    ]);
    expect(source.count("getMulti")).toEqual(0);
    expect(source.count("get")).toEqual(0);
  });

  it("still reads flags changed locally after preloading", async () => {
    await flipper.enable("missing");
    expect(await flipper.isEnabled("missing")).toBe(true);
    expect(source.count("get")).toEqual(1);
  });

  it("reloads a known feature cleared after the complete preload", async () => {
    await flipper.get("known").clear();
    expect(await flipper.isEnabled("known")).toBe(false);
    expect(source.count("get")).toEqual(1);
  });

  it("recognizes a feature removed after the complete preload", async () => {
    await flipper.remove("known");
    expect(await flipper.isEnabled("known")).toBe(false);
  });

  it("resets the snapshot after importing flags", async () => {
    const imported = new Memory();
    await Flipper.new(imported).enable("missing");
    await flipper.import(imported);
    expect(await flipper.isEnabled("missing")).toBe(true);
  });

  it("reads the adapter when memoization is disabled", async () => {
    flipper.memoize = false;
    expect(await flipper.isEnabled("missing")).toBe(false);
    expect(source.count("get")).toEqual(1);
  });
});
