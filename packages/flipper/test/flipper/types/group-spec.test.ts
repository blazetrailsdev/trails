import { rbRegMatchM } from "@blazetrails/ruby-compat/string/sub";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Types.Group;
type Group = InstanceType<typeof describedClass>;

describe("Flipper::Types::Group", () => {
  let fakeContext: object;
  let subject: Group;

  beforeEach(() => {
    fakeContext = {};
    subject = Flipper.register("admins", (actor) => actor.isAdmin());
  });

  describe(".wrap", () => {
    describe("with group instance", () => {
      it("returns group instance", () => {
        expect(describedClass.wrap(subject)).toEqualRuby(subject);
      });
    });

    describe("with Symbol group name", () => {
      it("returns group instance", () => {
        expect(describedClass.wrap(`:${subject.name}`)).toEqualRuby(subject);
      });
    });

    describe("with String group name", () => {
      it("returns group instance", () => {
        expect(describedClass.wrap(subject.name)).toEqualRuby(subject);
      });
    });
  });

  it("initializes with name", () => {
    const group = new describedClass("admins");
    expect(group).toBeInstanceOf(describedClass);
  });

  describe("#name", () => {
    it("returns name", () => {
      expect(subject.name).toEqual("admins");
    });
  });

  describe("#match?", () => {
    let adminActor: object;
    let nonAdminActor: object;

    beforeEach(() => {
      adminActor = { isAdmin: () => true };
      nonAdminActor = { isAdmin: () => false };
    });

    it("returns true if block matches", () => {
      expect(subject.isMatch(adminActor, fakeContext)).toEqual(true);
    });

    it("returns false if block does not match", () => {
      expect(subject.isMatch(nonAdminActor, fakeContext)).toEqual(false);
    });

    it("returns true for truthy block results", () => {
      const group = new describedClass("examples", (actor) =>
        rbRegMatchM(/@example\.com/, actor.email()),
      );
      expect(group.isMatch({ email: () => "foo@example.com" }, fakeContext)).toBeRubyTruthy();
    });

    it("returns false for falsey block results", () => {
      const group = new describedClass("examples", (_actor) => null);
      expect(group.isMatch({}, fakeContext)).toBeRubyFalsy();
    });

    it("returns true for truthy shortand block results", () => {
      const actor = new (class {
        isAdmin() {
          return true;
        }
      })();

      const group = new describedClass("admin", (actor) => actor.isAdmin());
      expect(group.isMatch(actor, fakeContext)).toBeRubyTruthy();
    });

    it("returns false for falsy shortand block results", () => {
      const actor = new (class {
        isAdmin() {
          return false;
        }
      })();

      const group = new describedClass("admin", (actor) => actor.isAdmin());
      expect(group.isMatch(actor, fakeContext)).toBeRubyFalsy();
    });

    it("can yield without context as block argument", () => {
      const context = new Flipper.FeatureCheckContext({
        featureName: "my_feature",
        values: new Flipper.GateValues({}),
        actors: [new Flipper.Types.Actor(new Flipper.Actor("1"))],
      });
      const group = Flipper.register("group_with_context", (actor) => actor);
      const yieldedActor = group.isMatch(adminActor, context);
      expect(yieldedActor).toBe(adminActor);
    });

    it("can yield with context as block argument", () => {
      const context = new Flipper.FeatureCheckContext({
        featureName: "my_feature",
        values: new Flipper.GateValues({}),
        actors: [new Flipper.Types.Actor(new Flipper.Actor("1"))],
      });
      const group = Flipper.register("group_with_context", (actor, context) => [actor, context]);
      const [yieldedActor, yieldedContext] = group.isMatch(adminActor, context) as unknown[];
      expect(yieldedActor).toBe(adminActor);
      expect(yieldedContext).toBe(context);
    });
  });
});
