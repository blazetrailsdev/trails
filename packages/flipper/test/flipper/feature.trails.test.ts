import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";
import { buildMemoryAdapter } from "../support/spec-helpers.js";

const { Memory: MemoryInstrumenter } = Flipper.Instrumenters;

const user = new Flipper.Actor("User;1", { age: 21 });
const other = new Flipper.Actor("User;2", { age: 20 });

function build(options?: ConstructorParameters<typeof Flipper.Feature>[2]) {
  return new Flipper.Feature("search", buildMemoryAdapter(), options);
}

describe("Feature", () => {
  it("enables, checks and disables each gate on the Memory adapter", async () => {
    Flipper.register("adults", (actor) => actor.flipperProperties.age > 20);
    const adult = Flipper.property("age").gt(20);
    for (const [name, enabled, disabled, one, two, state] of [
      ["boolean", true, false, true, true, "on"],
      ["expression", adult, adult, true, false, "conditional"],
      ["actor", user, user, true, false, "conditional"],
      ["group", ":adults", ":adults", true, false, "conditional"],
      [
        "percentage_of_actors",
        new Flipper.Types.PercentageOfActors(100),
        new Flipper.Types.PercentageOfActors(0),
        true,
        true,
        "conditional",
      ],
      [
        "percentage_of_time",
        new Flipper.Types.PercentageOfTime(100),
        new Flipper.Types.PercentageOfTime(0),
        true,
        true,
        "on",
      ],
    ] as const) {
      const feature = build();
      expect(await feature.enable(enabled)).toBe(true);
      expect(await feature.isEnabled(user)).toBe(one);
      expect(await feature.isEnabled(other)).toBe(two);
      expect(await feature.isEnabled([null, other], user)).toBe(true);
      expect(await feature.state()).toBe(state);
      expect(await feature.enabledGateNames()).toEqual([name]);
      expect(await feature.disabledGateNames()).not.toContain(name);
      expect(await feature.disable(disabled)).toBe(true);
      expect(await feature.isEnabled(user)).toBe(false);
      expect(await feature.isOff()).toBe(true);
    }
  });

  it("adds and removes expressions, and refuses an empty group", async () => {
    const feature = build();
    const adult = Flipper.property("age").gt(20);
    expect(await feature.removeExpression(adult)).toBeNull();
    await feature.addExpression(adult);
    await feature.addExpression({ Equal: [{ Property: "plan" }, "pro"] });
    expect((await feature.expression())!.value).toEqual({
      Any: [adult.value, { Equal: [{ Property: ["plan"] }, "pro"] }],
    });
    await feature.removeExpression({ Equal: [{ Property: "plan" }, "pro"] });
    expect(await feature.removeExpression(adult)).toBe(true);
    expect(await feature.expression()).toBeNull();
    const empty = build();
    await expect(empty.enable(Flipper.all())).rejects.toThrow(
      new ArgumentError(
        '{"All"=>[]} contains empty Any/All groups and cannot be enabled (an empty All matches every actor, an empty Any matches none). Remove the empty groups or add conditions to them.',
      ),
    );
    expect(await empty.isExist()).toBe(false);
  });

  it("answers the registered groups that are and are not enabled", async () => {
    const [admins, staff] = [Flipper.register("admins"), Flipper.register("staff")];
    const feature = build();
    await feature.enableGroup("admins");
    expect(await feature.groups()).toEqual(new Set([admins]));
    expect(await feature.disabledGroups()).toEqual(new Set([staff]));
  });

  it("instruments a check with its gate and result", async () => {
    const instrumenter = new MemoryInstrumenter();
    const feature = build({ instrumenter, instanceKey: "cross_app" });
    await feature.enableActor(user);
    await feature.isEnabled(user);
    const wrapped = Flipper.Types.Actor.wrap(user);
    expect(instrumenter.events.map((event) => event.name)).toEqual([
      "feature_operation.flipper",
      "feature_operation.flipper",
    ]);
    expect(instrumenter.events[1].payload).toEqualRuby({
      thing: wrapped,
      actors: [wrapped],
      feature,
      feature_name: "search",
      instance: "cross_app",
      operation: "enabled?",
      gate_name: "actor",
      result: true,
    });
  });

  it("rejects a reserved name and an unknown thing, and inspects without its state", async () => {
    const reserved = new Flipper.Feature("__flipper_sync", buildMemoryAdapter());
    for (const write of ["enable", "disable", "add", "clear"] as const) {
      await expect(reserved[write]()).rejects.toThrow(Flipper.ReservedKeyError);
    }
    await expect(build().enable("nope")).rejects.toThrow(new Flipper.GateNotFound("nope"));
    const anonymous = new (class extends Flipper.Feature {})("search", buildMemoryAdapter());
    expect(anonymous.inspect()).toMatch(/^#<:\d+ name=:search, /);
    expect(build().gate("constructor")).toBeNull();
    expect(build().inspect()).toMatch(/^#<Flipper::Feature:\d+ name=:search, adapter=:memory>$/);
  });

  it("raises for an explicit undefined or null, and does not take it as every actor", async () => {
    const feature = build();
    const dsl = Flipper.new(feature.adapter);
    for (const missing of [undefined, null]) {
      const error = new Flipper.GateNotFound(null);
      await expect(feature.enable(missing)).rejects.toThrow(error);
      await expect(dsl.enable("search", missing)).rejects.toThrow(error);
      expect(await feature.isOff()).toBe(true);
      await feature.enable();
      await expect(feature.disable(missing)).rejects.toThrow(error);
      await expect(dsl.disable("search", missing)).rejects.toThrow(error);
      expect(await feature.isOn()).toBe(true);
      await feature.disable();
    }
  });

  it("reads a group's Symbol and its name as one group", async () => {
    const group = Flipper.register(":admins", () => true);
    expect(group.name).toBe("admins");
    expect(() => Flipper.register("admins")).toThrow("Group :admins has already been registered");
    const feature = build();
    for (const enable of [
      () => feature.enable(":admins"),
      () => feature.enableGroup(":admins"),
      () => feature.enableGroup("admins"),
    ]) {
      await enable();
      expect(await feature.groupsValue()).toEqual(new Set(["admins"]));
      expect(await feature.isEnabled(user)).toBe(true);
      await feature.disableGroup(":admins");
      expect(await feature.groupsValue()).toEqual(new Set());
    }
  });

  it("takes a plain object as an expression in enable, and as an actor in enableActor", async () => {
    const feature = build();
    const actor = { flipperId: "User;1" };
    await expect(feature.enable(actor)).rejects.toThrow(Flipper.Expression.UnknownFunction);
    await feature.enableActor(actor);
    expect(await feature.isEnabled(actor)).toBe(true);
  });

  it("creates a feature with add, and not with enable, in strict mode", async () => {
    const strict = new Flipper.Adapters.Strict(buildMemoryAdapter(), "raise");
    const feature = new Flipper.Feature("search", strict);
    await expect(feature.enable()).rejects.toThrow(Flipper.Adapters.Strict.NotFound);
    await feature.add();
    await feature.enable();
    expect(await feature.isOn()).toBe(true);
  });
});
