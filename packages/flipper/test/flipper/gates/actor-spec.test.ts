import { rbFArray } from "@blazetrails/ruby-compat/array";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

type ActorType = InstanceType<typeof Flipper.Types.Actor>;

const describedClass = Flipper.Gates.Actor;

describe("Flipper::Gates::Actor", () => {
  const featureName = "search";

  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    subject = new describedClass();
  });

  function context(enabledActorIds: Set<string>, actors: ActorType | ActorType[] | null = null) {
    return new Flipper.FeatureCheckContext({
      featureName,
      values: new Flipper.GateValues({ actors: enabledActorIds }),
      actors: rbFArray(actors) as ActorType[],
    });
  }

  describe("#open?", () => {
    it("returns false when no actors are passed in", () => {
      expect(subject.isOpen(context(new Set(["User;1"]), null))).toBe(false);
    });

    it("returns false when no actors are enabled", () => {
      const actor = new Flipper.Types.Actor(new Flipper.Actor("User;1"));
      expect(subject.isOpen(context(new Set(), actor))).toBe(false);
    });

    it("returns true when any passed in actor is enabled", () => {
      const actors = [
        new Flipper.Types.Actor(new Flipper.Actor("User;1")),
        new Flipper.Types.Actor(new Flipper.Actor("User;2")),
      ];
      expect(subject.isOpen(context(new Set(["User;2"]), actors))).toBe(true);
    });

    it("returns false when none of the passed in actors are enabled", () => {
      const actor = new Flipper.Types.Actor(new Flipper.Actor("User;1"));
      expect(subject.isOpen(context(new Set(["User;2"]), actor))).toBe(false);
    });
  });
});
