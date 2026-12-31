import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Adapter, AdapterClassMethods, GatesHash } from "../adapter.js";
import type { DSL } from "../dsl.js";
import type { Feature } from "../feature.js";
import { Flipper } from "../flipper.js";
import type { Gate } from "../gate.js";

type AdapterClass = Adapter["constructor"] & AdapterClassMethods;

/** @noRailsEquivalent PERMANENT */
export function sharedAdapterTests(newAdapter: () => Adapter | Promise<Adapter>): void {
  let adapter: Adapter;
  let flipper: DSL;
  let feature: Feature;
  let booleanGate: Gate;
  let groupGate: Gate;
  let expressionGate: Gate;
  let actorGate: Gate;
  let actorsGate: Gate;
  let timeGate: Gate;

  beforeEach(async () => {
    adapter = await newAdapter();
    flipper = Flipper.new(adapter);
    feature = flipper.get("stats");
    booleanGate = feature.gate("boolean")!;
    groupGate = feature.gate("group")!;
    expressionGate = feature.gate("expression")!;
    actorGate = feature.gate("actor")!;
    actorsGate = feature.gate("percentage_of_actors")!;
    timeGate = feature.gate("percentage_of_time")!;

    Flipper.register("admins", (actor) => rbObjRespondTo(actor, "isAdmin") && actor.isAdmin());

    Flipper.register(
      "early_access",
      (actor) => rbObjRespondTo(actor, "isEarlyAccess") && actor.isEarlyAccess(),
    );
  });

  afterEach(() => {
    Flipper.unregisterGroups();
  });

  it("has name that is a symbol", async () => {
    expect(adapter.name).not.toHaveLength(0);
    expect(adapter.name).toBeTypeOf("string");
  });

  it("has included the flipper adapter module", async () => {
    expect(rbModAncestors(adapter.constructor)).toContain(Flipper.Adapter);
  });

  it("knows how to get adapter from source", async () => {
    const adapter = new Flipper.Adapters.Memory();
    const flipper = Flipper.new(adapter);

    expect(
      rbModAncestors((adapter.constructor as AdapterClass).from(adapter).constructor),
    ).toContain(Flipper.Adapter);
    expect(
      rbModAncestors((adapter.constructor as AdapterClass).from(flipper).constructor),
    ).toContain(Flipper.Adapter);
  });

  it("returns correct default values for gates if none are enabled", async () => {
    expect(
      rbEqual(await adapter.get(feature), (adapter.constructor as AdapterClass).defaultConfig()),
    ).toBe(true);
    expect(rbEqual(await adapter.get(feature), adapter.defaultConfig())).toBe(true);
  });

  it("can enable disable and get value for boolean gate", async () => {
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect((await adapter.get(feature)).boolean).toEqual("true");
    expect(await adapter.disable(feature, booleanGate, new Flipper.Types.Boolean(false))).toEqual(
      true,
    );
    expect((await adapter.get(feature)).boolean ?? null).toBeNull();
  });

  it("fully disables all enabled things when boolean gate disabled", async () => {
    const actor22 = new Flipper.Actor("22");
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await adapter.enable(feature, actorGate, new Flipper.Types.Actor(actor22))).toEqual(
      true,
    );
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45))).toEqual(
      true,
    );
    expect(await adapter.disable(feature, booleanGate, new Flipper.Types.Boolean(false))).toEqual(
      true,
    );
    expect(rbEqual(await adapter.get(feature), adapter.defaultConfig())).toBe(true);
  });

  it("can enable disable and get value for expression gate", async () => {
    const basicExpression = Flipper.property("plan").eq("basic");
    const ageExpression = Flipper.property("age").gte(21);
    const anyExpression = Flipper.any(basicExpression, ageExpression);

    expect(await adapter.enable(feature, expressionGate, anyExpression)).toEqual(true);
    let result = await adapter.get(feature);
    expect(result.expression).toEqual(anyExpression.value);

    expect(await adapter.enable(feature, expressionGate, basicExpression)).toEqual(true);
    result = await adapter.get(feature);
    expect(result.expression).toEqual(basicExpression.value);

    expect(await adapter.disable(feature, expressionGate, basicExpression)).toEqual(true);
    result = await adapter.get(feature);
    expect(result.expression ?? null).toBeNull();
  });

  it("can enable disable get value for group gate", async () => {
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await adapter.enable(feature, groupGate, flipper.group("early_access"))).toEqual(true);

    let result = await adapter.get(feature);
    expect(rbEqual(result.groups, new Set(["admins", "early_access"]))).toBe(true);

    expect(await adapter.disable(feature, groupGate, flipper.group("early_access"))).toEqual(true);
    result = await adapter.get(feature);
    expect(rbEqual(result.groups, new Set(["admins"]))).toBe(true);

    expect(await adapter.disable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    result = await adapter.get(feature);
    expect(rbEqual(result.groups, new Set())).toBe(true);
  });

  it("can enable disable and get value for an actor gate", async () => {
    const actor22 = new Flipper.Actor("22");
    const actorAsdf = new Flipper.Actor("asdf");

    expect(await feature.enable(actor22)).toEqual(true);
    expect(await feature.enable(actorAsdf)).toEqual(true);

    expect(await feature.isEnabled(actor22)).toBeTruthy();
    expect(await feature.isEnabled(actorAsdf)).toBeTruthy();

    expect(await feature.disable(actor22)).toEqual(true);
    expect(await feature.isEnabled(actor22)).toBeFalsy();
    expect(await feature.isEnabled(actorAsdf)).toBeTruthy();

    expect(await feature.disable(actorAsdf)).toEqual(true);
    expect(await feature.isEnabled(actor22)).toBeFalsy();
    expect(await feature.isEnabled(actorAsdf)).toBeFalsy();
  });

  it("can enable disable get value for percentage of actors gate", async () => {
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(15)),
    ).toEqual(true);
    let result = await adapter.get(feature);
    expect(result.percentage_of_actors).toEqual("15");

    expect(
      await adapter.disable(feature, actorsGate, new Flipper.Types.PercentageOfActors(0)),
    ).toEqual(true);
    result = await adapter.get(feature);
    expect(result.percentage_of_actors).toEqual("0");
  });

  it("can enable percentage of actors gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(percentage)),
      ).toEqual(true);
      const result = await adapter.get(feature);
      expect(result.percentage_of_actors).toEqual(String(percentage));
    }
  });

  it("can disable percentage of actors gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await adapter.disable(
          feature,
          actorsGate,
          new Flipper.Types.PercentageOfActors(percentage),
        ),
      ).toEqual(true);
      const result = await adapter.get(feature);
      expect(result.percentage_of_actors).toEqual(String(percentage));
    }
  });

  it("can enable disable and get value for percentage of time gate", async () => {
    expect(await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(10))).toEqual(
      true,
    );
    let result = await adapter.get(feature);
    expect(result.percentage_of_time).toEqual("10");

    expect(await adapter.disable(feature, timeGate, new Flipper.Types.PercentageOfTime(0))).toEqual(
      true,
    );
    result = await adapter.get(feature);
    expect(result.percentage_of_time).toEqual("0");
  });

  it("can enable percentage of time gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(percentage)),
      ).toEqual(true);
      const result = await adapter.get(feature);
      expect(result.percentage_of_time).toEqual(String(percentage));
    }
  });

  it("can disable percentage of time gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await adapter.disable(feature, timeGate, new Flipper.Types.PercentageOfTime(percentage)),
      ).toEqual(true);
      const result = await adapter.get(feature);
      expect(result.percentage_of_time).toEqual(String(percentage));
    }
  });

  it("converts boolean value to a string", async () => {
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    const result = await adapter.get(feature);
    expect(result.boolean).toEqual("true");
  });

  it("converts the actor value to a string", async () => {
    const actor = new Flipper.Actor(22);
    expect(await feature.isEnabled(actor)).toBeFalsy();
    await feature.enableActor(actor);
    expect(await feature.isEnabled(actor)).toBeTruthy();
  });

  it("converts group value to a string", async () => {
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    const result = await adapter.get(feature);
    expect(rbEqual(result.groups, new Set(["admins"]))).toBe(true);
  });

  it("converts percentage of time integer value to a string", async () => {
    expect(await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(10))).toEqual(
      true,
    );
    const result = await adapter.get(feature);
    expect(result.percentage_of_time).toEqual("10");
  });

  it("converts percentage of actors integer value to a string", async () => {
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(10)),
    ).toEqual(true);
    const result = await adapter.get(feature);
    expect(result.percentage_of_actors).toEqual("10");
  });

  it("can add remove and list known features", async () => {
    expect(rbEqual(await adapter.features(), new Set())).toBe(true);

    expect(await adapter.add(flipper.get("stats"))).toEqual(true);
    expect(rbEqual(await adapter.features(), new Set(["stats"]))).toBe(true);

    expect(await adapter.add(flipper.get("search"))).toEqual(true);
    expect(rbEqual(await adapter.features(), new Set(["stats", "search"]))).toBe(true);

    expect(await adapter.remove(flipper.get("stats"))).toEqual(true);
    expect(rbEqual(await adapter.features(), new Set(["search"]))).toBe(true);

    expect(await adapter.remove(flipper.get("search"))).toEqual(true);
    expect(rbEqual(await adapter.features(), new Set())).toBe(true);
  });

  it("clears all the gate values for the feature on remove", async () => {
    const actor22 = new Flipper.Actor("22");
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await adapter.enable(feature, actorGate, new Flipper.Types.Actor(actor22))).toEqual(
      true,
    );
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45))).toEqual(
      true,
    );

    expect(await adapter.remove(feature)).toEqual(true);

    expect(rbEqual(await adapter.get(feature), adapter.defaultConfig())).toBe(true);
  });

  it("can clear all the gate values for a feature", async () => {
    const actor22 = new Flipper.Actor("22");
    await adapter.add(feature);
    expect(await adapter.features()).toContain(feature.key);

    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await adapter.enable(feature, actorGate, new Flipper.Types.Actor(actor22))).toEqual(
      true,
    );
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45))).toEqual(
      true,
    );

    expect(await adapter.clear(feature)).toEqual(true);
    expect(await adapter.features()).toContain(feature.key);
    expect(rbEqual(await adapter.get(feature), adapter.defaultConfig())).toBe(true);
  });

  it("does not complain clearing a feature that does not exist in adapter", async () => {
    expect(await adapter.clear(flipper.get("stats"))).toEqual(true);
  });

  it("can get multiple features", async () => {
    expect(await adapter.add(flipper.get("stats"))).toBeTruthy();
    expect(
      await adapter.enable(flipper.get("stats"), booleanGate, new Flipper.Types.Boolean()),
    ).toBeTruthy();
    expect(await adapter.add(flipper.get("search"))).toBeTruthy();

    const result = await adapter.getMulti([
      flipper.get("stats"),
      flipper.get("search"),
      flipper.get("other"),
    ]);
    expect(result).toBeInstanceOf(Object);

    const stats = result.stats;
    const search = result.search;
    const other = result.other;
    expect(rbEqual(stats, { ...adapter.defaultConfig(), boolean: "true" })).toBe(true);
    expect(rbEqual(search, adapter.defaultConfig())).toBe(true);
    expect(rbEqual(other, adapter.defaultConfig())).toBe(true);
  });

  it("can get all features", async () => {
    expect(await adapter.add(flipper.get("stats"))).toBeTruthy();
    expect(
      await adapter.enable(flipper.get("stats"), booleanGate, new Flipper.Types.Boolean()),
    ).toBeTruthy();
    expect(await adapter.add(flipper.get("search"))).toBeTruthy();
    await flipper.enable("analytics", Flipper.property("plan").eq("pro"));

    const result = (await adapter.getAll()) as Record<string, GatesHash>;

    expect(result).toBeInstanceOf(Object);
    expect(rbEqual(result.stats, { ...adapter.defaultConfig(), boolean: "true" })).toBe(true);
    expect(rbEqual(result.search, adapter.defaultConfig())).toBe(true);
    expect(
      rbEqual(result.analytics, {
        ...adapter.defaultConfig(),
        expression: { Equal: [{ Property: ["plan"] }, "pro"] },
      }),
    ).toBe(true);
  });

  it("includes explicitly disabled features when getting all features", async () => {
    await flipper.enable("stats");
    await flipper.enable("search");
    await flipper.disable("search");

    const result = (await adapter.getAll()) as Record<string, GatesHash>;
    expect(Object.keys(result).sort()).toEqual(["search", "stats"]);
  });

  it("can double enable an actor without error", async () => {
    const actor = new Flipper.Actor("Flipper::Actor;22");
    expect(await feature.enable(actor)).toEqual(true);
    expect(await feature.enable(actor)).toEqual(true);
    expect(await feature.isEnabled(actor)).toBeTruthy();
  });

  it("can double enable a group without error", async () => {
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(rbEqual((await adapter.get(feature)).groups, new Set(["admins"]))).toBe(true);
  });

  it("can double enable percentage without error", async () => {
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
  });

  it("can double enable without error", async () => {
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
  });

  it("can get all features when there are none", async () => {
    const expected = {};
    expect(rbEqual(await adapter.features(), new Set())).toBe(true);
    expect(await adapter.getAll()).toEqual(expected);
  });

  it("clears other gate values on enable", async () => {
    const actor = new Flipper.Actor("Flipper::Actor;22");
    expect(
      await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(25))).toEqual(
      true,
    );
    expect(await adapter.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await adapter.enable(feature, actorGate, new Flipper.Types.Actor(actor))).toEqual(true);
    expect(await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean(true))).toEqual(
      true,
    );
    expect(
      rbEqual(await adapter.get(feature), { ...adapter.defaultConfig(), boolean: "true" }),
    ).toBe(true);
  });

  it("can import and export", async () => {
    const source = new Flipper.Adapters.Memory();
    const sourceFlipper = Flipper.new(source);
    await sourceFlipper.enable("stats");
    const export_ = await source.export();

    if (await adapter.import(export_)) {
      expect(await flipper.get("stats").isEnabled()).toBeTruthy();
    } else {
      expect(await flipper.get("stats").isEnabled()).toBeFalsy();
    }
  });
}
