import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Gates.PercentageOfActors;

type Actor = InstanceType<typeof Flipper.Types.Actor>;

const actorsFor = (size: number, prefix = ""): Actor[] =>
  Array.from(
    { length: size },
    (_, i) => new Flipper.Types.Actor(new Flipper.Actor(`${prefix}${i + 1}`)),
  );

describe("Flipper::Gates::PercentageOfActors", () => {
  const featureName = "search";

  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    subject = new describedClass();
  });

  function context(
    percentageOfActorsValue: number,
    feature = featureName,
    actors: Actor | Actor[] | null = null,
  ) {
    return new Flipper.FeatureCheckContext({
      featureName: feature,
      values: new Flipper.GateValues({ percentage_of_actors: percentageOfActorsValue }),
      actors: (rbFArray(actors) as Actor[]) || [new Flipper.Types.Actor(new Flipper.Actor("1"))],
    });
  }

  describe("#open?", () => {
    describe("when percentage is 0", () => {
      it("returns false for every actor", () => {
        const actors = actorsFor(100);
        const results = actors.map((actor) => subject.isOpen(context(0, featureName, actor)));
        expect([...new Set(results)]).toEqual([false]);
      });
    });

    describe("when percentage is 100", () => {
      it("returns true for every actor", () => {
        const actors = actorsFor(100);
        const results = actors.map((actor) => subject.isOpen(context(100, featureName, actor)));
        expect([...new Set(results)]).toEqual([true]);
      });
    });

    describe("bucketing stability", () => {
      it("buckets a single actor by crc32 of feature name plus actor value", () => {
        for (const actor of actorsFor(100, "User;")) {
          const expected = Zlib.crc32(`${featureName}${actor.value}`) % 100_000 < 25 * 1_000;
          expect(subject.isOpen(context(25, featureName, actor))).toBe(expected);
        }
      });

      it("buckets multiple actors by crc32 of feature name plus sorted joined actor values", () => {
        const actors = [
          new Flipper.Types.Actor(new Flipper.Actor("User;2")),
          new Flipper.Types.Actor(new Flipper.Actor("User;1")),
          new Flipper.Types.Actor(new Flipper.Actor("Org;3")),
        ];
        const id = `${featureName}${actors
          .map((actor) => actor.value)
          .sort()
          .join("")}`;
        const expected = Zlib.crc32(id) % 100_000 < 25 * 1_000;
        expect(subject.isOpen(context(25, featureName, actors))).toBe(expected);
      });
    });

    describe("when compared against two features", () => {
      const percentage = 0.05;
      const percentageAsInteger = percentage * 100;
      const numberOfActors = 10_000;
      const actors = actorsFor(numberOfActors);

      const enabledActors = (feature: string) =>
        actors.filter((actor) => subject.isOpen(context(percentageAsInteger, feature, actor)));

      it("does not enable both features for same set of actors", () => {
        const [one, two] = ["name_one", "name_two"].map(enabledActors);
        expect(one.map((actor) => actor.value)).not.toEqual(two.map((actor) => actor.value));
      });

      it("enables feature for accurate number of actors for each feature", () => {
        const marginOfError = 0.02 * numberOfActors;
        const expectedEnabledSize = numberOfActors * percentage;

        for (const actualEnabledSize of [
          enabledActors("name_one").length,
          enabledActors("name_two").length,
        ]) {
          expect(actualEnabledSize).toBeWithinDelta(expectedEnabledSize, marginOfError);
        }
      });
    });

    describe("with an array of actors", () => {
      const percentage = 0.05;
      const percentageAsInteger = percentage * 100;
      const numberOfActors = 3_000;

      const userActors = actorsFor(numberOfActors, "User;");
      const teamActors = actorsFor(numberOfActors, "Team;");
      const orgActors = actorsFor(numberOfActors, "Org;");
      const actors = [...userActors, ...teamActors, ...orgActors];

      const enabledActors = (feature: string) =>
        Array.from({ length: actors.length / 3 }, (_, i) => actors.slice(i * 3, i * 3 + 3))
          .filter((group) => subject.isOpen(context(percentageAsInteger, feature, group)))
          .flat();

      it("does not enable both features for same set of actors", () => {
        const [one, two] = ["name_one", "name_two"].map(enabledActors);
        expect(one.map((actor) => actor.value)).not.toEqual(two.map((actor) => actor.value));
      });

      it("enables feature for accurate number of actors for each feature", () => {
        const marginOfError = 0.02 * actors.length;
        const expectedEnabledSize = actors.length * percentage;

        for (const size of [enabledActors("name_one").length, enabledActors("name_two").length]) {
          expect(size).toBeWithinDelta(expectedEnabledSize, marginOfError);
        }
      });

      it("is consistent regardless of order of actors", () => {
        const actors = userActors.slice(0, 10);
        const results = Array.from({ length: 100 }, () => {
          const shuffled = [...actors].sort(() => Math.random() - 0.5);
          return subject.isOpen(context(75, "some_feature", shuffled));
        });
        expect([...new Set(results)]).toEqual([true]);
      });
    });

    describe("for fractional percentage", () => {
      const decimal = 0.001;
      const percentage = decimal * 100;
      const numberOfActors = 10_000;
      const actors = actorsFor(numberOfActors);

      it("enables feature for accurate number of actors", () => {
        const marginOfError = 0.02 * numberOfActors;
        const expectedOpenCount = numberOfActors * decimal;

        const openCount = actors.filter((actor) =>
          subject.isOpen(context(percentage, "feature", [actor])),
        ).length;

        expect(openCount).toBeWithinDelta(expectedOpenCount, marginOfError);
      });
    });
  });
});
