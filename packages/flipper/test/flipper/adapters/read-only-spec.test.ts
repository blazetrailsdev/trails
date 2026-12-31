import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Failsafe } from "../../../lib/adapters/failsafe.js";
import { ReadOnly } from "../../../lib/adapters/read-only.js";
import type { Adapter } from "../../../lib/adapter.js";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import type { Gate } from "../../../lib/gate.js";

const { ActorLimit, Instrumented, Memory, Strict } = Flipper.Adapters;

describe("Flipper::Adapters::ReadOnly", () => {
  let adapter: InstanceType<typeof Memory>;
  let subject: ReadOnly;
  let flipper: DSL;
  let feature: Feature;

  let booleanGate: Gate;
  let groupGate: Gate;
  let actorGate: Gate;
  let expressionGate: Gate;
  let actorsGate: Gate;
  let timeGate: Gate;

  beforeEach(() => {
    adapter = new Memory();
    subject = new ReadOnly(adapter);
    flipper = Flipper.new(subject);
    feature = flipper.get("stats");
    booleanGate = feature.gate("boolean")!;
    groupGate = feature.gate("group")!;
    actorGate = feature.gate("actor")!;
    expressionGate = feature.gate("expression")!;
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

  it("returns correct default values for the gates if none are enabled", async () => {
    expect(await subject.get(feature)).toEqual(subject.defaultConfig());
  });

  it("can get feature", async () => {
    const expression = Flipper.property("plan").eq("basic");
    const actor22 = new Flipper.Actor("22");
    await adapter.enable(feature, booleanGate, new Flipper.Types.Boolean());
    await adapter.enable(feature, groupGate, flipper.group("admins"));
    await adapter.enable(feature, actorGate, new Flipper.Types.Actor(actor22));
    await adapter.enable(feature, actorsGate, new Flipper.Types.PercentageOfActors(25));
    await adapter.enable(feature, timeGate, new Flipper.Types.PercentageOfTime(45));
    await adapter.enable(feature, expressionGate, expression);

    expect(await subject.get(feature)).toEqual({
      boolean: "true",
      groups: new Set(["admins"]),
      actors: new Set(["22"]),
      expression: {
        Equal: [{ Property: ["plan"] }, "basic"],
      },
      percentage_of_actors: "25",
      percentage_of_time: "45",
    });
  });

  it("can get features", async () => {
    expect(await subject.features()).toEqualRuby(new Set());
    await adapter.add(feature);
    expect(await subject.features()).toEqualRuby(new Set(["stats"]));
  });

  it("is configured as read only", () => {
    expect(subject.isReadOnly()).toEqual(true);
  });

  it("raises error on add", async () => {
    await expect(subject.add(feature)).rejects.toThrow(ReadOnly.WriteAttempted);
  });

  it("raises error on remove", async () => {
    await expect(subject.remove(feature)).rejects.toThrow(ReadOnly.WriteAttempted);
  });

  it("raises on clear", async () => {
    await expect(subject.clear(feature)).rejects.toThrow(ReadOnly.WriteAttempted);
  });

  it("raises error on enable", async () => {
    await expect(subject.enable(feature, booleanGate, new Flipper.Types.Boolean())).rejects.toThrow(
      ReadOnly.WriteAttempted,
    );
  });

  it("raises error on disable", async () => {
    await expect(
      subject.disable(feature, booleanGate, new Flipper.Types.Boolean()),
    ).rejects.toThrow(ReadOnly.WriteAttempted);
  });

  it("raises error on import without changing the wrapped adapter", async () => {
    await adapter.add(feature);
    const source = new Memory();
    await source.add(new Flipper.Feature("replacement", source));

    await expect(subject.import(source)).rejects.toThrow(ReadOnly.WriteAttempted);
    expect(await adapter.features()).toEqualRuby(new Set(["stats"]));
  });

  describe("when wrapped by another adapter", () => {
    for (const [name, wrap] of Object.entries({
      ActorLimit: (adapter: Adapter) => new ActorLimit(adapter),
      Strict: (adapter: Adapter) => new Strict(adapter, "warn"),
      Failsafe: (adapter: Adapter) => new Failsafe(adapter),
      Instrumented: (adapter: Adapter) => new Instrumented(adapter),
    })) {
      it(`is still read only inside ${name}`, () => {
        expect(wrap(subject).isReadOnly()).toBe(true);
        expect(wrap(adapter).isReadOnly()).toBe(false);
      });
    }
  });

  it("reads the sync version from the wrapped adapter", async () => {
    await adapter.setSyncVersion(new Flipper.SyncVersion("scope", 10));
    expect(await subject.syncVersion()).toEqual(await adapter.syncVersion());
  });

  it("raises when recording a sync version", async () => {
    await expect(subject.setSyncVersion(new Flipper.SyncVersion("scope", 10))).rejects.toThrow(
      ReadOnly.WriteAttempted,
    );
    expect(await adapter.syncVersion()).toBeNull();
  });
});
