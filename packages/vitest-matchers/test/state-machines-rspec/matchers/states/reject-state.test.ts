import { beforeEach, describe, expect, it } from "vitest";
import { RejectStateMatcher } from "../../../../lib/state-machines-rspec/matchers/states/reject-state.js";
import { newClass } from "../../support/new-class.js";

describe("RejectStateMatcher", () => {
  let klass: any;
  let matcher: any;
  describe("#matches?", () => {
    describe("when :on state machines attribute is specified", () => {
      beforeEach(() => {
        matcher = new RejectStateMatcher(["supportive", { on: "environment" }]);
      });
      describe("but that state machines doesn't exist", () => {
        beforeEach(() => {
          klass = newClass();
        });
        it("raises", async () => {
          expect(() => matcher.matches(new klass())).toThrow();
        });
      });

      describe("and that state machines exists", () => {
        describe("but it defines states which match one of the specified states", () => {
          beforeEach(() => {
            klass = newClass();
            klass.stateMachine("environment", { initial: "supportive" });
          });

          it("sets a failure message", async () => {
            matcher.matches(new klass());
            expect(matcher.failureMessage).toEqual(
              "Did not expect environment to allow states: supportive",
            );
          });
          it("returns false", async () => {
            expect(matcher.matches(new klass())).toBeFalsy();
          });
        });

        describe("and it does not define any of the states specified", () => {
          beforeEach(() => {
            klass = newClass();
            klass.stateMachine("environment", { initial: "conducive" });
          });

          it("does not set a failure message", async () => {
            matcher.matches(new klass());
            expect(matcher.failureMessage).toBeNull();
          });
          it("returns true", async () => {
            expect(matcher.matches(new klass())).toBeTruthy();
          });
        });
      });
    });

    describe("when :on state machines is not specified", () => {
      beforeEach(() => {
        matcher = new RejectStateMatcher(["ever_changing"]);
      });
      describe("but the default state machines defines states which match one of the specified states", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine({ initial: "ever_changing" });
        });

        it("sets a failure message", async () => {
          matcher.matches(new klass());
          expect(matcher.failureMessage).toEqual(
            "Did not expect state to allow states: ever_changing",
          );
        });
        it("returns false", async () => {
          expect(matcher.matches(new klass())).toBeFalsy();
        });
      });

      describe("and the default state machines does not define any of the states specified", () => {
        beforeEach(() => {
          klass = newClass();
        });
        it("does not set a failure message", async () => {
          matcher.matches(new klass());
          expect(matcher.failureMessage).toBeNull();
        });
        it("returns true", async () => {
          expect(matcher.matches(new klass())).toBeTruthy();
        });
      });
    });
  });

  describe("#description", () => {
    describe("with no options", () => {
      beforeEach(() => {
        matcher = new RejectStateMatcher(["mustard", "tomatoes"]);
      });

      it("returns a string description", async () => {
        expect(matcher.description()).toEqual("not have :mustard, :tomatoes");
      });
    });

    describe("when :on state machines is specified", () => {
      beforeEach(() => {
        matcher = new RejectStateMatcher(["peanut_butter", { on: "toast" }]);
      });

      it("mentions the state machines variable", async () => {
        expect(matcher.description()).toEqual("not have :peanut_butter on :toast");
      });
    });
  });
});
