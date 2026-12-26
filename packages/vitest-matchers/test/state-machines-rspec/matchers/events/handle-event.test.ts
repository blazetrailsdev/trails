import { beforeEach, describe, expect, it } from "vitest";
import { HandleEventMatcher } from "../../../../lib/state-machines-rspec/matchers/events/handle-event.js";
import { StateMachinesIntrospectorError } from "../../../../lib/state-machines-rspec/state-machines-introspector.js";
import { newClass } from "../../support/new-class.js";

describe("HandleEventMatcher", () => {
  let klass: any;
  let matcher: any;
  let matcherSubject: any;
  describe("#matches?", () => {
    describe("when :when state is specified", () => {
      describe("but the state doesn't exist", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("state", { initial: "mathy" });

          matcherSubject = new klass();
          matcher = new HandleEventMatcher([{ when: "artsy" }]);
        });

        it("raises", async () => {
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            StateMachinesIntrospectorError,
          );
        });
      });

      describe("and that state exists", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
            machine.state("artsy");
          });

          matcherSubject = new klass();
          matcher = new HandleEventMatcher([{ when: "artsy" }]);
        });

        it("sets the state", async () => {
          await matcher.matches(matcherSubject);
          expect(matcherSubject.state).toEqual("artsy");
        });
      });
    });

    describe("when subject can perform events", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("mathiness", { initial: "mathy" }, (machine: any) => {
          machine.event("mathematize", (event: any) =>
            event.transition({ from: machine.any, to: machine.same }),
          );
        });

        matcherSubject = new klass();
        matcher = new HandleEventMatcher(["mathematize", { on: "mathiness" }]);
      });

      it("does not set a failure message", async () => {
        await matcher.matches(matcherSubject);
        expect(matcher.failureMessage).toBeNull();
      });
      it("returns true", async () => {
        expect(await matcher.matches(matcherSubject)).toBeTruthy();
      });
    });

    describe("when subject cannot perform events", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
          machine.state("polynomial");

          machine.event("mathematize", (event: any) =>
            event.transition({ from: machine.any, to: machine.same }),
          );
          machine.event("algebraify", (event: any) =>
            event.transition({ from: "polynomial", to: machine.same }),
          );
          machine.event("trigonomalize", (event: any) =>
            event.transition({ from: "trigonomalize", to: machine.same }),
          );
        });

        matcherSubject = new klass();
      });

      describe("because it cannot perform the transition", () => {
        beforeEach(() => {
          matcher = new HandleEventMatcher(["mathematize", "algebraify", "trigonomalize"]);
        });

        it("sets a failure message", async () => {
          await matcher.matches(matcherSubject);
          expect(matcher.failureMessage).toEqual(
            "Expected to be able to handle events: algebraify, trigonomalize in state: mathy",
          );
        });
        it("returns false", async () => {
          expect(await matcher.matches(matcherSubject)).toBeFalsy();
        });
      });

      describe("because no such events exist", () => {
        beforeEach(() => {
          matcher = new HandleEventMatcher(["polynomialize", "eulerasterize"]);
        });

        it("does not raise", async () => {
          await expect(matcher.matches(matcherSubject)).resolves.not.toThrow();
        });
        it("sets a failure message", async () => {
          await matcher.matches(matcherSubject);
          expect(matcher.failureMessage).toEqual(
            "state_machine: state does not define events: polynomialize, eulerasterize",
          );
        });
        it("returns false", async () => {
          expect(await matcher.matches(matcherSubject)).toBeFalsy();
        });
      });
    });
  });

  describe("#description", () => {
    describe("with no options", () => {
      beforeEach(() => {
        matcher = new HandleEventMatcher(["placate", "mollify"]);
      });

      it("returns a string description", async () => {
        expect(matcher.description()).toEqual("handle :placate, :mollify");
      });
    });

    describe("when :when state is specified", () => {
      beforeEach(() => {
        matcher = new HandleEventMatcher(["destroy_food", { when: "hangry" }]);
      });

      it("mentions the requisite state", async () => {
        expect(matcher.description()).toEqual("handle :destroy_food when :hangry");
      });
    });

    describe("when :on is specified", () => {
      beforeEach(() => {
        matcher = new HandleEventMatcher(["ensmarmify", { on: "tired_investors" }]);
      });

      it("mentions the state machines variable", async () => {
        expect(matcher.description()).toEqual("handle :ensmarmify on :tired_investors");
      });
    });
  });
});
