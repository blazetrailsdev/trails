import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it } from "vitest";
import { OperationLogger } from "../../../../lib/adapters/operation-logger.js";
import type { Expression } from "../../../../lib/expression.js";
import type { Feature } from "../../../../lib/feature.js";
import { Flipper } from "../../../../lib/flipper.js";

const { FeatureSynchronizer } = Flipper.Adapters.Sync;

describe("Flipper::Adapters::Sync::FeatureSynchronizer", () => {
  let adapter: OperationLogger;
  let feature: Feature;
  let planExpression: Expression;
  let ageExpression: Expression;

  function expectNoEnableOrDisable(): void {
    expect(adapter.count("enable")).toBe(0);
    expect(adapter.count("disable")).toBe(0);
  }

  function expectOnlyEnable(): void {
    expect(adapter.count("enable")).toBe(1);
    expect(adapter.count("disable")).toBe(0);
  }

  function expectOnlyDisable(): void {
    expect(adapter.count("enable")).toBe(0);
    expect(adapter.count("disable")).toBe(1);
  }

  beforeEach(() => {
    adapter = new OperationLogger(new Flipper.Adapters.Memory());
    feature = Flipper.new(adapter).get("search");
    planExpression = Flipper.property("plan").eq("basic");
    ageExpression = Flipper.property("age").gte(21);
  });

  describe("when remote disabled", () => {
    const remote = new Flipper.GateValues({});

    it("does nothing if local is disabled", async () => {
      await feature.disable();
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect((await adapter.get(feature))["boolean"]).toBeNull();
      expectNoEnableOrDisable();
    });

    it("disables if local is enabled", async () => {
      await feature.enable();
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect((await adapter.get(feature))["boolean"]).toBeNull();
      expectOnlyDisable();
    });
  });

  describe("when remote boolean enabled", () => {
    const remote = new Flipper.GateValues({ boolean: true });

    it("does nothing if local boolean enabled", async () => {
      await feature.enable();
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.booleanValue()).toBe(true);
      expectNoEnableOrDisable();
    });

    it("enables if local is disabled", async () => {
      await feature.disable();
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.booleanValue()).toBe(true);
      expectOnlyEnable();
    });
  });

  describe("when remote conditionally enabled", () => {
    it("disables feature locally and syncs conditional enablements", async () => {
      await feature.enable();
      adapter.reset();
      const remoteGateValuesHash = {
        boolean: null,
        actors: new Set(["1"]),
        groups: new Set(["staff"]),
        expression: planExpression.value,
        percentage_of_time: 10,
        percentage_of_actors: 15,
      };
      const remote = new Flipper.GateValues(remoteGateValuesHash);

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      const localGateValuesHash = await adapter.get(feature);
      expect(localGateValuesHash["boolean"]).toBeNull();
      expect(localGateValuesHash["actors"]).toEqualRuby(new Set(["1"]));
      expect(localGateValuesHash["groups"]).toEqualRuby(new Set(["staff"]));
      expect(localGateValuesHash["expression"]).toEqual(planExpression.value);
      expect(localGateValuesHash["percentage_of_time"]).toEqual("10");
      expect(localGateValuesHash["percentage_of_actors"]).toEqual("15");
    });

    it("updates expression when remote is updated", async () => {
      const anyExpression = Flipper.any(planExpression, ageExpression);
      const remote = new Flipper.GateValues({ expression: anyExpression.value });
      await feature.enableExpression(ageExpression);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.expressionValue()).toEqual(anyExpression.value);
      expectOnlyEnable();
    });

    it("mirrors a remote expression containing empty groups without raising", async () => {
      const remote = new Flipper.GateValues({ expression: { Any: [] } });
      await feature.enableExpression(planExpression);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.expressionValue()).toEqual({ Any: [] });
      expectOnlyEnable();
    });

    it("does nothing to expression if in sync", async () => {
      const remote = new Flipper.GateValues({ expression: planExpression.value });
      await feature.enableExpression(planExpression);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.expressionValue()).toEqual(planExpression.value);
      expectNoEnableOrDisable();
    });

    it("updates expression when remote conditionally enabled but expression is nil", async () => {
      const remote = new Flipper.GateValues({ expression: null, actors: new Set(["1"]) });
      await feature.enableExpression(planExpression);
      await feature.enableActor(new Flipper.Actor("1"));
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.expressionValue()).toEqual(null);
      expectOnlyDisable();
    });

    it("adds remotely added actors", async () => {
      const remote = new Flipper.GateValues({ actors: new Set(["1", "2"]) });
      await feature.enableActor(new Flipper.Actor("1"));
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.actorsValue()).toEqualRuby(new Set(["1", "2"]));
      expectOnlyEnable();
    });

    it("removes remotely removed actors", async () => {
      const remote = new Flipper.GateValues({ actors: new Set(["1"]) });
      await feature.enableActor(new Flipper.Actor("1"));
      await feature.enableActor(new Flipper.Actor("2"));
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.actorsValue()).toEqualRuby(new Set(["1"]));
      expectOnlyDisable();
    });

    it("does nothing to actors if in sync", async () => {
      const remote = new Flipper.GateValues({ actors: new Set(["1"]) });
      await feature.enableActor(new Flipper.Actor("1"));
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.actorsValue()).toEqualRuby(new Set(["1"]));
      expectNoEnableOrDisable();
    });

    it("adds remotely added groups", async () => {
      const remote = new Flipper.GateValues({ groups: new Set(["staff", "early_access"]) });
      await feature.enableGroup("staff");
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.groupsValue()).toEqualRuby(new Set(["staff", "early_access"]));
      expectOnlyEnable();
    });

    it("removes remotely removed groups", async () => {
      const remote = new Flipper.GateValues({ groups: new Set(["staff"]) });
      await feature.enableGroup("staff");
      await feature.enableGroup("early_access");
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.groupsValue()).toEqualRuby(new Set(["staff"]));
      expectOnlyDisable();
    });

    it("does nothing if groups in sync", async () => {
      const remote = new Flipper.GateValues({ groups: new Set(["staff"]) });
      await feature.enableGroup("staff");
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.groupsValue()).toEqualRuby(new Set(["staff"]));
      expectNoEnableOrDisable();
    });

    it("updates percentage of actors when remote is updated", async () => {
      const remote = new Flipper.GateValues({ percentage_of_actors: 25 });
      await feature.enablePercentageOfActors(10);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.percentageOfActorsValue()).toBe(25);
      expectOnlyEnable();
    });

    it("does nothing if local percentage of actors matches remote", async () => {
      const remote = new Flipper.GateValues({ percentage_of_actors: 25 });
      await feature.enablePercentageOfActors(25);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.percentageOfActorsValue()).toBe(25);
      expectNoEnableOrDisable();
    });

    it("updates percentage of time when remote is updated", async () => {
      const remote = new Flipper.GateValues({ percentage_of_time: 25 });
      await feature.enablePercentageOfTime(10);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.percentageOfTimeValue()).toBe(25);
      expectOnlyEnable();
    });

    it("does nothing if local percentage of time matches remote", async () => {
      const remote = new Flipper.GateValues({ percentage_of_time: 25 });
      await feature.enablePercentageOfTime(25);
      adapter.reset();

      await new FeatureSynchronizer(feature, await feature.gateValues(), remote).call();

      expect(await feature.percentageOfTimeValue()).toBe(25);
      expectNoEnableOrDisable();
    });
  });
});
