import { beforeEach, describe, expect, it } from "vitest";
import { RejectEventMatcher } from "../../../../lib/state-machines-rspec/matchers/events/reject-event.js";
import { StateMachinesIntrospectorError } from "../../../../lib/state-machines-rspec/state-machines-introspector.js";
import { newClass } from "../../support/new-class.js";

describe("RejectEventMatcher", () => {
  let klass: any;
  let matcher: any;
  let matcherSubject: any;
  describe("#matches?", () => {
    describe("when :when state is specified", () => {
      describe("but that state doesn't exist", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("state", { initial: "sleazy" });

          matcherSubject = new klass();
          matcher = new RejectEventMatcher([{ when: "sneezy" }]);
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
          klass.stateMachine("state", { initial: "sleazy" }, (machine: any) => {
            machine.state("sneezy");
          });

          matcherSubject = new klass();
          matcher = new RejectEventMatcher([{ when: "sneezy" }]);
        });

        it("sets the state", async () => {
          await matcher.matches(matcherSubject);
          expect(matcherSubject.state).toEqual("sneezy");
        });
      });
    });

    describe("when an expectation is made on an event that is undefined", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("state", { initial: "snarky" }, (machine: any) => {
          machine.event("primmadonnalize", (event: any) =>
            event.transition({ from: machine.any, to: machine.same }),
          );
        });

        matcherSubject = new klass();
        matcher = new RejectEventMatcher(["primmadonnalize", "martinilunchitize"]);
      });

      it("does not raise", async () => {
        await expect(matcher.matches(matcherSubject)).resolves.not.toThrow();
      });
      it("sets a failure message", async () => {
        await matcher.matches(matcherSubject);
        expect(matcher.failureMessage).toEqual(
          "state_machine: state does not define events: martinilunchitize",
        );
      });
      it("returns false", async () => {
        expect(await matcher.matches(matcherSubject)).toBeFalsy();
      });
    });

    describe("when subject cannot perform any of the specified events", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("state", { initial: "snarky" }, (machine: any) => {
          machine.state("haughty");
          machine.event("primmadonnalize", (event: any) =>
            event.transition({ from: "haughty", to: machine.same }),
          );
        });

        matcherSubject = new klass();
        matcher = new RejectEventMatcher(["primmadonnalize"]);
      });

      it("does not set a failure message", async () => {
        await matcher.matches(matcherSubject);
        expect(matcher.failureMessage).toBeNull();
      });
      it("returns true", async () => {
        expect(await matcher.matches(matcherSubject)).toBeTruthy();
      });
    });

    describe("when subject can perform any one of the specified events", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("state", { initial: "snarky" }, (machine: any) => {
          machine.state("haughty");
          machine.event("primmadonnalize", (event: any) =>
            event.transition({ from: "haughty", to: machine.same }),
          );
          machine.event("defer_to_management", (event: any) =>
            event.transition({ from: machine.any, to: machine.same }),
          );
        });

        matcherSubject = new klass();
        matcher = new RejectEventMatcher(["primmadonnalize", "defer_to_management"]);
      });

      it("sets a failure message", async () => {
        await matcher.matches(matcherSubject);
        expect(matcher.failureMessage).toEqual(
          "Did not expect to be able to handle events: defer_to_management in state: snarky",
        );
      });
      it("returns false", async () => {
        expect(await matcher.matches(matcherSubject)).toBeFalsy();
      });
    });
  });

  describe("#description", () => {
    describe("with no options", () => {
      beforeEach(() => {
        matcher = new RejectEventMatcher(["makeadealify", "hustlinate"]);
      });

      it("returns a string description", async () => {
        expect(matcher.description()).toEqual("reject :makeadealify, :hustlinate");
      });
    });

    describe("when :when state is specified", () => {
      beforeEach(() => {
        matcher = new RejectEventMatcher(["begargle", { when: "sleep_encrusted" }]);
      });

      it("mentions the requisite state", async () => {
        expect(matcher.description()).toEqual("reject :begargle when :sleep_encrusted");
      });
    });

    describe("when :on is specified", () => {
      beforeEach(() => {
        matcher = new RejectEventMatcher(["harrangue", { on: "suspicious_crowd" }]);
      });

      it("mentions the state machines variable", async () => {
        expect(matcher.description()).toEqual("reject :harrangue on :suspicious_crowd");
      });
    });
  });
});
