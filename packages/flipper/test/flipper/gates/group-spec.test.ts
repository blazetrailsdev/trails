import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Gates.Group;

describe("Flipper::Gates::Group", () => {
  const featureName = "search";

  let subject: InstanceType<typeof describedClass>;
  beforeEach(() => {
    subject = new describedClass();
  });

  function context(set: Set<string>) {
    return new Flipper.FeatureCheckContext({
      featureName,
      values: new Flipper.GateValues({ groups: set }),
      actors: [new Flipper.Types.Actor(new Flipper.Actor("5"))],
    });
  }

  describe("#open?", () => {
    describe("with a group in adapter, but not registered", () => {
      beforeEach(() => {
        Flipper.register("staff", (_actor) => true);
      });

      it("ignores group", async () => {
        expect(await subject.isOpen(context(new Set(["newbs", "staff"])))).toBe(true);
      });
    });

    describe("thing that does not respond to method in group block", () => {
      beforeEach(() => {
        Flipper.register("stinkers", (actor) => rbFSend(actor, "isStinker"));
      });

      it("raises error", async () => {
        await expect(subject.isOpen(context(new Set(["stinkers"])))).rejects.toThrow(NoMethodError);
      });
    });
  });

  describe("#wrap", () => {
    it("returns group instance for symbol", () => {
      const group = Flipper.register("admins", () => {});
      expect(subject.wrap(":admins")).toEqualRuby(group);
    });

    it("returns group instance for group instance", () => {
      const group = Flipper.register("admins", () => {});
      expect(subject.wrap(group)).toEqualRuby(group);
    });
  });

  describe("#protects?", () => {
    it("returns true for group", () => {
      const group = Flipper.register("admins", () => {});
      expect(subject.isProtects(group)).toBe(true);
    });

    it("returns true for symbol", () => {
      expect(subject.isProtects(":admins")).toBe(true);
    });
  });
});
