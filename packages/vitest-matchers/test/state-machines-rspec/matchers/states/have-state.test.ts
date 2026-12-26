import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { HaveStateMatcher } from "../../../../lib/state-machines-rspec/matchers/states/have-state.js";
import { StateMachinesIntrospectorError } from "../../../../lib/state-machines-rspec/state-machines-introspector.js";
import { newClass } from "../../support/new-class.js";

describe("HaveStateMatcher", () => {
  let klass: any;
  let matcher: any;
  describe("#matches?", () => {
    beforeEach(() => {
      matcher = new HaveStateMatcher(["rad", "not_so_rad", { on: "radical_state" }]);
    });

    describe("when values are asserted on multiple states", () => {
      beforeEach(() => {
        matcher = new HaveStateMatcher(["rad", "not_so_rad", { value: "rad" }]);
      });
      it("raises an ArgumentError", async () => {
        expect(() => matcher.matches(null)).toThrow(ArgumentError);
        expect(() => matcher.matches(null)).toThrow(
          "cannot make value assertions on multiple states at once",
        );
      });
    });

    describe("when class does not have a matching state attribute", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("bodacious_state", { initial: "super_bodacious" });
      });

      it("raises", async () => {
        expect(() => matcher.matches(new klass())).toThrow(StateMachinesIntrospectorError);
        expect(() => matcher.matches(new klass())).toThrow(
          /.+? does not have a state machine defined on radical_state/,
        );
      });
    });

    describe("when class has a matching state attribute", () => {
      describe("but is missing some of the specified states", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("radical_state", (machine: any) => {
            machine.state("not_so_rad");
          });
        });

        it("sets a failure message indicating a state is missing", async () => {
          matcher.matches(new klass());
          expect(matcher.failureMessage).toEqual("Expected radical_state to allow states: rad");
        });
        it("returns false", async () => {
          expect(matcher.matches(new klass())).toBeFalsy();
        });
      });

      describe("and has all states specified", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("radical_state", (machine: any) => {
            machine.state("rad", { value: "totes rad" });
            machine.state("not_so_rad", { value: "meh" });
          });
        });

        describe("state values not specified", () => {
          it("does not set a failure message", async () => {
            matcher.matches(new klass());
            expect(matcher.failureMessage).toBeNull();
          });
          it("returns true", async () => {
            expect(matcher.matches(new klass())).toBeTruthy();
          });
        });

        describe("state value matches specified value", () => {
          beforeEach(() => {
            matcher = new HaveStateMatcher(["rad", { on: "radical_state", value: "uber-rad" }]);
            klass = newClass();
            klass.stateMachine("radical_state", (machine: any) => {
              machine.state("rad", { value: "uber-rad" });
            });
          });

          it("does not set a failure message", async () => {
            matcher.matches(new klass());
            expect(matcher.failureMessage).toBeNull();
          });
          it("returns true", async () => {
            expect(matcher.matches(new klass())).toBeTruthy();
          });
        });

        describe("state value does not match specified value", () => {
          beforeEach(() => {
            matcher = new HaveStateMatcher(["rad", { on: "radical_state", value: "uber-rad" }]);
            klass = newClass();
            klass.stateMachine("radical_state", (machine: any) => {
              machine.state("rad", { value: "kinda rad" });
            });
          });

          it("does not set a failure message", async () => {
            matcher.matches(new klass());
            expect(matcher.failureMessage).toEqual("Expected rad to have value uber-rad");
          });
          it("returns true", async () => {
            expect(matcher.matches(new klass())).toBeFalsy();
          });
        });
      });
    });
  });

  describe("#description", () => {
    describe("with no options", () => {
      beforeEach(() => {
        matcher = new HaveStateMatcher(["fancy_shirt", "cracked_toenail"]);
      });

      it("returns a string description", async () => {
        expect(matcher.description()).toEqual("have :fancy_shirt, :cracked_toenail");
      });
    });

    describe("when :value is specified", () => {
      beforeEach(() => {
        matcher = new HaveStateMatcher(["mustache", { value: stringToSym("really_shady") }]);
      });

      it("mentions the requisite state", async () => {
        expect(matcher.description()).toEqual("have :mustache == :really_shady");
      });
    });

    describe("when :on state machines is specified", () => {
      beforeEach(() => {
        matcher = new HaveStateMatcher(["lunch", { on: "tuesday" }]);
      });

      it("mentions the state machines variable", async () => {
        expect(matcher.description()).toEqual("have :lunch on :tuesday");
      });
    });
  });
});
