import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import { itShouldBehaveLikeAPercentage } from "../../spec-helper.js";

const describedClass = Flipper.Types.Percentage;

describe("Flipper::Types::Percentage", () => {
  let subject: InstanceType<typeof describedClass>;

  beforeEach(() => {
    subject = new describedClass(5);
  });

  itShouldBehaveLikeAPercentage(describedClass);

  describe(".wrap", () => {
    describe("with percentage instance", () => {
      it("returns percentage instance", () => {
        expect(describedClass.wrap(subject)).toEqualRuby(subject);
      });
    });

    describe("with Integer", () => {
      it("returns percentage instance", () => {
        expect(describedClass.wrap(subject.value)).toEqualRuby(subject);
      });
    });

    describe("with String", () => {
      it("returns percentage instance", () => {
        expect(describedClass.wrap(rbObjAsString(subject.value))).toEqualRuby(subject);
      });
    });
  });

  describe("#eql?", () => {
    it("returns true for same class and value", () => {
      expect(subject.eql(new describedClass(subject.value))).toEqual(true);
    });

    it("returns false for different value", () => {
      expect(subject.eql(new describedClass((subject.value as number) + 1))).toEqual(false);
    });

    it("returns false for different class", () => {
      expect(subject.eql(new Object())).toEqual(false);
    });

    it("is aliased to ==", () => {
      expect(rbEqual(subject, new describedClass(subject.value))).toEqual(true);
    });
  });
});
