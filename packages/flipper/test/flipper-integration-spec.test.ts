import * as KernelRand from "@blazetrails/ruby-compat/kernel-rand";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DSL } from "../lib/dsl.js";
import type { Feature } from "../lib/feature.js";
import { Flipper } from "../lib/flipper.js";

type Group = InstanceType<typeof Flipper.Types.Group>;
type Memory = InstanceType<typeof Flipper.Adapters.Memory>;

class RObject {}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Flipper", () => {
  let adapter: Memory;
  let flipper: DSL;
  let feature: Feature;
  let adminGroup: Group;
  let devGroup: Group;

  beforeEach(() => {
    adapter = new Flipper.Adapters.Memory();
    flipper = Flipper.new(adapter);
    feature = flipper.get("search");
    adminGroup = flipper.group("admins");
    devGroup = flipper.group("devs");
  });

  const adminActor = {
    flipperId: () => 1,
    isAdmin: () => true,
    isDev: () => false,
    flipperProperties: () => ({ admin: true, dev: false }),
  };
  const devActor = {
    flipperId: () => 10,
    isAdmin: () => false,
    isDev: () => true,
    flipperProperties: () => ({ admin: false, dev: true }),
  };

  const adminTruthyActor = {
    flipperId: () => 1,
    isAdmin: () => "true-ish",
    isDev: () => false,
    flipperProperties: () => ({ admin: "true-ish", dev: false }),
  };
  const adminFalseyActor = {
    flipperId: () => 1,
    isAdmin: () => null,
    isDev: () => false,
    flipperProperties: () => ({ admin: null, dev: false }),
  };

  const basicPlanActor = { flipperId: () => 1, flipperProperties: () => ({ plan: "basic" }) };
  const premiumPlanActor = { flipperId: () => 10, flipperProperties: () => ({ plan: "premium" }) };

  const pitt = new Flipper.Actor(1);
  const clooney = new Flipper.Actor(10);

  const fivePercentOfActors = new Flipper.Types.PercentageOfActors(5);
  const fivePercentOfTime = new Flipper.Types.PercentageOfTime(5);

  beforeEach(() => {
    Flipper.register("admins", (actor) => actor.isAdmin());
    Flipper.register("devs", (actor) => actor.isDev());
  });

  describe("#enable", () => {
    describe("with no arguments", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.enable();
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("enables feature for all", async () => {
        expect(await feature.isEnabled()).toEqual(true);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a group", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.enable(adminGroup);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("enables feature for non flipper actor in group", async () => {
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });

      it("does not enable feature for non flipper actor in other group", async () => {
        expect(await feature.isEnabled(devActor)).toEqual(false);
      });

      it("enables feature for flipper actor in group", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(adminActor))).toEqual(true);
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });

      it("does not enable for flipper actor not in group", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(devActor))).toEqual(false);
        expect(await feature.isEnabled(devActor)).toEqual(false);
      });

      it("does not enable feature for all", async () => {
        expect(await feature.isEnabled()).toEqual(false);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with an actor", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.enable(pitt);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("enables feature for actor", async () => {
        expect(await feature.isEnabled(pitt)).toEqual(true);
      });

      it("does not enable feature for other actors", async () => {
        expect(await feature.isEnabled(clooney)).toEqual(false);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a percentage of actors", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.enable(fivePercentOfActors);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("enables feature for actor within percentage", async () => {
        const enabled = (
          await Promise.all(
            Array.from({ length: 100 }, (_, i) => feature.isEnabled(new Flipper.Actor(i + 1))),
          )
        ).filter(Boolean).length;

        expect(enabled).toBeWithinDelta(5, 2);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a float percentage of actors", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.enablePercentageOfActors(5.1);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("enables feature for actor within percentage", async () => {
        const enabled = (
          await Promise.all(
            Array.from({ length: 100 }, (_, i) => feature.isEnabled(new Flipper.Actor(i + 1))),
          )
        ).filter(Boolean).length;

        expect(enabled).toBeWithinDelta(5, 2);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a percentage of time", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.enable(fivePercentOfTime);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("enables feature for time within percentage", async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.04);
        expect(await feature.isEnabled()).toEqual(true);
      });

      it("does not enable feature for time not within percentage", async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.1);
        expect(await feature.isEnabled()).toEqual(false);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with argument that has no gate", () => {
      it("raises error", async () => {
        const actor = new RObject();
        await expect(feature.enable(actor)).rejects.toThrow(
          expect.objectContaining({
            name: "Flipper::GateNotFound",
            message: `Could not find gate for ${rbInspect(actor)}`,
          }),
        );
      });
    });
  });

  describe("#disable", () => {
    describe("with no arguments", () => {
      let result: boolean;
      beforeEach(async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.04);

        await feature.enable(adminGroup);
        await feature.enable(pitt);
        await feature.enable(fivePercentOfActors);
        await feature.enable(fivePercentOfTime);
        result = await feature.disable();
      });

      it("returns true", () => {
        expect(result).toBe(true);
      });

      it("disables feature", async () => {
        expect(await feature.isEnabled()).toEqual(false);
      });

      it("disables for individual actor", async () => {
        expect(await feature.isEnabled(pitt)).toEqual(false);
      });

      it("disables actor in group", async () => {
        expect(await feature.isEnabled(adminActor)).toEqual(false);
      });

      it("disables actor in percentage of actors", async () => {
        const enabled = (
          await Promise.all(
            Array.from({ length: 100 }, (_, i) => feature.isEnabled(new Flipper.Actor(i + 1))),
          )
        ).filter(Boolean).length;

        expect(enabled).toBe(0);
      });

      it("disables percentage of time", async () => {
        expect(await feature.isEnabled(pitt)).toEqual(false);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a group", () => {
      let result: boolean;
      beforeEach(async () => {
        await feature.enable(devGroup);
        await feature.enable(adminGroup);
        result = await feature.disable(adminGroup);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("disables the feature for non flipper actor in the group", async () => {
        expect(await feature.isEnabled(adminActor)).toEqual(false);
      });

      it("does not disable feature for non flipper actor in other groups", async () => {
        expect(await feature.isEnabled(devActor)).toEqual(true);
      });

      it("disables feature for flipper actor in group", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(adminActor))).toEqual(false);
        expect(await feature.isEnabled(adminActor)).toEqual(false);
      });

      it("does not disable feature for flipper actor in other groups", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(devActor))).toEqual(true);
        expect(await feature.isEnabled(devActor)).toEqual(true);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with an actor", () => {
      let result: boolean;
      beforeEach(async () => {
        await feature.enable(pitt);
        await feature.enable(clooney);
        result = await feature.disable(pitt);
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("disables feature for actor", async () => {
        expect(await feature.isEnabled(pitt)).toEqual(false);
      });

      it("does not disable feature for other actors", async () => {
        expect(await feature.isEnabled(clooney)).toEqual(true);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a percentage of actors", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.disable(new Flipper.Types.PercentageOfActors(0));
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("disables feature", async () => {
        const enabled = (
          await Promise.all(
            Array.from({ length: 100 }, (_, i) => feature.isEnabled(new Flipper.Actor(i + 1))),
          )
        ).filter(Boolean).length;

        expect(enabled).toBe(0);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with a percentage of time", () => {
      let result: boolean;
      beforeEach(async () => {
        result = await feature.disable(new Flipper.Types.PercentageOfTime(0));
      });

      it("returns true", () => {
        expect(result).toEqual(true);
      });

      it("disables feature for time within percentage", async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.04);
        expect(await feature.isEnabled()).toEqual(false);
      });

      it("disables feature for time not within percentage", async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.1);
        expect(await feature.isEnabled()).toEqual(false);
      });

      it("adds feature to set of features", async () => {
        expect([...(await flipper.features())].map((x) => x.name)).toContain("search");
      });
    });

    describe("with argument that has no gate", () => {
      it("raises error", async () => {
        const actor = new RObject();
        await expect(feature.disable(actor)).rejects.toThrow(
          expect.objectContaining({
            name: "Flipper::GateNotFound",
            message: `Could not find gate for ${rbInspect(actor)}`,
          }),
        );
      });
    });
  });

  describe("#enabled?", () => {
    describe("with no arguments", () => {
      it("defaults to false", async () => {
        expect(await feature.isEnabled()).toEqual(false);
      });
    });

    describe("with no arguments, but boolean enabled", () => {
      beforeEach(async () => {
        await feature.enable();
      });

      it("returns true", async () => {
        expect(await feature.isEnabled()).toEqual(true);
      });
    });

    describe("for actor in enabled group", () => {
      beforeEach(async () => {
        await feature.enable(adminGroup);
      });

      it("returns true", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(adminActor))).toEqual(true);
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });

      it("returns true for truthy block values", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(adminTruthyActor))).toEqual(true);
        expect(await feature.isEnabled(adminTruthyActor)).toEqual(true);
      });

      it("returns true if any actor is in enabled group", async () => {
        expect(await feature.isEnabled(devActor, adminActor)).toBe(true);
      });
    });

    describe("for actor in disabled group", () => {
      it("returns false", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(devActor))).toEqual(false);
        expect(await feature.isEnabled(devActor)).toEqual(false);
      });

      it("returns false for falsey block values", async () => {
        expect(await feature.isEnabled(new Flipper.Types.Actor(adminFalseyActor))).toEqual(false);
        expect(await feature.isEnabled(adminFalseyActor)).toEqual(false);
      });
    });

    describe("for enabled actor", () => {
      beforeEach(async () => {
        await feature.enable(pitt);
      });

      it("returns true", async () => {
        expect(await feature.isEnabled(pitt)).toEqual(true);
      });
    });

    describe("for not enabled actor", () => {
      it("returns false", async () => {
        expect(await feature.isEnabled(clooney)).toEqual(false);
      });

      it("returns false if all actors are disabled", async () => {
        expect(await feature.isEnabled(clooney, pitt)).toBe(false);
      });

      it("returns true if boolean enabled", async () => {
        await feature.enable();
        expect(await feature.isEnabled(clooney)).toEqual(true);
      });
    });

    describe("for enabled percentage of time", () => {
      beforeEach(async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.04);

        await feature.enable(fivePercentOfTime);
      });

      it("returns true", async () => {
        expect(await feature.isEnabled()).toEqual(true);
        expect(await feature.isEnabled(null)).toEqual(true);
        expect(await feature.isEnabled(pitt)).toEqual(true);
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });
    });

    describe("for enabled float percentage of time", () => {
      beforeEach(async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.04);

        await feature.enablePercentageOfTime(4.1);
      });

      it("returns true", async () => {
        expect(await feature.isEnabled()).toEqual(true);
        expect(await feature.isEnabled(null)).toEqual(true);
        expect(await feature.isEnabled(pitt)).toEqual(true);
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });
    });

    describe("for NOT enabled integer percentage of time", () => {
      beforeEach(async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.1);

        await feature.enable(fivePercentOfTime);
      });

      it("returns false", async () => {
        expect(await feature.isEnabled()).toEqual(false);
        expect(await feature.isEnabled(null)).toEqual(false);
        expect(await feature.isEnabled(pitt)).toEqual(false);
        expect(await feature.isEnabled(adminActor)).toEqual(false);
      });

      it("returns true if boolean enabled", async () => {
        await feature.enable();
        expect(await feature.isEnabled()).toEqual(true);
        expect(await feature.isEnabled(null)).toEqual(true);
        expect(await feature.isEnabled(pitt)).toEqual(true);
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });
    });

    describe("for NOT enabled float percentage of time", () => {
      beforeEach(async () => {
        vi.spyOn(KernelRand, "kernelRand").mockReturnValue(0.1);

        await feature.enablePercentageOfTime(9.9);
      });

      it("returns false", async () => {
        expect(await feature.isEnabled()).toEqual(false);
        expect(await feature.isEnabled(null)).toEqual(false);
        expect(await feature.isEnabled(pitt)).toEqual(false);
        expect(await feature.isEnabled(adminActor)).toEqual(false);
      });

      it("returns true if boolean enabled", async () => {
        await feature.enable();
        expect(await feature.isEnabled()).toEqual(true);
        expect(await feature.isEnabled(null)).toEqual(true);
        expect(await feature.isEnabled(pitt)).toEqual(true);
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });
    });

    describe("for a non flipper actor", () => {
      beforeEach(async () => {
        await feature.enable(adminGroup);
      });

      it("returns true if in enabled group", async () => {
        expect(await feature.isEnabled(adminActor)).toEqual(true);
      });

      it("returns false if not in enabled group", async () => {
        expect(await feature.isEnabled(devActor)).toEqual(false);
      });

      it("retruns true if any actor is true", async () => {
        expect(await feature.isEnabled(adminActor, devActor)).toEqual(true);
      });

      it("returns true if boolean enabled", async () => {
        await feature.enable();
        expect(await feature.isEnabled(adminActor)).toEqual(true);
        expect(await feature.isEnabled(devActor)).toEqual(true);
      });
    });
  });

  describe("enabling multiple groups, disabling everything, then enabling one group", () => {
    beforeEach(async () => {
      await feature.enable(adminGroup);
      await feature.enable(devGroup);
      await feature.disable();
      await feature.enable(adminGroup);
    });

    it("enables feature for object in enabled group", async () => {
      expect(await feature.isEnabled(adminActor)).toEqual(true);
    });

    it("does not enable feature for object in not enabled group", async () => {
      expect(await feature.isEnabled(devActor)).toEqual(false);
    });
  });

  describe("for expression", () => {
    it("works", async () => {
      await feature.enable(Flipper.property("plan").eq("basic"));

      expect(await feature.isEnabled()).toBe(false);
      expect(await feature.isEnabled(basicPlanActor)).toBe(true);
      expect(await feature.isEnabled(premiumPlanActor)).toBe(false);
      expect(await feature.isEnabled(adminActor)).toBe(false);
    });

    it("is disabled instead of raising for an expression this version does not know", async () => {
      const unknown = { GreaterThan: [{ Unreleased: [{ Property: ["plan"] }] }, "basic"] };
      const export_ = Flipper.Typecast.toJSON({
        version: 1,
        features: {
          search: {
            boolean: null,
            groups: [],
            actors: [],
            expression: unknown,
            percentage_of_actors: null,
            percentage_of_time: null,
          },
        },
      });
      await adapter.import(new Flipper.Exporters.Json.Export({ contents: export_ }));

      expect(await feature.isEnabled(basicPlanActor)).toBe(false);
      expect(await feature.isEnabled()).toBe(false);
    });

    it("works for true expression with no actor", async () => {
      await feature.enable(Flipper.boolean(true));
      expect(await feature.isEnabled()).toBe(true);
    });

    it("works for multiple actors", async () => {
      await feature.enable(Flipper.property("plan").eq("basic"));

      expect(await feature.isEnabled(basicPlanActor, premiumPlanActor)).toBe(true);
      expect(await feature.isEnabled(premiumPlanActor, basicPlanActor)).toBe(true);
      expect(await feature.isEnabled(premiumPlanActor, adminActor)).toBe(false);
    });
  });

  describe("for Any", () => {
    it("works", async () => {
      const expression = Flipper.any(
        Flipper.property("plan").eq("basic"),
        Flipper.property("plan").eq("plus"),
      );
      await feature.enable(expression);

      expect(await feature.isEnabled(basicPlanActor)).toBe(true);
      expect(await feature.isEnabled(premiumPlanActor)).toBe(false);
    });
  });

  describe("for FeatureEnabled", () => {
    let originalInstance: DSL;
    beforeEach(() => {
      originalInstance = Flipper.instance;
      Flipper.instance = flipper;
    });

    afterEach(() => {
      Flipper.instance = originalInstance;
      Thread.current().set("flipper_evaluating_features", null);
    });

    it("returns true when referenced feature is enabled", async () => {
      await flipper.enable("search_beta");
      await feature.enable(Flipper.featureEnabled("search_beta"));

      expect(await feature.isEnabled()).toBe(true);
    });

    it("returns false when referenced feature is disabled", async () => {
      await feature.enable(Flipper.featureEnabled("search_beta"));

      expect(await feature.isEnabled()).toBe(false);
    });

    it("passes actor through to referenced feature", async () => {
      await flipper.enableActor("search_beta", pitt);
      await feature.enable(Flipper.featureEnabled("search_beta"));

      expect(await feature.isEnabled(pitt)).toBe(true);
      expect(await feature.isEnabled(clooney)).toBe(false);
    });

    it("returns false on circular dependency", async () => {
      await feature.enable(Flipper.featureEnabled("other"));
      await flipper.get("other").enable(Flipper.featureEnabled("search"));

      expect(await feature.isEnabled()).toBe(false);
    });

    it("returns false on self-reference", async () => {
      await feature.enable(Flipper.featureEnabled("search"));

      expect(await feature.isEnabled()).toBe(false);
    });

    it("cleans up thread-local state after evaluation", async () => {
      await flipper.enable("search_beta");
      await feature.enable(Flipper.featureEnabled("search_beta"));

      await feature.isEnabled();
      const evaluating = Thread.current().get("flipper_evaluating_features") as Set<unknown> | null;
      expect(evaluating == null || isEmpty(evaluating)).toBe(true);
    });

    it("cleans up thread-local state after self-reference", async () => {
      await feature.enable(Flipper.featureEnabled("search"));

      await feature.isEnabled();
      const evaluating = Thread.current().get("flipper_evaluating_features") as Set<unknown> | null;
      expect(evaluating == null || isEmpty(evaluating)).toBe(true);
    });

    it("cleans up thread-local state after circular dependency", async () => {
      await feature.enable(Flipper.featureEnabled("other"));
      await flipper.get("other").enable(Flipper.featureEnabled("search"));

      await feature.isEnabled();
      const evaluating = Thread.current().get("flipper_evaluating_features") as Set<unknown> | null;
      expect(evaluating == null || isEmpty(evaluating)).toBe(true);
    });
  });

  describe("for FeatureDisabled", () => {
    let originalInstance: DSL;
    beforeEach(() => {
      originalInstance = Flipper.instance;
      Flipper.instance = flipper;
    });

    afterEach(() => {
      Flipper.instance = originalInstance;
      Thread.current().set("flipper_evaluating_features", null);
    });

    it("returns true when referenced feature is disabled", async () => {
      await feature.enable(Flipper.featureDisabled("old_checkout"));

      expect(await feature.isEnabled()).toBe(true);
    });

    it("returns false when referenced feature is enabled", async () => {
      await flipper.enable("old_checkout");
      await feature.enable(Flipper.featureDisabled("old_checkout"));

      expect(await feature.isEnabled()).toBe(false);
    });
  });

  describe("for FeatureEnabled composed with other expressions", () => {
    let originalInstance: DSL;
    beforeEach(() => {
      originalInstance = Flipper.instance;
      Flipper.instance = flipper;
    });

    afterEach(() => {
      Flipper.instance = originalInstance;
      Thread.current().set("flipper_evaluating_features", null);
    });

    it("works with Any", async () => {
      await feature.enable(
        Flipper.any(Flipper.featureEnabled("beta_program"), Flipper.property("plan").eq("basic")),
      );

      expect(await feature.isEnabled(basicPlanActor)).toBe(true);
      expect(await feature.isEnabled(premiumPlanActor)).toBe(false);

      await flipper.enable("beta_program");
      expect(await feature.isEnabled(premiumPlanActor)).toBe(true);
    });

    it("works with All", async () => {
      await flipper.enable("basic_search");
      await feature.enable(
        Flipper.all(Flipper.featureEnabled("basic_search"), Flipper.property("plan").eq("basic")),
      );

      expect(await feature.isEnabled(basicPlanActor)).toBe(true);
      expect(await feature.isEnabled(premiumPlanActor)).toBe(false);
    });
  });

  describe("for All", () => {
    it("works", async () => {
      const trueActor = new Flipper.Actor("User;1", { plan: "basic", age: 21 });
      const falseActor = new Flipper.Actor("User;1", { plan: "basic", age: 20 });
      const expression = Flipper.all(
        Flipper.property("plan").eq("basic"),
        Flipper.property("age").eq(21),
      );
      await feature.enable(expression);

      expect(await feature.isEnabled(trueActor)).toBe(true);
      expect(await feature.isEnabled(falseActor)).toBe(false);
    });

    it("works when nested", async () => {
      const adminActor = new Flipper.Actor("User;1", { admin: true });
      const trueActor = new Flipper.Actor("User;1", { plan: "basic", age: 21 });
      const falseActor = new Flipper.Actor("User;1", { plan: "basic", age: 20 });
      const expression = Flipper.any(
        Flipper.property("admin").eq(true),
        Flipper.all(Flipper.property("plan").eq("basic"), Flipper.property("age").eq(21)),
      );

      await feature.enable(expression);

      expect(await feature.isEnabled(adminActor)).toBe(true);
      expect(await feature.isEnabled(trueActor)).toBe(true);
      expect(await feature.isEnabled(falseActor)).toBe(false);
    });
  });
});
