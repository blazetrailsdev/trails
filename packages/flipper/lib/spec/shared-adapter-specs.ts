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
export function aFlipperAdapter(newSubject: () => Adapter | Promise<Adapter>): void {
  let subject: Adapter;
  let flipper: DSL;
  let feature: Feature;
  let booleanGate: Gate;
  let expressionGate: Gate;
  let groupGate: Gate;
  let actorGate: Gate;
  let actorsGate: Gate;
  let timeGate: Gate;

  beforeEach(async () => {
    subject = await newSubject();
    flipper = Flipper.new(subject);
    feature = flipper.get("stats");
    booleanGate = feature.gate("boolean")!;
    expressionGate = feature.gate("expression")!;
    groupGate = feature.gate("group")!;
    actorGate = feature.gate("actor")!;
    actorsGate = feature.gate("percentage_of_actors")!;
    timeGate = feature.gate("percentage_of_time")!;
  });

  beforeEach(() => {
    Flipper.register("admins", (actor) => rbObjRespondTo(actor, "isAdmin") && actor.isAdmin());

    Flipper.register(
      "early_access",
      (actor) => rbObjRespondTo(actor, "isEarlyAccess") && actor.isEarlyAccess(),
    );
  });

  afterEach(() => {
    Flipper.unregisterGroups();
  });

  it("has name that is a symbol", () => {
    expect(subject.name).not.toBeNull();
    expect(subject.name).toBeTypeOf("string");
  });

  it("has included the flipper adapter module", () => {
    expect(rbModAncestors(subject.constructor)).toContain(Flipper.Adapter);
  });

  it("knows how to get adapter from source", () => {
    const adapter = new Flipper.Adapters.Memory();
    const flipper = Flipper.new(adapter);
    expect(
      rbModAncestors((subject.constructor as AdapterClass).from(adapter).constructor),
    ).toContain(Flipper.Adapter);
    expect(
      rbModAncestors((subject.constructor as AdapterClass).from(flipper).constructor),
    ).toContain(Flipper.Adapter);
  });

  it("returns correct default values for the gates if none are enabled", async () => {
    expect(
      rbEqual(await subject.get(feature), (subject.constructor as AdapterClass).defaultConfig()),
    ).toBe(true);
    expect(rbEqual(await subject.get(feature), subject.defaultConfig())).toBe(true);
  });

  it("can enable, disable and get value for boolean gate", async () => {
    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);

    let result = await subject.get(feature);
    expect(result.boolean).toEqual("true");

    expect(await subject.disable(feature, booleanGate, new Flipper.Types.Boolean(false))).toEqual(
      true,
    );

    result = await subject.get(feature);
    expect(result.boolean ?? null).toEqual(null);
  });

  it("fully disables all enabled things when boolean gate disabled", async () => {
    const actor22 = new Flipper.Actor("22");
    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await subject.enable(feature, actorGate, new Flipper.Types.Actor(actor22))).toEqual(
      true,
    );
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45))).toEqual(
      true,
    );

    expect(await subject.disable(feature, booleanGate, new Flipper.Types.Boolean(false))).toEqual(
      true,
    );
    expect(rbEqual(await subject.get(feature), subject.defaultConfig())).toBe(true);
  });

  it("can enable, disable and get value for expression gate", async () => {
    const basicExpression = Flipper.property("plan").eq("basic");
    const ageExpression = Flipper.property("age").gte(21);
    const anyExpression = Flipper.any(basicExpression, ageExpression);

    expect(await subject.enable(feature, expressionGate, anyExpression)).toEqual(true);
    let result = await subject.get(feature);
    expect(result.expression).toEqual(anyExpression.value);

    expect(await subject.enable(feature, expressionGate, basicExpression)).toEqual(true);
    result = await subject.get(feature);
    expect(result.expression).toEqual(basicExpression.value);

    expect(await subject.disable(feature, expressionGate, basicExpression)).toEqual(true);
    result = await subject.get(feature);
    expect(result.expression ?? null).toBeNull();
  });

  it("can enable, disable and get value for group gate", async () => {
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await subject.enable(feature, groupGate, flipper.group("early_access"))).toEqual(true);

    let result = await subject.get(feature);
    expect(rbEqual(result.groups, new Set(["admins", "early_access"]))).toBe(true);

    expect(await subject.disable(feature, groupGate, flipper.group("early_access"))).toEqual(true);
    result = await subject.get(feature);
    expect(rbEqual(result.groups, new Set(["admins"]))).toBe(true);

    expect(await subject.disable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    result = await subject.get(feature);
    expect(rbEqual(result.groups, new Set())).toBe(true);
  });

  it("can enable, disable and get value for actor gate", async () => {
    const actor22 = new Flipper.Actor("22");
    const actorAsdf = new Flipper.Actor("asdf");

    expect(await feature.enable(actor22)).toBe(true);
    expect(await feature.enable(actorAsdf)).toBe(true);

    expect(await feature.isEnabled(actor22)).toBeTruthy();
    expect(await feature.isEnabled(actorAsdf)).toBeTruthy();

    expect(await feature.disable(actor22)).toBe(true);
    expect(await feature.isEnabled(actor22)).toBeFalsy();
    expect(await feature.isEnabled(actorAsdf)).toBeTruthy();

    expect(await feature.disable(actorAsdf)).toEqual(true);
    expect(await feature.isEnabled(actor22)).toBeFalsy();
    expect(await feature.isEnabled(actorAsdf)).toBeFalsy();
  });

  it("can enable, disable and get value for percentage of actors gate", async () => {
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(15)),
    ).toEqual(true);
    let result = await subject.get(feature);
    expect(result.percentage_of_actors).toEqual("15");

    expect(
      await subject.disable(feature, actorsGate, new Flipper.Types.PercentageOfActors(0)),
    ).toEqual(true);
    result = await subject.get(feature);
    expect(result.percentage_of_actors).toEqual("0");
  });

  it("can enable percentage of actors gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(percentage)),
      ).toEqual(true);
      const result = await subject.get(feature);
      expect(result.percentage_of_actors).toEqual(String(percentage));
    }
  });

  it("can disable percentage of actors gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await subject.disable(
          feature,
          actorsGate,
          new Flipper.Types.PercentageOfActors(percentage),
        ),
      ).toEqual(true);
      const result = await subject.get(feature);
      expect(result.percentage_of_actors).toEqual(String(percentage));
    }
  });

  it("can enable, disable and get value for percentage of time gate", async () => {
    expect(await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(10))).toEqual(
      true,
    );
    let result = await subject.get(feature);
    expect(result.percentage_of_time).toEqual("10");

    expect(await subject.disable(feature, timeGate, new Flipper.Types.PercentageOfTime(0))).toEqual(
      true,
    );
    result = await subject.get(feature);
    expect(result.percentage_of_time).toEqual("0");
  });

  it("can enable percentage of time gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(percentage)),
      ).toEqual(true);
      const result = await subject.get(feature);
      expect(result.percentage_of_time).toEqual(String(percentage));
    }
  });

  it("can disable percentage of time gate many times and consistently return values", async () => {
    for (let percentage = 1; percentage <= 100; percentage++) {
      expect(
        await subject.disable(feature, timeGate, new Flipper.Types.PercentageOfTime(percentage)),
      ).toEqual(true);
      const result = await subject.get(feature);
      expect(result.percentage_of_time).toEqual(String(percentage));
    }
  });

  it("converts boolean value to a string", async () => {
    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    const result = await subject.get(feature);
    expect(result.boolean).toEqual("true");
  });

  it("converts the actor value to a string", async () => {
    const actor = new Flipper.Actor(22);
    expect(await feature.isEnabled(actor)).toBeFalsy();
    await feature.enableActor(actor);
    expect(await feature.isEnabled(actor)).toBeTruthy();
  });

  it("converts group value to a string", async () => {
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    const result = await subject.get(feature);
    expect(rbEqual(result.groups, new Set(["admins"]))).toBe(true);
  });

  it("converts percentage of time integer value to a string", async () => {
    expect(await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(10))).toEqual(
      true,
    );
    const result = await subject.get(feature);
    expect(result.percentage_of_time).toEqual("10");
  });

  it("converts percentage of actors integer value to a string", async () => {
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(10)),
    ).toEqual(true);
    const result = await subject.get(feature);
    expect(result.percentage_of_actors).toEqual("10");
  });

  it("can add, remove and list known features", async () => {
    expect(rbEqual(await subject.features(), new Set())).toBe(true);

    expect(await subject.add(flipper.get("stats"))).toEqual(true);
    expect(rbEqual(await subject.features(), new Set(["stats"]))).toBe(true);

    expect(await subject.add(flipper.get("search"))).toEqual(true);
    expect(rbEqual(await subject.features(), new Set(["stats", "search"]))).toBe(true);

    expect(await subject.remove(flipper.get("stats"))).toEqual(true);
    expect(rbEqual(await subject.features(), new Set(["search"]))).toBe(true);

    expect(await subject.remove(flipper.get("search"))).toEqual(true);
    expect(rbEqual(await subject.features(), new Set())).toBe(true);
  });

  it("clears all the gate values for the feature on remove", async () => {
    const actor22 = new Flipper.Actor("22");
    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await subject.enable(feature, actorGate, new Flipper.Types.Actor(actor22))).toEqual(
      true,
    );
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45))).toEqual(
      true,
    );

    expect(await subject.remove(feature)).toEqual(true);

    expect(rbEqual(await subject.get(feature), subject.defaultConfig())).toBe(true);
  });

  it("can clear all the gate values for a feature", async () => {
    const actor22 = new Flipper.Actor("22");
    await subject.add(feature);
    expect(await subject.features()).toContain(feature.key);

    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await subject.enable(feature, actorGate, new Flipper.Types.Actor(actor22))).toEqual(
      true,
    );
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45))).toEqual(
      true,
    );

    expect(await subject.clear(feature)).toEqual(true);
    expect(await subject.features()).toContain(feature.key);
    expect(rbEqual(await subject.get(feature), subject.defaultConfig())).toBe(true);
  });

  it("does not complain clearing a feature that does not exist in adapter", async () => {
    expect(await subject.clear(flipper.get("stats"))).toEqual(true);
  });

  it("can get multiple features", async () => {
    expect(await subject.add(flipper.get("stats"))).toEqual(true);
    expect(
      await subject.enable(flipper.get("stats"), booleanGate, new Flipper.Types.Boolean()),
    ).toEqual(true);
    expect(await subject.add(flipper.get("search"))).toEqual(true);

    const result = await subject.getMulti([
      flipper.get("stats"),
      flipper.get("search"),
      flipper.get("other"),
    ]);
    expect(result).toBeInstanceOf(Object);

    const stats = result.stats;
    const search = result.search;
    const other = result.other;
    expect(rbEqual(stats, { ...subject.defaultConfig(), boolean: "true" })).toBe(true);
    expect(rbEqual(search, subject.defaultConfig())).toBe(true);
    expect(rbEqual(other, subject.defaultConfig())).toBe(true);
  });

  it("can get all features", async () => {
    expect(await subject.add(flipper.get("stats"))).toEqual(true);
    expect(
      await subject.enable(flipper.get("stats"), booleanGate, new Flipper.Types.Boolean()),
    ).toEqual(true);
    expect(await subject.add(flipper.get("search"))).toEqual(true);
    await flipper.enable("analytics", Flipper.property("plan").eq("pro"));

    const result = (await subject.getAll()) as Record<string, GatesHash>;

    expect(result).toBeInstanceOf(Object);
    expect(rbEqual(result.stats, { ...subject.defaultConfig(), boolean: "true" })).toBe(true);
    expect(rbEqual(result.search, subject.defaultConfig())).toBe(true);
    expect(
      rbEqual(result.analytics, {
        ...subject.defaultConfig(),
        expression: { Equal: [{ Property: ["plan"] }, "pro"] },
      }),
    ).toBe(true);
  });

  it("includes explicitly disabled features when getting all features", async () => {
    await flipper.enable("stats");
    await flipper.enable("search");
    await flipper.disable("search");

    const result = (await subject.getAll()) as Record<string, GatesHash>;
    expect(Object.keys(result).sort()).toEqual(["search", "stats"]);
  });

  it("can double enable an actor without error", async () => {
    const actor = new Flipper.Actor("Flipper::Actor;22");
    expect(await feature.enable(actor)).toBe(true);
    expect(await feature.enable(actor)).toBe(true);
    expect(await feature.isEnabled(actor)).toBeTruthy();
  });

  it("can double enable a group without error", async () => {
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(await subject.enable(feature, groupGate, flipper.group("admins"))).toEqual(true);
    expect(rbEqual((await subject.get(feature)).groups, new Set(["admins"]))).toBe(true);
  });

  it("can double enable percentage without error", async () => {
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
    expect(
      await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25)),
    ).toEqual(true);
  });

  it("can double enable without error", async () => {
    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
    expect(await subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).toEqual(true);
  });

  it("can get_all features when there are none", async () => {
    expect(rbEqual(await subject.features(), new Set())).toBe(true);
    expect(await subject.getAll()).toEqual({});
  });

  it("clears other gate values on enable", async () => {
    const actor = new Flipper.Actor("Flipper::Actor;22");
    await subject.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25));
    await subject.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(25));
    await subject.enable(feature, groupGate, flipper.group("admins"));
    await subject.enable(feature, actorGate, new Flipper.Types.Actor(actor));
    await subject.enable(feature, booleanGate, new Flipper.Types.Boolean(true));
    expect(
      rbEqual(await subject.get(feature), { ...subject.defaultConfig(), boolean: "true" }),
    ).toBe(true);
  });

  it("can import and export", async () => {
    const adapter = new Flipper.Adapters.Memory();
    const sourceFlipper = Flipper.new(adapter);
    await sourceFlipper.enable("stats");
    const export_ = await adapter.export();

    if (await subject.import(export_)) {
      expect(await flipper.get("stats").isEnabled()).toBeTruthy();
    } else {
      expect(await flipper.get("stats").isEnabled()).toBeFalsy();
    }
  });
}

