import { Set } from "@blazetrails/ruby-compat/set";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DSL } from "../../lib/dsl.js";
import type { Feature } from "../../lib/feature.js";
import { Flipper } from "../../lib/flipper.js";
import { aDslFeature } from "../spec-helper.js";
import { buildFlipper } from "../support/spec-helpers.js";

const describedClass = Flipper.DSL;
type Memoizable = InstanceType<typeof Flipper.Adapters.Memoizable>;
type Memory = InstanceType<typeof Flipper.Adapters.Memory>;

describe("Flipper::DSL", () => {
  let subject: DSL;
  let adapter: Memory;

  beforeEach(() => {
    adapter = new Flipper.Adapters.Memory();
    subject = new describedClass(adapter);
  });

  describe("#initialize", () => {
    describe("when using default memoize strategy", () => {
      it("wraps the given adapter with Flipper::Adapters::Memoizable", () => {
        const dsl = new describedClass(adapter);
        expect(dsl.adapter.constructor).toBe(Flipper.Adapters.Memoizable);
        expect(dsl.adapter.adapter).toBe(adapter);
      });
    });

    describe("when disabling memoization", () => {
      it("uses the given adapter directly", () => {
        const dsl = new describedClass(adapter, { memoize: false });
        expect(dsl.adapter).toBe(adapter);
      });
    });

    it("defaults instrumenter to noop", () => {
      const dsl = new describedClass(adapter);
      expect(dsl.instrumenter).toBe(Flipper.Instrumenters.Noop);
    });

    describe("with overriden instrumenter", () => {
      const instrumenter = { instrument: () => null };

      it("overrides default instrumenter", () => {
        const dsl = new describedClass(adapter, { instrumenter });
        expect(dsl.instrumenter).toBe(instrumenter);
      });
    });
  });

  describe("#feature", () => {
    aDslFeature(
      () => new describedClass(adapter, { instrumenter: { instrument: () => null } }),
      "feature",
    );

    it("returns the same memoized instance across concurrent threads", async () => {
      const dsl = new describedClass(adapter);
      const names = Array.from({ length: 100 }, (_, n) => `feature_${n}`);

      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          new Thread(async () => {
            await Thread.pass();
            return names.map((name) => dsl.feature(name));
          }).value(),
        ),
      );

      for (const features of results) {
        features.forEach((feature, index) => {
          expect(feature).toBe(results[0][index]);
        });
      }
    });
  });

  describe("#preload", () => {
    const instrumenter = { instrument: () => null };
    const names = ["stats", "shiny"];
    let dsl: DSL;
    let features: Feature[];

    beforeEach(async () => {
      dsl = new describedClass(adapter, { instrumenter });
      features = await dsl.preload(names);
    });

    it("returns array of features", () => {
      expect(features).toSatisfy((features: Feature[]) =>
        features.every((feature) => feature instanceof Flipper.Feature),
      );
    });

    it("sets names", () => {
      expect(features.map((x) => x.name)).toEqual(names);
    });

    it("sets adapter", () => {
      for (const feature of features) {
        expect(feature.adapter.name).toEqual(dsl.adapter.name);
      }
    });

    it("sets instrumenter", () => {
      for (const feature of features) {
        expect(feature.instrumenter).toEqualRuby(dsl.instrumenter);
      }
    });

    it("memoizes the feature", () => {
      for (const feature of features) {
        expect(dsl.feature(feature.name)).toBe(feature);
      }
    });
  });

  describe("#preload_all", () => {
    const instrumenter = { instrument: () => null };
    const names = ["stats", "shiny"];
    let dsl: DSL;
    let features: Feature[];

    beforeEach(async () => {
      for (const name of names) {
        await adapter.add(subject.get(name));
      }
      dsl = new describedClass(adapter, { instrumenter });
      features = await dsl.preloadAll();
    });

    it("returns array of features", () => {
      expect(features).toSatisfy((features: Feature[]) =>
        features.every((feature) => feature instanceof Flipper.Feature),
      );
    });

    it("sets names", () => {
      expect(features.map((x) => x.key)).toEqual(names);
    });

    it("sets adapter", () => {
      for (const feature of features) {
        expect(feature.adapter.name).toEqual(dsl.adapter.name);
      }
    });

    it("sets instrumenter", () => {
      for (const feature of features) {
        expect(feature.instrumenter).toEqualRuby(dsl.instrumenter);
      }
    });

    it("memoizes the feature", () => {
      for (const feature of features) {
        expect(dsl.feature(feature.name)).toBe(feature);
      }
    });
  });

  describe("#[]", () => {
    aDslFeature(
      () => new describedClass(adapter, { instrumenter: { instrument: () => null } }),
      "get",
    );
  });

  describe("#group", () => {
    describe("for registered group", () => {
      let group: InstanceType<typeof Flipper.Types.Group>;
      beforeEach(() => {
        group = Flipper.register("admins", () => null);
      });

      it("delegates to Flipper", () => {
        const delegated = vi.spyOn(Flipper, "group").mockReturnValue(group);
        expect(subject.group("admins")).toBe(group);
        expect(delegated).toHaveBeenCalledWith("admins");
        delegated.mockRestore();
      });
    });
  });

  describe("#expression", () => {
    it("returns nil if feature has no expression", async () => {
      expect(await subject.expression("stats")).toBeNull();
    });

    it("returns expression if feature has expression", async () => {
      const expression = Flipper.property("plan").eq("basic");
      await subject.get("stats").enableExpression(expression);
      expect(await subject.expression("stats")).toEqualRuby(expression);
    });
  });

  describe("#features", () => {
    describe("with no features enabled/disabled", () => {
      it("defaults to empty set", async () => {
        expect(await subject.features()).toEqualRuby(new Set());
      });
    });

    describe("with features enabled and disabled", () => {
      beforeEach(async () => {
        await subject.get("stats").enable();
        await subject.get("cache").enable();
        await subject.get("search").disable();
      });

      it("returns set of feature instances", async () => {
        expect(await subject.features()).toBeInstanceOf(Set);
        for (const feature of await subject.features()) {
          expect(feature).toBeInstanceOf(Flipper.Feature);
        }
        expect([...(await subject.features())].map((x) => x.name).sort()).toEqual([
          "cache",
          "search",
          "stats",
        ]);
      });
    });
  });

  describe("#enable/disable", () => {
    it("enables and disables the feature", async () => {
      expect(await subject.get("stats").booleanValue()).toEqual(false);
      await subject.enable("stats");
      expect(await subject.get("stats").booleanValue()).toEqual(true);

      await subject.disable("stats");
      expect(await subject.get("stats").booleanValue()).toEqual(false);
    });
  });

  describe("#enable_expression/disable_expression", () => {
    it("enables and disables the feature for the expression", async () => {
      const expression = Flipper.property("plan").eq("basic");

      expect(await subject.get("stats").expression()).toBeNull();
      await subject.enableExpression("stats", expression);
      expect(await subject.get("stats").expression()).toEqualRuby(expression);

      await subject.disableExpression("stats");
      expect(await subject.get("stats").expression()).toBeNull();
    });
  });

  describe("#enable with empty groups", () => {
    it("raises instead of enabling an empty All for everyone", async () => {
      await expect(subject.enable("stats", Flipper.all())).rejects.toThrow(
        expect.objectContaining({
          name: "ArgumentError",
          message: expect.stringMatching(/empty Any\/All groups/),
        }),
      );
      expect(await subject.get("stats").expression()).toBeNull();
    });
  });

  describe("#add_expression/remove_expression", () => {
    it("enables and disables the feature for the expression", async () => {
      const expression = Flipper.property("plan").eq("basic");
      const anyExpression = Flipper.any(expression);

      expect(await subject.get("stats").expression()).toBeNull();
      await subject.addExpression("stats", anyExpression);
      expect(await subject.get("stats").expression()).toEqualRuby(anyExpression);

      await subject.removeExpression("stats", expression);
      expect(await subject.get("stats").expression()).toBeNull();
    });
  });

  describe("#enable_actor/disable_actor", () => {
    it("enables and disables the feature for actor", async () => {
      const actor = new Flipper.Actor(5);

      expect(await subject.get("stats").actorsValue()).toBeEmpty();
      await subject.enableActor("stats", actor);
      expect(await subject.get("stats").actorsValue()).toEqual(new Set(["5"]));

      await subject.disableActor("stats", actor);
      expect(await subject.get("stats").actorsValue()).toBeEmpty();
    });
  });

  describe("#enable_group/disable_group", () => {
    it("enables and disables the feature for group", async () => {
      expect(await subject.get("stats").groupsValue()).toBeEmpty();
      await subject.enableGroup("stats", "fives");
      expect(await subject.get("stats").groupsValue()).toEqual(new Set(["fives"]));

      await subject.disableGroup("stats", "fives");
      expect(await subject.get("stats").groupsValue()).toBeEmpty();
    });
  });

  describe("#enable_percentage_of_time/disable_percentage_of_time", () => {
    it("enables and disables the feature for percentage of time", async () => {
      expect(await subject.get("stats").percentageOfTimeValue()).toBe(0);
      await subject.enablePercentageOfTime("stats", 6);
      expect(await subject.get("stats").percentageOfTimeValue()).toBe(6);

      await subject.disablePercentageOfTime("stats");
      expect(await subject.get("stats").percentageOfTimeValue()).toBe(0);
    });

    it("can enable/disable float values", async () => {
      expect(await subject.get("stats").percentageOfTimeValue()).toBe(0);
      await subject.enablePercentageOfTime("stats", 0.01);
      expect(await subject.get("stats").percentageOfTimeValue()).toBe(0.01);

      await subject.disablePercentageOfTime("stats");
      expect(await subject.get("stats").percentageOfTimeValue()).toBe(0);
    });
  });

  describe("#enable_percentage_of_actors/disable_percentage_of_actors", () => {
    it("enables and disables the feature for percentage of time", async () => {
      expect(await subject.get("stats").percentageOfActorsValue()).toBe(0);
      await subject.enablePercentageOfActors("stats", 6);
      expect(await subject.get("stats").percentageOfActorsValue()).toBe(6);

      await subject.disablePercentageOfActors("stats");
      expect(await subject.get("stats").percentageOfActorsValue()).toBe(0);
    });

    it("can enable/disable float values", async () => {
      expect(await subject.get("stats").percentageOfActorsValue()).toBe(0);
      await subject.enablePercentageOfActors("stats", 0.01);
      expect(await subject.get("stats").percentageOfActorsValue()).toBe(0.01);

      await subject.disablePercentageOfActors("stats");
      expect(await subject.get("stats").percentageOfActorsValue()).toBe(0);
    });
  });

  describe("#add", () => {
    it("adds the feature", async () => {
      expect(await subject.features()).toEqualRuby(new Set());
      await subject.add("stats");
      expect(await subject.features()).toEqualRuby(new Set([subject.get("stats")]));
    });
  });

  describe("#exist?", () => {
    it("returns true if the feature is added in adapter", async () => {
      await subject.add("stats");
      expect(await subject.isExist("stats")).toBe(true);
    });

    it("returns false if the feature is NOT added in adapter", async () => {
      expect(await subject.isExist("stats")).toBe(false);
    });
  });

  describe("#remove", () => {
    it("removes the feature", async () => {
      await subject.adapter.add(subject.get("stats"));
      expect(await subject.features()).toEqualRuby(new Set([subject.get("stats")]));
      await subject.remove("stats");
      expect(await subject.features()).toEqualRuby(new Set());
    });
  });

  describe("#import", () => {
    describe("with flipper instance", () => {
      it("delegates to adapter", async () => {
        const destinationFlipper = buildFlipper();
        const imported = vi.spyOn(subject.adapter, "import").mockResolvedValue(true);
        await subject.import(destinationFlipper);
        expect(imported).toHaveBeenCalledWith(destinationFlipper);
      });
    });

    describe("with flipper adapter", () => {
      it("delegates to adapter", async () => {
        const destinationFlipper = buildFlipper();
        const imported = vi.spyOn(subject.adapter, "import").mockResolvedValue(true);
        await subject.import(destinationFlipper.adapter);
        expect(imported).toHaveBeenCalledWith(destinationFlipper.adapter);
      });
    });
  });

  describe("#export", () => {
    it("delegates to adapter", async () => {
      expect(await subject.export()).toEqualRuby(await subject.adapter.export());
      expect(await subject.export({ format: "json" })).toEqualRuby(
        await subject.adapter.export({ format: "json" }),
      );
    });
  });

  describe("#memoize=", () => {
    it("delegates to adapter", () => {
      expect((subject.adapter as Memoizable).isMemoizing()).toBeFalsy();
      subject.memoize = true;
      expect((subject.adapter as Memoizable).isMemoizing()).toBeTruthy();
    });
  });

  describe("#memoizing?", () => {
    it("delegates to adapter", () => {
      subject.memoize = false;
      expect((subject.adapter as Memoizable).isMemoizing()).toEqual(subject.isMemoizing());
      subject.memoize = true;
      expect((subject.adapter as Memoizable).isMemoizing()).toEqual(subject.isMemoizing());
    });
  });
});
