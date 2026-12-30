import { Time } from "@blazetrails/date";
import { beforeEach, describe, expect, it } from "vitest";
import type { Expression } from "../../../lib/expression.js";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Gates.Expression;

describe("Flipper::Gates::Expression", () => {
  const featureName = "search";

  let subject: InstanceType<typeof describedClass>;
  beforeEach(() => {
    subject = new describedClass();
  });

  function context(
    expression: unknown,
    { properties = {} }: { properties?: Record<string, unknown> } = {},
  ) {
    return new Flipper.FeatureCheckContext({
      featureName,
      values: new Flipper.GateValues({ expression }),
      actors: [new Flipper.Types.Actor(new Flipper.Actor(1, properties))],
    });
  }

  describe("#enabled?", () => {
    describe("for nil value", () => {
      it("returns false", () => {
        expect(subject.isEnabled(null)).toEqual(false);
      });
    });

    describe("for empty value", () => {
      it("returns false", () => {
        expect(subject.isEnabled({})).toEqual(false);
      });
    });

    describe("for not empty value", () => {
      it("returns true", () => {
        expect(subject.isEnabled({ Boolean: [true] })).toEqual(true);
      });
    });
  });

  describe("#open?", () => {
    describe("for expression that evaluates to true", () => {
      it("returns true", async () => {
        const expression = Flipper.boolean(true).eq(true);
        expect(await subject.isOpen(context(expression.value))).toBe(true);
      });
    });

    describe("for an expression this version of flipper does not know", () => {
      it("returns false", async () => {
        const expression = { GreaterThan: [{ Unreleased: [{ Property: ["age"] }] }, 21] };
        expect(await subject.isOpen(context(expression, { properties: { age: 30 } }))).toBe(false);
      });

      it("returns false for a name that is only a top-level constant", async () => {
        const expression = { Integer: [{ Property: ["age"] }] };
        expect(await subject.isOpen(context(expression, { properties: { age: 30 } }))).toBe(false);
      });
    });

    describe("for a time expression on a property the actor does not have", () => {
      it("returns false", async () => {
        const time = Flipper.time(Flipper.property("trial_ends_at"));
        const expression = Flipper.now().gt(time);
        expect(await subject.isOpen(context(expression.value))).toBe(false);
      });
    });

    describe("for expressions on property values of the wrong type", () => {
      for (const [description, expression, properties] of [
        [
          "a hash as a number",
          { GreaterThan: [{ Number: [{ Property: ["x"] }] }, 1] },
          { x: { a: 1 } },
        ],
        [
          "an array as a percentage",
          { GreaterThan: [{ Percentage: [{ Property: ["x"] }] }, 1] },
          { x: [1] },
        ],
        [
          "an array as a percentage under a limit",
          { LessThan: [{ Percentage: [{ Property: ["x"] }] }, 1] },
          { x: [1] },
        ],
        [
          "a missing percentage",
          { PercentageOfActors: [{ Property: ["flipper_id"] }, { Property: ["x"] }] },
          {},
        ],
        [
          "a string percentage",
          { PercentageOfActors: [{ Property: ["flipper_id"] }, { Property: ["x"] }] },
          { x: "50" },
        ],
        [
          "a string as a random max",
          { LessThan: [{ Random: [{ Property: ["x"] }] }, 1] },
          { x: "abc" },
        ],
        [
          "infinity as a time",
          { GreaterThan: [{ Now: [] }, { Time: [{ Property: ["x"] }] }] },
          { x: Infinity },
        ],
      ] as const) {
        it(`returns false for ${description}`, async () => {
          expect(await subject.isOpen(context(expression, { properties }))).toBe(false);
        });
      }
    });

    describe("for expression that evaluates to false", () => {
      it("returns false", async () => {
        const expression = Flipper.boolean(true).eq(false);
        expect(await subject.isOpen(context(expression.value))).toBe(false);
      });
    });

    describe("for properties that have string keys", () => {
      it("returns true when expression evalutes to true", async () => {
        const expression = Flipper.property("type").eq("User");
        const checkContext = context(expression.value, { properties: { type: "User" } });
        expect(await subject.isOpen(checkContext)).toBe(true);
      });

      it("returns false when expression evaluates to false", async () => {
        const expression = Flipper.property("type").eq("User");
        const checkContext = context(expression.value, { properties: { type: "Org" } });
        expect(await subject.isOpen(checkContext)).toBe(false);
      });
    });

    describe("for actor in context", () => {
      it("passes actor to expression context", async () => {
        const actor = new Flipper.Actor("User;1", { type: "User" });
        const wrappedActor = new Flipper.Types.Actor(actor);
        const expression = Flipper.property("flipper_id").eq("User;1");
        const ctx = new Flipper.FeatureCheckContext({
          featureName,
          values: new Flipper.GateValues({ expression: expression.value }),
          actors: [wrappedActor],
        });
        expect(await subject.isOpen(ctx)).toBe(true);
      });

      it("passes nil actor when no actors provided", async () => {
        const expression = Flipper.boolean(true).eq(true);
        const ctx = new Flipper.FeatureCheckContext({
          featureName,
          values: new Flipper.GateValues({ expression: expression.value }),
          actors: null,
        });
        expect(await subject.isOpen(ctx)).toBe(true);
      });
    });

    describe("for properties that have symbol keys", () => {
      it("returns true when expression evalutes to true", async () => {
        const expression = Flipper.property("type").eq("User");
        const checkContext = context(expression.value, { properties: { type: "User" } });
        expect(await subject.isOpen(checkContext)).toBe(true);
      });

      it("returns false when expression evaluates to false", async () => {
        const expression = Flipper.property("type").eq("User");
        const checkContext = context(expression.value, { properties: { type: "Org" } });
        expect(await subject.isOpen(checkContext)).toBe(false);
      });
    });

    describe("for semver expressions", () => {
      let expression: Expression;
      beforeEach(() => {
        expression = Flipper.semver(Flipper.property("app_version")).gte(Flipper.semver("2.3.1"));
      });

      it("enables for versions at or above the minimum", async () => {
        for (const appVersion of ["2.3.1", "2.10.0", "v3"]) {
          const checkContext = context(expression.value, {
            properties: { app_version: appVersion },
          });
          expect(await subject.isOpen(checkContext), `expected ${appVersion} to be enabled`).toBe(
            true,
          );
        }
      });

      it("does not enable for versions below the minimum", async () => {
        for (const appVersion of ["2.3.0", "2.3.1-beta.1", "1.99.99"]) {
          const checkContext = context(expression.value, {
            properties: { app_version: appVersion },
          });
          expect(await subject.isOpen(checkContext), `expected ${appVersion} to be disabled`).toBe(
            false,
          );
        }
      });

      it("does not enable for missing or malformed versions", async () => {
        for (const appVersion of [null, "", "not a version", 2.3]) {
          const properties = appVersion == null ? {} : { app_version: appVersion };
          expect(await subject.isOpen(context(expression.value, { properties }))).toBe(false);
        }
      });
    });

    describe("for time-based expressions", () => {
      it("enables when now is past a scheduled epoch", async () => {
        const pastEpoch = Time.now().toI() - 86_400;
        const expression = Flipper.now().gte(Flipper.time(pastEpoch));
        expect(await subject.isOpen(context(expression.value))).toBe(true);
      });

      it("does not enable when now is before a future epoch", async () => {
        const futureEpoch = Time.now().toI() + 86_400;
        const expression = Flipper.now().gte(Flipper.time(futureEpoch));
        expect(await subject.isOpen(context(expression.value))).toBe(false);
      });

      it("enables when now is past a scheduled datetime", async () => {
        const pastTime = (Time.now().utc().minus(86_400) as Time).iso8601();
        const expression = Flipper.now().gte(Flipper.time(pastTime));
        expect(await subject.isOpen(context(expression.value))).toBe(true);
      });

      it("does not enable when now is before a future datetime", async () => {
        const futureTime = Time.now().utc().plus(86_400).iso8601();
        const expression = Flipper.now().gte(Flipper.time(futureTime));
        expect(await subject.isOpen(context(expression.value))).toBe(false);
      });

      it("enables expiring features with lt", async () => {
        const futureTime = Time.now().utc().plus(86_400).iso8601();
        const expression = Flipper.now().lt(Flipper.time(futureTime));
        expect(await subject.isOpen(context(expression.value))).toBe(true);
      });

      it("disables expired features with lt", async () => {
        const pastTime = (Time.now().utc().minus(86_400) as Time).iso8601();
        const expression = Flipper.now().lt(Flipper.time(pastTime));
        expect(await subject.isOpen(context(expression.value))).toBe(false);
      });

      it("enables within a time window using all", async () => {
        const startTime = (Time.now().utc().minus(86_400) as Time).iso8601();
        const endTime = Time.now().utc().plus(86_400).iso8601();
        const expression = Flipper.all(
          Flipper.now().gte(Flipper.time(startTime)),
          Flipper.now().lt(Flipper.time(endTime)),
        );
        expect(await subject.isOpen(context(expression.value))).toBe(true);
      });

      it("does not enable outside a time window", async () => {
        const startTime = Time.now().utc().plus(86_400).iso8601();
        const endTime = Time.now().utc().plus(172_800).iso8601();
        const expression = Flipper.all(
          Flipper.now().gte(Flipper.time(startTime)),
          Flipper.now().lt(Flipper.time(endTime)),
        );
        expect(await subject.isOpen(context(expression.value))).toBe(false);
      });
    });
  });

  describe("#protects?", () => {
    it("returns true for Flipper::Expression", () => {
      const expression = Flipper.number(20).eq(20);
      expect(subject.isProtects(expression)).toBe(true);
    });

    it("returns true for Hash", () => {
      const expression = Flipper.number(20).eq(20);
      expect(subject.isProtects(expression.value)).toBe(true);
    });

    it("returns false for other things", () => {
      expect(subject.isProtects(false)).toBe(false);
    });
  });

  describe("#wrap", () => {
    it("returns self for Flipper::Expression", () => {
      const expression = Flipper.number(20).eq(20);
      expect(subject.wrap(expression)).toBe(expression);
    });

    it("returns Flipper::Expression for Hash", () => {
      const expression = Flipper.number(20).eq(20);
      expect(subject.wrap(expression.value)).toBeInstanceOf(Flipper.Expression);
      expect(subject.wrap(expression.value)).toEqualRuby(expression);
    });
  });
});