/** @noRailsEquivalent PERMANENT */
export function anAdapterThatStoresItsSyncVersion(
  newSubject: () => Adapter | Promise<Adapter>,
): void {
  let subject: Adapter;
  const version = new Flipper.SyncVersion("scope", 10);

  beforeEach(async () => {
    subject = await newSubject();
  });

  it("returns nil before a sync version is recorded", async () => {
    expect(await subject.syncVersion()).toBeNull();
  });

  it("records and replaces the sync version", async () => {
    await subject.setSyncVersion(version);
    expect(await subject.syncVersion()).toEqual(version);

    const newer = new Flipper.SyncVersion("scope", 11);
    await subject.setSyncVersion(newer);
    expect(await subject.syncVersion()).toEqual(newer);
  });

  it("keeps the sync version out of features and get_all", async () => {
    await subject.add(new Flipper.Feature("search", subject));
    await subject.setSyncVersion(version);

    expect(rbEqual(await subject.features(), new Set(["search"]))).toBe(true);
    expect(Object.keys(await subject.getAll())).toEqual(["search"]);
  });

  it("keeps the sync version when features are removed", async () => {
    const feature = new Flipper.Feature("search", subject);
    await subject.add(feature);
    await subject.setSyncVersion(version);
    await subject.remove(feature);

    expect(await subject.syncVersion()).toEqual(version);
  });

  it("imports a source with an older sync version from the same scope", async () => {
    await Flipper.new(subject).enable("search");
    await subject.setSyncVersion(version);

    const source = new Flipper.Adapters.Memory();
    await Flipper.new(source).enable("stats");
    const older = new Flipper.SyncVersion("scope", 8);
    await source.setSyncVersion(older);

    expect(await Flipper.new(subject).import(source)).toBe(true);
    expect(rbEqual(await subject.features(), new Set(["stats"]))).toBe(true);
    expect(await subject.syncVersion()).toEqual(version);
  });
}
