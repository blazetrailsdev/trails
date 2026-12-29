import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Gates.Boolean;

describe("Flipper::Gates::Boolean", () => {
  const featureName = "search";

  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    subject = new describedClass();
  });

  function context(bool: boolean) {
    return new Flipper.FeatureCheckContext({
      featureName,
      values: new Flipper.GateValues({ boolean: bool }),
      actors: [new Flipper.Types.Actor(new Flipper.Actor("1"))],
    });
  }

  describe("#enabled?", () => {
    describe("for true value", () => {
      it("returns true", () => {
        expect(subject.isEnabled(true)).toEqual(true);
      });
    });

    describe("for false value", () => {
      it("returns false", () => {
        expect(subject.isEnabled(false)).toEqual(false);
      });
    });
  });

  describe("#open?", () => {
    describe("for true value", () => {
      it("returns true", () => {
        expect(subject.isOpen(context(true))).toBe(true);
      });
    });

    describe("for false value", () => {
      it("returns false", () => {
        expect(subject.isOpen(context(false))).toBe(false);
      });
    });
  });

  describe("#protects?", () => {
    it("returns true for boolean type", () => {
      expect(subject.isProtects(new Flipper.Types.Boolean(true))).toBe(true);
    });

    it("returns true for true", () => {
      expect(subject.isProtects(true)).toBe(true);
    });

    it("returns true for false", () => {
      expect(subject.isProtects(false)).toBe(true);
    });
  });

  describe("#wrap", () => {
    it("returns boolean type for boolean type", () => {
      expect(subject.wrap(new Flipper.Types.Boolean(true))).toBeInstanceOf(Flipper.Types.Boolean);
    });

    it("returns boolean type for true", () => {
      expect(subject.wrap(true)).toBeInstanceOf(Flipper.Types.Boolean);
      expect(subject.wrap(true).value).toBe(true);
    });

    it("returns boolean type for true", () => {
      expect(subject.wrap(false)).toBeInstanceOf(Flipper.Types.Boolean);
      expect(subject.wrap(false).value).toBe(false);
    });
  });
});
