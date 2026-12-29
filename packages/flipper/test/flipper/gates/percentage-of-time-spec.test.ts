import { rbFArray } from "@blazetrails/ruby-compat/array";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Gates.PercentageOfTime;

describe("Flipper::Gates::PercentageOfTime", () => {
  const featureName = "search";

  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    subject = new describedClass();
  });

  function context(percentageOfTimeValue: number, feature = featureName, actors: unknown = null) {
    return new Flipper.FeatureCheckContext({
      featureName: feature,
      values: new Flipper.GateValues({ percentage_of_time: percentageOfTimeValue }),
      actors: (rbFArray(actors) as InstanceType<typeof Flipper.Types.Actor>[]) || [
        new Flipper.Types.Actor(new Flipper.Actor("1")),
      ],
    });
  }

  describe("#open?", () => {
    it("always returns false when percentage of time is 0", () => {
      const results = Array.from({ length: 1_000 }, () => subject.isOpen(context(0)));
      expect([...new Set(results)]).toEqual([false]);
    });

    it("always returns true when percentage of time is 100", () => {
      const results = Array.from({ length: 1_000 }, () => subject.isOpen(context(100)));
      expect([...new Set(results)]).toEqual([true]);
    });

    describe("for fractional percentage", () => {
      const decimal = 0.001;
      const percentage = decimal * 100;
      const numberOfInvocations = 10_000;

      it("enables feature for accurate percentage of time", () => {
        const marginOfError = 0.02 * numberOfInvocations;
        const expectedOpenCount = numberOfInvocations * decimal;

        const openCount = Array.from({ length: numberOfInvocations }).filter(() =>
          subject.isOpen(context(percentage, "feature", new Flipper.Actor("1"))),
        ).length;

        expect(openCount).toBeWithinDelta(expectedOpenCount, marginOfError);
      });
    });
  });
});
