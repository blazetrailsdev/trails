import { rbInspect, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import type { AdapterFeature } from "../../lib/adapter.js";
import type { DSL } from "../../lib/dsl.js";
import type { Expression } from "../../lib/expression.js";
import type { Feature } from "../../lib/feature.js";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.Feature;
type Group = InstanceType<typeof Flipper.Types.Group>;
type Memory = InstanceType<typeof Flipper.Adapters.Memory>;
type MemoryInstrumenter = InstanceType<typeof Flipper.Instrumenters.Memory>;

class RObject {}

describe("Flipper::Feature", () => {
  let subject: Feature;
  let adapter: Memory;

  beforeEach(() => {
    adapter = new Flipper.Adapters.Memory();
    subject = new describedClass("search", adapter);
  });

  describe("#initialize", () => {
    it("sets name", () => {
      const feature = new describedClass("search", adapter);
      expect(feature.name).toEqual("search");
    });

    it("sets adapter", () => {
      const feature = new describedClass("search", adapter);
      expect(feature.adapter).toEqualRuby(adapter);
    });

    it("defaults instrumenter", () => {
      const feature = new describedClass("search", adapter);
      expect(feature.instrumenter).toBe(Flipper.Instrumenters.Noop);
    });

    describe("with overriden instrumenter", () => {
      const instrumenter = { instrument: () => null };

      it("overrides default instrumenter", () => {
        const feature = new describedClass("search", adapter, { instrumenter });
        expect(feature.instrumenter).toBe(instrumenter);
      });
    });
  });

  describe("#enabled?", () => {
    describe("for an actor", () => {
      const actor = new Flipper.Actor("User;1");

      it("returns true if feature is enabled", async () => {
        await subject.enable();
        expect(await subject.isEnabled(actor)).toBe(true);
      });

      it("returns false if feature is disabled", async () => {
        await subject.disable();
        expect(await subject.isEnabled(actor)).toBe(false);
      });
    });

    describe("for multiple actors", () => {
      const actors = [
        new Flipper.Actor("User;1"),
        new Flipper.Actor("User;2"),
        new Flipper.Actor("User;3"),
      ];

      it("returns true if feature is enabled", async () => {
        await subject.enable();
        expect(await subject.isEnabled(actors)).toBe(true);
      });

      it("returns true if feature is enabled for any actor", async () => {
        await subject.enableActor(actors[0]);
        expect(await subject.isEnabled(actors)).toBe(true);
      });

      it("returns true if feature is enabled for any actor with multiple arguments", async () => {
        await subject.enableActor(actors.at(-1)!);
        expect(await subject.isEnabled(...actors)).toBe(true);
      });

      it("returns false if feature is disabled for all actors", async () => {
        await subject.disable();
        expect(await subject.isEnabled(actors)).toBe(false);
      });

      it("ignores nil actors in the array", async () => {
        await subject.enableActor(actors[0]);
        expect(await subject.isEnabled([actors[0], null])).toBe(true);
        expect(await subject.isEnabled([null])).toBe(false);
      });
    });

    describe("for an object that implements .nil? == true", () => {
      const actor = new Flipper.Actor("User;1");

      beforeEach(() => {
        Object.assign(actor, { isNil: () => true });
      });

      it("returns true if feature is enabled", async () => {
        await subject.enable();
        expect(await subject.isEnabled(actor)).toBe(true);
      });

      it("returns false if feature is disabled", async () => {
        await subject.disable();
        expect(await subject.isEnabled(actor)).toBe(false);
      });
    });
  });

  describe("#to_s", () => {
    it("returns name as string", () => {
      const feature = new describedClass("search", adapter);
      expect(String(feature)).toEqual("search");
    });
  });

  describe("#to_param", () => {
    it("returns name as string", () => {
      const feature = new describedClass("search", adapter);
      expect(feature.toParam()).toEqual("search");
    });
  });

  describe("#gate_for", () => {
    describe("with percentage of actors", () => {
      it("returns percentage of actors gate", () => {
        const percentage = new Flipper.Types.PercentageOfActors(10);
        const gate = subject.gateFor(percentage);
        expect(gate).toBeInstanceOf(Flipper.Gates.PercentageOfActors);
      });
    });
  });

  describe("#gates", () => {
    it("returns array of gates", () => {
      const instance = new describedClass("search", adapter);
      expect(instance.gates).toBeInstanceOf(Array);
      for (const gate of instance.gates) {
        expect(gate).toBeInstanceOf(Flipper.Gate);
      }
      expect(instance.gates.length).toBe(6);
    });
  });

  describe("#gate", () => {
    describe("with symbol name", () => {
      it("returns gate by name", () => {
        expect(subject.gate("boolean")).toBeInstanceOf(Flipper.Gates.Boolean);
      });
    });

    describe("with string name", () => {
      it("returns gate by name", () => {
        expect(subject.gate("boolean")).toBeInstanceOf(Flipper.Gates.Boolean);
      });
    });

    describe("with name that does not exist", () => {
      it("returns nil", () => {
        expect(subject.gate("poo")).toBeNull();
      });
    });
  });

  describe("with a reserved key", () => {
    let reserved: Feature;
    beforeEach(() => {
      reserved = new describedClass("__flipper_thing", adapter);
    });

    it("refuses writes", async () => {
      for (const write of [
        () => reserved.enable(),
        () => reserved.enableActor(new Flipper.Actor("User;1")),
        () => reserved.disable(),
        () => reserved.add(),
        () => reserved.clear(),
      ]) {
        await expect(write()).rejects.toThrow(
          expect.objectContaining({
            name: "Flipper::ReservedKeyError",
            message: expect.stringMatching(/"__flipper_thing" is reserved/),
          }),
        );
      }
      expect(await adapter.features()).toBeEmpty();
    });

    it("still reads and removes", async () => {
      expect(await reserved.isEnabled()).toBe(false);
      expect(await reserved.remove()).toBe(true);
    });
  });

  describe("#add", () => {
    it("adds feature to adapter", async () => {
      expect(await adapter.features()).toEqualRuby(new Set());
      await subject.add();
      expect(await adapter.features()).toEqualRuby(new Set([subject.key]));
    });

    describe("with a strict adapter", () => {
      let strictFlipper: DSL;
      beforeEach(() => {
        strictFlipper = Flipper.new(new Flipper.Adapters.Strict(adapter, "raise"));
      });

      it("adds a new feature without a strict error", async () => {
        await expect(strictFlipper.get("search").add()).resolves.not.toThrow();
        expect(await adapter.features()).toEqualRuby(new Set(["search"]));
      });

      it("adds through the DSL without a strict error", async () => {
        await expect(strictFlipper.add("search")).resolves.not.toThrow();
        expect(await adapter.features()).toEqualRuby(new Set(["search"]));
      });

      it("still raises when enable would create a feature", async () => {
        await expect(strictFlipper.enable("search")).rejects.toThrow(
          Flipper.Adapters.Strict.NotFound,
        );
        expect(await adapter.features()).toEqualRuby(new Set());
      });

      it("still raises when disable would create a feature", async () => {
        await expect(strictFlipper.disable("search")).rejects.toThrow(
          Flipper.Adapters.Strict.NotFound,
        );
        expect(await adapter.features()).toEqualRuby(new Set());
      });

      it("leaves strict checks on after adding", async () => {
        await strictFlipper.add("search");
        await expect(strictFlipper.isEnabled("other")).rejects.toThrow(
          Flipper.Adapters.Strict.NotFound,
        );
      });

      it("keeps other features strict while adding, such as in a subscriber", async () => {
        const otherStrict = Flipper.new(
          new Flipper.Adapters.Strict(new Flipper.Adapters.Memory(), "raise"),
        );
        const checking = class extends Flipper.Adapters.Wrapper {
          override async add(feature: AdapterFeature) {
            await otherStrict.isEnabled("other");
            return await super.add(feature);
          }
        };

        await expect(Flipper.new(new checking(adapter)).add("search")).rejects.toThrow(
          Flipper.Adapters.Strict.NotFound,
        );
      });
    });
  });

  describe("#disable", () => {
    describe("with argument that has no gate", () => {
      it("raises error and does not add feature", async () => {
        const actor = new RObject();
        await expect(subject.disable(actor)).rejects.toThrow(
          expect.objectContaining({
            name: "Flipper::GateNotFound",
            message: `Could not find gate for ${rbInspect(actor)}`,
          }),
        );
        expect(await adapter.features()).toEqualRuby(new Set());
      });
    });
  });

  describe("#exist?", () => {
    it("returns true if feature is added in adapter", async () => {
      await subject.add();
      expect(await subject.isExist()).toBe(true);
    });

    it("returns false if feature is NOT added in adapter", async () => {
      expect(await subject.isExist()).toBe(false);
    });
  });

  describe("#remove", () => {
    it("removes feature from adapter", async () => {
      await adapter.add(subject);
      expect(await adapter.features()).toEqualRuby(new Set([subject.key]));
      await subject.remove();
      expect(await adapter.features()).toEqualRuby(new Set());
    });
  });

  describe("#clear", () => {
    it("clears feature using adapter", async () => {
      await subject.enable();
      expect(await subject.isEnabled()).toBeTruthy();
      await subject.clear();
      expect(await subject.isEnabled()).toBeFalsy();
    });
  });

  describe("#inspect", () => {
    it("returns easy to read string representation", async () => {
      let string = rbInspect(subject);
      expect(string).toContain("Flipper::Feature");
      expect(string).toContain("name=:search");
      expect(string).toInclude(`adapter=${rbInspect(`:${subject.adapter.name}`)}`);

      await subject.enable();
      string = rbInspect(subject);
      expect(string).toContain("name=:search");
    });
  });

  describe("instrumentation", () => {
    let instrumenter: MemoryInstrumenter;
    beforeEach(() => {
      instrumenter = new Flipper.Instrumenters.Memory();
    });

    beforeEach(() => {
      subject = new describedClass("search", adapter, { instrumenter });
    });

    it("is recorded for enable", async () => {
      const actor = new Flipper.Types.Actor(new Flipper.Actor("1"));
      subject.gateFor(actor);

      await subject.enable(actor);

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("enable");
      expect(event.payload.thing).toEqualRuby(actor);
      expect(event.payload.result).not.toBeNil();
    });

    it("always instruments flipper type instance for enable", async () => {
      const actor = new Flipper.Actor("1");
      subject.gateFor(actor);

      await subject.enable(actor);

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.payload.thing).toEqualRuby(new Flipper.Types.Actor(actor));
    });

    it("includes the feature instance in the payload", async () => {
      const customFlipper = Flipper.new(adapter, { instrumenter });
      await customFlipper.enable("search");

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature).toEqualRuby(customFlipper.get("search"));
      expect((event.payload.feature as Feature).adapter).toEqualRuby(customFlipper.adapter);
    });

    it("is recorded for disable", async () => {
      const thing = new Flipper.Types.Boolean();

      await subject.disable(thing);

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("disable");
      expect(event.payload.thing).toEqualRuby(thing);
      expect(event.payload.result).not.toBeNil();
    });

    const user = new Flipper.Actor("1");
    const actor = new Flipper.Types.Actor(user);
    const booleanTrue = new Flipper.Types.Boolean(true);
    const booleanFalse = new Flipper.Types.Boolean(false);
    const group = new Flipper.Types.Group("admins");
    const percentageOfTime = new Flipper.Types.PercentageOfTime(10);
    const percentageOfActors = new Flipper.Types.PercentageOfActors(10);
    for (const [thing, wrappedThing] of [
      [user, actor],
      [actor, actor],
      [true, booleanTrue],
      [false, booleanFalse],
      [booleanTrue, booleanTrue],
      [booleanFalse, booleanFalse],
      [":admins", group],
      [group, group],
      [percentageOfTime, percentageOfTime],
      [percentageOfActors, percentageOfActors],
    ] as const) {
      it(`always instruments ${rbInspect(thing)} as ${rbObjClassname(wrappedThing)} for enable`, async () => {
        Flipper.register("admins", () => {});
        await subject.enable(thing);

        const event = instrumenter.events.at(-1)!;
        expect(event).not.toBeNil();
        expect(event.payload.operation).toEqual("enable");
        expect(event.payload.thing).toEqualRuby(wrappedThing);
      });
    }

    it("always instruments flipper type instance for disable", async () => {
      const actor = new Flipper.Actor("1");

      await subject.disable(actor);

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.payload.operation).toEqual("disable");
      expect(event.payload.thing).toEqualRuby(new Flipper.Types.Actor(actor));
    });

    it("is recorded for add", async () => {
      await subject.add();

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("add");
      expect(event.payload.result).not.toBeNil();
    });

    it("is recorded for exist?", async () => {
      await subject.isExist();

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("exist?");
      expect(event.payload.result).not.toBeNil();
    });

    it("is recorded for remove", async () => {
      await subject.remove();

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("remove");
      expect(event.payload.result).not.toBeNil();
    });

    it("is recorded for clear", async () => {
      await subject.clear();

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("clear");
      expect(event.payload.result).not.toBeNil();
    });

    it("is recorded for enabled?", async () => {
      const actor = new Flipper.Types.Actor(new Flipper.Actor("1"));
      await subject.isEnabled(actor);

      const event = instrumenter.events.at(-1)!;
      expect(event).not.toBeNil();
      expect(event.name).toEqual("feature_operation.flipper");
      expect(event.payload.feature_name).toEqual("search");
      expect(event.payload.operation).toEqual("enabled?");
      expect(event.payload.actors).toEqualRuby([actor]);
      expect(event.payload.result).toEqual(false);
    });

    for (const [thing, wrappedThing] of [
      [null, null],
      [user, [actor]],
      [actor, [actor]],
    ] as const) {
      it(`always instruments ${rbInspect(thing)} as ${rbObjClassname(wrappedThing)} for enabled?`, async () => {
        await subject.isEnabled(thing);

        const event = instrumenter.events.at(-1)!;
        expect(event).not.toBeNil();
        expect(event.payload.operation).toEqual("enabled?");
        expect(event.payload.actors).toEqualRuby(wrappedThing);
      });
    }
  });

  describe("#state", () => {
    describe("fully on", () => {
      beforeEach(async () => {
        await subject.enable();
      });

      it("returns :on", async () => {
        expect(await subject.state()).toBe("on");
      });

      it("returns true for on?", async () => {
        expect(await subject.isOn()).toBe(true);
      });

      it("returns false for off?", async () => {
        expect(await subject.isOff()).toBe(false);
      });

      it("returns false for conditional?", async () => {
        expect(await subject.isConditional()).toBe(false);
      });
    });

    describe("percentage of time set to 100", () => {
      beforeEach(async () => {
        await subject.enablePercentageOfTime(100);
      });

      it("returns :on", async () => {
        expect(await subject.state()).toBe("on");
      });

      it("returns true for on?", async () => {
        expect(await subject.isOn()).toBe(true);
      });

      it("returns false for off?", async () => {
        expect(await subject.isOff()).toBe(false);
      });

      it("returns false for conditional?", async () => {
        expect(await subject.isConditional()).toBe(false);
      });
    });

    describe("percentage of actors set to 100", () => {
      beforeEach(async () => {
        await subject.enablePercentageOfActors(100);
      });

      it("returns :on", async () => {
        expect(await subject.state()).toBe("conditional");
      });

      it("returns false for on?", async () => {
        expect(await subject.isOn()).toBe(false);
      });

      it("returns false for off?", async () => {
        expect(await subject.isOff()).toBe(false);
      });

      it("returns true for conditional?", async () => {
        expect(await subject.isConditional()).toBe(true);
      });
    });

    describe("fully off", () => {
      beforeEach(async () => {
        await subject.disable();
      });

      it("returns :off", async () => {
        expect(await subject.state()).toBe("off");
      });

      it("returns false for on?", async () => {
        expect(await subject.isOn()).toBe(false);
      });

      it("returns true for off?", async () => {
        expect(await subject.isOff()).toBe(true);
      });

      it("returns false for conditional?", async () => {
        expect(await subject.isConditional()).toBe(false);
      });
    });

    describe("partially on", () => {
      beforeEach(async () => {
        await subject.enable(new Flipper.Types.PercentageOfTime(5));
      });

      it("returns :conditional", async () => {
        expect(await subject.state()).toBe("conditional");
      });

      it("returns false for on?", async () => {
        expect(await subject.isOn()).toBe(false);
      });

      it("returns false for off?", async () => {
        expect(await subject.isOff()).toBe(false);
      });

      it("returns true for conditional?", async () => {
        expect(await subject.isConditional()).toBe(true);
      });
    });
  });

  describe("#enabled_groups", () => {
    describe("when no groups enabled", () => {
      it("returns empty set", async () => {
        expect(await subject.enabledGroups()).toEqual(new Set());
      });
    });

    describe("when one or more groups enabled", () => {
      let staff: Group;
      let previewFeatures: Group;
      let notEnabled: Group;
      let disabled: Group;
      beforeEach(async () => {
        staff = Flipper.register("staff", (_actor) => true);
        previewFeatures = Flipper.register("preview_features", (_actor) => true);
        notEnabled = Flipper.register("not_enabled", (_actor) => true);
        disabled = Flipper.register("disabled", (_actor) => true);
        await subject.enable(staff);
        await subject.enable(previewFeatures);
        await subject.disable(disabled);
      });

      it("returns set of enabled groups", async () => {
        expect(await subject.enabledGroups()).toEqual(new Set([staff, previewFeatures]));
      });

      it("does not include groups that have not been enabled", async () => {
        expect(await subject.enabledGroups()).not.toInclude(notEnabled);
      });

      it("does not include disabled groups", async () => {
        expect(await subject.enabledGroups()).not.toInclude(disabled);
      });

      it("is aliased to groups", async () => {
        expect(await subject.enabledGroups()).toEqualRuby(await subject.groups());
      });
    });
  });

  describe("#disabled_groups", () => {
    describe("when no groups enabled", () => {
      it("returns empty set", async () => {
        expect(await subject.disabledGroups()).toEqual(new Set());
      });
    });

    describe("when one or more groups enabled", () => {
      let staff: Group;
      let previewFeatures: Group;
      let notEnabled: Group;
      let disabled: Group;
      beforeEach(async () => {
        staff = Flipper.register("staff", (_actor) => true);
        previewFeatures = Flipper.register("preview_features", (_actor) => true);
        notEnabled = Flipper.register("not_enabled", (_actor) => true);
        disabled = Flipper.register("disabled", (_actor) => true);
        await subject.enable(staff);
        await subject.enable(previewFeatures);
        await subject.disable(disabled);
      });

      it("returns set of groups that are not enabled", async () => {
        expect(await subject.disabledGroups()).toEqual(new Set([notEnabled, disabled]));
      });
    });
  });

  describe("#groups_value", () => {
    describe("when no groups enabled", () => {
      it("returns empty set", async () => {
        expect(await subject.groupsValue()).toEqualRuby(new Set());
      });
    });

    describe("when one or more groups enabled", () => {
      let staff: Group;
      let previewFeatures: Group;
      let notEnabled: Group;
      let disabled: Group;
      beforeEach(async () => {
        staff = Flipper.register("staff", (_actor) => true);
        previewFeatures = Flipper.register("preview_features", (_actor) => true);
        notEnabled = Flipper.register("not_enabled", (_actor) => true);
        disabled = Flipper.register("disabled", (_actor) => true);
        await subject.enable(staff);
        await subject.enable(previewFeatures);
        await subject.disable(disabled);
      });

      it("returns set of enabled groups", async () => {
        expect(await subject.groupsValue()).toEqualRuby(
          new Set([staff.name, previewFeatures.name]),
        );
      });

      it("does not include groups that have not been enabled", async () => {
        expect(await subject.groupsValue()).not.toInclude(notEnabled.name);
      });

      it("does not include disabled groups", async () => {
        expect(await subject.groupsValue()).not.toInclude(disabled.name);
      });
    });
  });

  describe("#actors_value", () => {
    describe("when no groups enabled", () => {
      it("returns empty set", async () => {
        expect(await subject.actorsValue()).toEqualRuby(new Set());
      });
    });

    describe("when one or more actors are enabled", () => {
      beforeEach(async () => {
        await subject.enable(new Flipper.Types.Actor(new Flipper.Actor("User;5")));
        await subject.enable(new Flipper.Types.Actor(new Flipper.Actor("User;22")));
      });

      it("returns set of actor ids", async () => {
        expect(await subject.actorsValue()).toEqualRuby(new Set(["User;5", "User;22"]));
      });
    });
  });

  describe("#boolean_value", () => {
    describe("when not enabled or disabled", () => {
      it("returns false", async () => {
        expect(await subject.booleanValue()).toBe(false);
      });
    });

    describe("when enabled", () => {
      beforeEach(async () => {
        await subject.enable();
      });

      it("returns true", async () => {
        expect(await subject.booleanValue()).toBe(true);
      });
    });

    describe("when disabled", () => {
      beforeEach(async () => {
        await subject.disable();
      });

      it("returns false", async () => {
        expect(await subject.booleanValue()).toBe(false);
      });
    });
  });

  describe("#percentage_of_actors_value", () => {
    describe("when not enabled or disabled", () => {
      it("returns nil", async () => {
        expect(await subject.percentageOfActorsValue()).toBe(0);
      });
    });

    describe("when enabled", () => {
      beforeEach(async () => {
        await subject.enable(new Flipper.Types.PercentageOfActors(5));
      });

      it("returns true", async () => {
        expect(await subject.percentageOfActorsValue()).toEqual(5);
      });
    });

    describe("when disabled", () => {
      beforeEach(async () => {
        await subject.disable();
      });

      it("returns nil", async () => {
        expect(await subject.percentageOfActorsValue()).toBe(0);
      });
    });
  });

  describe("#percentage_of_time_value", () => {
    describe("when not enabled or disabled", () => {
      it("returns nil", async () => {
        expect(await subject.percentageOfTimeValue()).toBe(0);
      });
    });

    describe("when enabled", () => {
      beforeEach(async () => {
        await subject.enable(new Flipper.Types.PercentageOfTime(5));
      });

      it("returns true", async () => {
        expect(await subject.percentageOfTimeValue()).toEqual(5);
      });
    });

    describe("when disabled", () => {
      beforeEach(async () => {
        await subject.disable();
      });

      it("returns nil", async () => {
        expect(await subject.percentageOfTimeValue()).toBe(0);
      });
    });
  });

  describe("#gate_values", () => {
    describe("when no gates are set in adapter", () => {
      it("returns default gate values", async () => {
        expect(await subject.gateValues()).toEqualRuby(
          new Flipper.GateValues(adapter.defaultConfig()),
        );
      });
    });

    describe("with gate values set in adapter", () => {
      beforeEach(async () => {
        await subject.enable(new Flipper.Types.Boolean(true));
        await subject.enable(new Flipper.Types.Actor(new Flipper.Actor(5)));
        await subject.enable(new Flipper.Types.Group("admins"));
        await subject.enable(new Flipper.Types.PercentageOfTime(50));
        await subject.enable(new Flipper.Types.PercentageOfActors(25));
      });

      it("returns gate values", async () => {
        expect(await subject.gateValues()).toEqualRuby(
          new Flipper.GateValues({
            actors: new Set(["5"]),
            groups: new Set(["admins"]),
            boolean: "true",
            percentage_of_time: "50",
            percentage_of_actors: "25",
          }),
        );
      });
    });
  });

  describe("#expression", () => {
    it("returns nil if feature has no expression", async () => {
      expect(await subject.expression()).toBeNull();
    });

    it("returns expression if feature has expression", async () => {
      const expression = Flipper.property("plan").eq("basic");
      await subject.enableExpression(expression);
      expect(await subject.expression()).toEqualRuby(expression);
    });
  });

  describe("#enable_expression/disable_expression", () => {
    describe("with expression instance", () => {
      it("updates gate values to equal expression or clears expression", async () => {
        const expression = Flipper.property("plan").eq("basic");
        expect((await subject.gateValues()).expression).toBeNull();
        await subject.enableExpression(expression);
        expect((await subject.gateValues()).expression).toEqualRuby(expression.value);
        await subject.disableExpression();
        expect((await subject.gateValues()).expression).toBeNull();
      });
    });

    describe("with Hash", () => {
      it("updates gate values to equal expression or clears expression", async () => {
        const expression = Flipper.property("plan").eq("basic");
        expect((await subject.gateValues()).expression).toBeNull();
        await subject.enableExpression(expression.value);
        expect((await subject.gateValues()).expression).toEqualRuby(expression.value);
        await subject.disableExpression();
        expect((await subject.gateValues()).expression).toBeNull();
      });
    });
  });

  describe("#add_expression", () => {
    describe("when nothing enabled", () => {
      describe("with Expression instance", () => {
        it("sets expression to Expression", async () => {
          const expression = Flipper.property("plan").eq("basic");
          await subject.addExpression(expression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with Any instance", () => {
        it("sets expression to Any", async () => {
          const expression = Flipper.any(Flipper.property("plan").eq("basic"));
          await subject.addExpression(expression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with All instance", () => {
        it("sets expression to All", async () => {
          const expression = Flipper.all(Flipper.property("plan").eq("basic"));
          await subject.addExpression(expression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });
    });

    describe("when Expression enabled", () => {
      const expression = Flipper.property("plan").eq("basic");

      beforeEach(async () => {
        await subject.enableExpression(expression);
      });

      describe("with Expression instance", () => {
        it("changes expression to Any and adds new Expression", async () => {
          const newExpression = Flipper.property("age").gte(21);
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(expression);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });

      describe("with Any instance", () => {
        it("changes expression to Any and adds new Any", async () => {
          const newExpression = Flipper.any(Flipper.property("age").eq(21));
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(expression);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });

      describe("with All instance", () => {
        it("changes expression to Any and adds new All", async () => {
          const newExpression = Flipper.all(Flipper.property("plan").eq("basic"));
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(expression);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });
    });

    describe("when Any enabled", () => {
      const condition = Flipper.property("plan").eq("basic");
      const expression = Flipper.any(condition);

      beforeEach(async () => {
        await subject.enableExpression(expression);
      });

      describe("with Expression instance", () => {
        it("adds Expression to Any", async () => {
          const newExpression = Flipper.property("age").gte(21);
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(condition);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });

      describe("with Any instance", () => {
        it("adds Any to Any", async () => {
          const newExpression = Flipper.any(Flipper.property("age").gte(21));
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(condition);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });

      describe("with All instance", () => {
        it("adds All to Any", async () => {
          const newExpression = Flipper.all(Flipper.property("age").gte(21));
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(condition);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });
    });

    describe("when All enabled", () => {
      const condition = Flipper.property("plan").eq("basic");
      const expression = Flipper.all(condition);

      beforeEach(async () => {
        await subject.enableExpression(expression);
      });

      describe("with Expression instance", () => {
        it("adds Expression to All", async () => {
          const newExpression = Flipper.property("age").gte(21);
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(condition);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });

      describe("with Any instance", () => {
        it("adds Any to All", async () => {
          const newExpression = Flipper.any(Flipper.property("age").gte(21));
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(condition);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });

      describe("with All instance", () => {
        it("adds All to All", async () => {
          const newExpression = Flipper.all(Flipper.property("age").gte(21));
          await subject.addExpression(newExpression);
          expect(await subject.expression()).toBeInstanceOf(Flipper.Expression);
          expect(((await subject.expression()) as Expression).args).toInclude(condition);
          expect(((await subject.expression()) as Expression).args).toInclude(newExpression);
        });
      });
    });
  });

  describe("#enable_expression with empty groups", () => {
    it("raises for an empty root group", async () => {
      await expect(subject.enableExpression(Flipper.any())).rejects.toThrow(
        expect.objectContaining({
          name: "ArgumentError",
          message: expect.stringMatching(/empty Any\/All groups/),
        }),
      );
      expect(await subject.expression()).toBeNull();
    });

    it("raises for a nested empty group", async () => {
      await expect(
        subject.enableExpression({
          Any: [{ Equal: [{ Property: ["plan"] }, "basic"] }, { All: [] }],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          name: "ArgumentError",
          message: expect.stringMatching(/empty Any\/All groups/),
        }),
      );
      expect(await subject.expression()).toBeNull();
    });
  });

  describe("#enable with empty groups", () => {
    it("raises instead of enabling an empty All for everyone", async () => {
      await expect(subject.enable(Flipper.all())).rejects.toThrow(
        expect.objectContaining({
          name: "ArgumentError",
          message: expect.stringMatching(/empty Any\/All groups/),
        }),
      );
      expect(await subject.expression()).toBeNull();
      expect(await subject.isExist()).toBe(false);
    });

    it("does not expose the trusted sync hook as public API", () => {
      expectTypeOf<Feature>().not.toHaveProperty("enableExpressionFromSync");
    });
  });

  describe("#add_expression with empty groups", () => {
    it("raises when the added expression contains an empty group", async () => {
      await expect(subject.addExpression(Flipper.all())).rejects.toThrow(
        expect.objectContaining({
          name: "ArgumentError",
          message: expect.stringMatching(/empty Any\/All groups/),
        }),
      );
      expect(await subject.expression()).toBeNull();
    });

    it("raises when adding to an expression would keep an empty group", async () => {
      await subject.enableExpression(Flipper.property("plan").eq("basic"));

      await expect(subject.addExpression(Flipper.any(Flipper.all()))).rejects.toThrow(
        expect.objectContaining({
          name: "ArgumentError",
          message: expect.stringMatching(/empty Any\/All groups/),
        }),
      );
    });
  });

  describe("#remove_expression", () => {
    describe("when a synced legacy expression contains an empty group", () => {
      it("prunes the empty group and disables the expression when removing the last condition", async () => {
        const condition = Flipper.property("plan").eq("basic");
        await subject["enableExpressionFromSync"](Flipper.any(condition, Flipper.all()));

        await expect(subject.removeExpression(condition)).resolves.not.toThrow();
        expect(await subject.expression()).toBeNull();
      });

      it("prunes the empty group when other conditions remain", async () => {
        const condition = Flipper.property("plan").eq("basic");
        const other = Flipper.property("age").gte(21);
        await subject["enableExpressionFromSync"](Flipper.any(condition, other, Flipper.all()));

        await subject.removeExpression(condition);
        expect(await subject.expression()).toEqualRuby(Flipper.any(other));
      });

      it("keeps an unprunable empty Any when removing an unrelated condition", async () => {
        const condition = Flipper.property("plan").eq("basic");
        const other = Flipper.property("age").gte(21);
        await subject["enableExpressionFromSync"](Flipper.all(condition, other, Flipper.any()));

        await expect(subject.removeExpression(condition)).resolves.not.toThrow();
        expect(await subject.expression()).toEqualRuby(Flipper.all(other, Flipper.any()));
      });
    });

    describe("when nothing enabled", () => {
      describe("with Expression instance", () => {
        it("does nothing", async () => {
          const expression = Flipper.property("plan").eq("basic");
          await subject.removeExpression(expression);
          expect(await subject.expression()).toBeNull();
        });
      });

      describe("with Any instance", () => {
        it("does nothing", async () => {
          const expression = Flipper.any(Flipper.property("plan").eq("basic"));
          await subject.removeExpression(expression);
          expect(await subject.expression()).toBeNull();
        });
      });

      describe("with All instance", () => {
        it("does nothing", async () => {
          const expression = Flipper.all(Flipper.property("plan").eq("basic"));
          await subject.removeExpression(expression);
          expect(await subject.expression()).toBeNull();
        });
      });
    });

    describe("when Expression enabled", () => {
      const expression = Flipper.property("plan").eq("basic");

      beforeEach(async () => {
        await subject.enableExpression(expression);
      });

      describe("with Expression instance", () => {
        it("disables the expression when removing the last condition", async () => {
          const newExpression = Flipper.property("plan").eq("basic");
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toBeNull();
        });

        it("changes expression to Any if Expression doesn't match", async () => {
          const newExpression = Flipper.property("plan").eq("premium");
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(Flipper.any(expression));
        });
      });

      describe("with Any instance", () => {
        it("changes expression to Any and does nothing", async () => {
          const newExpression = Flipper.any(Flipper.property("plan").eq("basic"));
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(Flipper.any(expression));
        });
      });

      describe("with All instance", () => {
        it("changes expression to Any and does nothing", async () => {
          const newExpression = Flipper.all(Flipper.property("plan").eq("basic"));
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(Flipper.any(expression));
        });
      });
    });

    describe("when Any enabled", () => {
      const condition = Flipper.property("plan").eq("basic");
      const expression = Flipper.any(condition);

      beforeEach(async () => {
        await subject.enableExpression(expression);
      });

      describe("with Expression instance", () => {
        it("disables the expression when removing the last condition", async () => {
          await subject.removeExpression(condition);
          expect(await subject.expression()).toBeNull();
        });

        it("does nothing if Expression does not match", async () => {
          await subject.removeExpression(Flipper.property("plan").eq("premium"));
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with Hash", () => {
        it("disables the expression when removing the last condition", async () => {
          await subject.removeExpression(condition.value);
          expect(await subject.expression()).toBeNull();
        });

        it("does nothing if Hash does not match", async () => {
          await subject.removeExpression({ Equal: [{ Property: ["plan"] }, "premium"] });
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with Any instance", () => {
        it("removes Any if it matches", async () => {
          const newExpression = Flipper.any(Flipper.property("plan").eq("premium"));
          await subject.addExpression(newExpression);
          expect(((await subject.expression()) as Expression).args.length).toBe(2);
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });

        it("does nothing if Any does not match", async () => {
          const newExpression = Flipper.any(Flipper.property("plan").eq("premium"));
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with All instance", () => {
        it("removes All if it matches", async () => {
          const newExpression = Flipper.all(Flipper.property("plan").eq("premium"));
          await subject.addExpression(newExpression);
          expect(((await subject.expression()) as Expression).args.length).toBe(2);
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });

        it("does nothing if All does not match", async () => {
          const newExpression = Flipper.all(Flipper.property("plan").eq("premium"));
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });
    });

    describe("when All enabled", () => {
      const condition = Flipper.property("plan").eq("basic");
      const expression = Flipper.all(condition);

      beforeEach(async () => {
        await subject.enableExpression(expression);
      });

      describe("with Expression instance", () => {
        it("disables the expression when removing the last condition", async () => {
          await subject.removeExpression(condition);
          expect(await subject.expression()).toBeNull();
        });

        it("does nothing if Expression does not match", async () => {
          await subject.removeExpression(Flipper.property("plan").eq("premium"));
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with Any instance", () => {
        it("removes Any if it matches", async () => {
          const newExpression = Flipper.any(Flipper.property("plan").eq("premium"));
          await subject.addExpression(newExpression);
          expect(((await subject.expression()) as Expression).args.length).toBe(2);
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });

        it("does nothing if Any does not match", async () => {
          const newExpression = Flipper.any(Flipper.property("plan").eq("premium"));
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });

      describe("with All instance", () => {
        it("removes All if it matches", async () => {
          const newExpression = Flipper.all(Flipper.property("plan").eq("premium"));
          await subject.addExpression(newExpression);
          expect(((await subject.expression()) as Expression).args.length).toBe(2);
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });

        it("does nothing if All does not match", async () => {
          const newExpression = Flipper.all(Flipper.property("plan").eq("premium"));
          await subject.removeExpression(newExpression);
          expect(await subject.expression()).toEqualRuby(expression);
        });
      });
    });
  });

  describe("#enable_actor/disable_actor", () => {
    describe("with object that responds to flipper_id", () => {
      it("updates the gate values to include the actor", async () => {
        const actor = new Flipper.Actor(5);
        expect((await subject.gateValues()).actors).toBeEmpty();
        await subject.enableActor(actor);
        expect((await subject.gateValues()).actors).toEqual(new Set(["5"]));
        await subject.disableActor(actor);
        expect((await subject.gateValues()).actors).toBeEmpty();
      });
    });

    describe("with actor instance", () => {
      it("updates the gate values to include the actor", async () => {
        const actor = new Flipper.Actor(5);
        const instance = new Flipper.Types.Actor(actor);
        expect((await subject.gateValues()).actors).toBeEmpty();
        await subject.enableActor(instance);
        expect((await subject.gateValues()).actors).toEqual(new Set(["5"]));
        await subject.disableActor(instance);
        expect((await subject.gateValues()).actors).toBeEmpty();
      });
    });
  });

  describe("#enable_group/disable_group", () => {
    describe("with symbol group name", () => {
      it("updates the gate values to include the group", async () => {
        expect((await subject.gateValues()).groups).toBeEmpty();
        await subject.enableGroup("five_only");
        expect((await subject.gateValues()).groups).toEqual(new Set(["five_only"]));
        await subject.disableGroup("five_only");
        expect((await subject.gateValues()).groups).toBeEmpty();
      });
    });

    describe("with string group name", () => {
      it("updates the gate values to include the group", async () => {
        expect((await subject.gateValues()).groups).toBeEmpty();
        await subject.enableGroup("five_only");
        expect((await subject.gateValues()).groups).toEqual(new Set(["five_only"]));
        await subject.disableGroup("five_only");
        expect((await subject.gateValues()).groups).toBeEmpty();
      });
    });

    describe("with group instance", () => {
      it("updates the gate values for the group", async () => {
        const group = Flipper.register("five_only", (actor) => actor.flipperId === 5);
        expect((await subject.gateValues()).groups).toBeEmpty();
        await subject.enableGroup(group);
        expect((await subject.gateValues()).groups).toEqual(new Set(["five_only"]));
        await subject.disableGroup(group);
        expect((await subject.gateValues()).groups).toBeEmpty();
      });
    });
  });

  describe("#enable_percentage_of_time/disable_percentage_of_time", () => {
    describe("with integer", () => {
      it("updates the gate values", async () => {
        expect((await subject.gateValues()).percentageOfTime).toBe(0);
        await subject.enablePercentageOfTime(56);
        expect((await subject.gateValues()).percentageOfTime).toBe(56);
        await subject.disablePercentageOfTime();
        expect((await subject.gateValues()).percentageOfTime).toBe(0);
      });
    });

    describe("with string", () => {
      it("updates the gate values", async () => {
        expect((await subject.gateValues()).percentageOfTime).toBe(0);
        await subject.enablePercentageOfTime("56");
        expect((await subject.gateValues()).percentageOfTime).toBe(56);
        await subject.disablePercentageOfTime();
        expect((await subject.gateValues()).percentageOfTime).toBe(0);
      });
    });

    describe("with percentage of time instance", () => {
      it("updates the gate values", async () => {
        const percentage = new Flipper.Types.PercentageOfTime(56);
        expect((await subject.gateValues()).percentageOfTime).toBe(0);
        await subject.enablePercentageOfTime(percentage);
        expect((await subject.gateValues()).percentageOfTime).toBe(56);
        await subject.disablePercentageOfTime();
        expect((await subject.gateValues()).percentageOfTime).toBe(0);
      });
    });
  });

  describe("#enable_percentage_of_actors/disable_percentage_of_actors", () => {
    describe("with integer", () => {
      it("updates the gate values", async () => {
        expect((await subject.gateValues()).percentageOfActors).toBe(0);
        await subject.enablePercentageOfActors(56);
        expect((await subject.gateValues()).percentageOfActors).toBe(56);
        await subject.disablePercentageOfActors();
        expect((await subject.gateValues()).percentageOfActors).toBe(0);
      });
    });

    describe("with string", () => {
      it("updates the gate values", async () => {
        expect((await subject.gateValues()).percentageOfActors).toBe(0);
        await subject.enablePercentageOfActors("56");
        expect((await subject.gateValues()).percentageOfActors).toBe(56);
        await subject.disablePercentageOfActors();
        expect((await subject.gateValues()).percentageOfActors).toBe(0);
      });
    });

    describe("with percentage of actors instance", () => {
      it("updates the gate values", async () => {
        const percentage = new Flipper.Types.PercentageOfActors(56);
        expect((await subject.gateValues()).percentageOfActors).toBe(0);
        await subject.enablePercentageOfActors(percentage);
        expect((await subject.gateValues()).percentageOfActors).toBe(56);
        await subject.disablePercentageOfActors();
        expect((await subject.gateValues()).percentageOfActors).toBe(0);
      });
    });
  });

  describe("#enabled/disabled_gates", () => {
    beforeEach(async () => {
      await subject.enablePercentageOfTime(5);
      await subject.enablePercentageOfActors(5);
    });

    it("can return enabled gates", async () => {
      expect(new Set((await subject.enabledGates()).map((x) => x.name))).toEqual(
        new Set(["percentage_of_actors", "percentage_of_time"]),
      );

      expect(new Set(await subject.enabledGateNames())).toEqual(
        new Set(["percentage_of_actors", "percentage_of_time"]),
      );
    });

    it("can return disabled gates", async () => {
      expect(new Set((await subject.disabledGates()).map((x) => x.name))).toEqual(
        new Set(["actor", "boolean", "group", "expression"]),
      );

      expect(new Set(await subject.disabledGateNames())).toEqual(
        new Set(["actor", "boolean", "group", "expression"]),
      );
    });
  });
});
