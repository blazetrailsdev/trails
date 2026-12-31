import { rbModName } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Feature } from "../../../../lib/feature.js";
import { Flipper } from "../../../../lib/flipper.js";
import type { GateValues } from "../../../../lib/gate-values.js";

const describedClass = Flipper.Adapters.Sync.FeatureSynchronizer;

describe("Flipper::Adapters::Sync::FeatureSynchronizer", () => {
  let adapter: InstanceType<typeof Flipper.Adapters.Memory>;
  let feature: Feature;

  beforeEach(() => {
    adapter = new Flipper.Adapters.Memory();
    feature = Flipper.new(adapter).get("search");
  });

  const sync = async (remote: ConstructorParameters<typeof GateValues>[0]) => {
    const enable = vi.spyOn(adapter, "enable");
    const disable = vi.spyOn(adapter, "disable");
    await new describedClass(
      feature,
      await feature.gateValues(),
      new Flipper.GateValues(remote),
    ).call();
    return [enable.mock.calls.length, disable.mock.calls.length];
  };

  it("is named by its Ruby path", () => {
    expect(rbModName(describedClass)).toBe("Flipper::Adapters::Sync::FeatureSynchronizer");
  });

  it("mirrors a remote expression with an empty group, which a public enable refuses", async () => {
    await expect(feature.enableExpression({ Any: [] })).rejects.toThrow(/empty Any\/All groups/);
    await feature.enableExpression(Flipper.property("plan").eq("basic"));

    expect(await sync({ expression: { Any: [] } })).toEqual([1, 0]);
    expect(await feature.expressionValue()).toEqual({ Any: [] });
  });

  it("replaces a local boolean with the remote's conditions", async () => {
    await feature.enable();

    await sync({
      actors: new Set(["1"]),
      groups: new Set(["staff"]),
      percentage_of_actors: 15,
      percentage_of_time: 10,
    });

    expect(await adapter.get(feature)).toEqual({
      ...adapter.defaultConfig(),
      actors: new Set(["1"]),
      groups: new Set(["staff"]),
      percentage_of_actors: "15",
      percentage_of_time: "10",
    });
  });

  it("removes actors, groups and an expression the remote lacks", async () => {
    await feature.enableActor(new Flipper.Actor("1"));
    await feature.enableActor(new Flipper.Actor("2"));
    await feature.enableGroup("staff");
    await feature.enableExpression(Flipper.property("plan").eq("basic"));

    expect(await sync({ actors: new Set(["1"]) })).toEqual([0, 3]);
    expect(await feature.actorsValue()).toEqual(new Set(["1"]));
    expect(await feature.groupsValue()).toEqual(new Set());
    expect(await feature.expressionValue()).toBeNull();
  });

  it("follows the remote boolean, and writes nothing once in sync", async () => {
    expect(await sync({ boolean: true })).toEqual([1, 0]);
    expect(await feature.isEnabled()).toBe(true);
    vi.restoreAllMocks();
    expect(await sync({ boolean: true })).toEqual([0, 0]);

    expect(await sync({})).toEqual([0, 1]);
    expect(await feature.isEnabled()).toBe(false);
    vi.restoreAllMocks();
    expect(await sync({})).toEqual([0, 0]);
  });
});
