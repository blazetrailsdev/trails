import { beforeEach, describe, expect, it } from "vitest";
import { rbModToS } from "@blazetrails/ruby-compat/object";
import { HandleTransitionFromMatcher } from "../../../../lib/state-machines-rspec/matchers/transitions/transition-from.js";
import { StateMachinesIntrospectorError } from "../../../../lib/state-machines-rspec/state-machines-introspector.js";
import { newClass } from "../../support/new-class.js";

describe("HandleTransitionFromMatcher", () => {
  let klass: any;
  let matcher: any;
  let matcherSubject: any;
  describe("#matches?", () => {
    describe("when :from states and :on_event is specified but the :to_state doesn't exist", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
          machine.event("mathematize", (event: any) =>
            event.transition({ from: machine.any, to: machine.same }),
          );
        });

        matcherSubject = new klass();
        matcher = new HandleTransitionFromMatcher("mathy", { onEvent: "mathematize" });
      });

      it("raises", async () => {
        await expect(matcher.matches(matcherSubject)).rejects.toThrow(
          StateMachinesIntrospectorError,
        );
        await expect(matcher.matches(matcherSubject)).rejects.toThrow(
          "Option :to_state cannot be nil",
        );
      });
    });

    describe("when :from states and :to_state is specified but the :on_event doesn't exist", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
          machine.state("polynomial");

          machine.event("mathematize", (event: any) =>
            event.transition({ from: machine.any, to: machine.same }),
          );
        });

        matcherSubject = new klass();
        matcher = new HandleTransitionFromMatcher("mathy", { toState: "polynomial" });
      });

      it("raises", async () => {
        await expect(matcher.matches(matcherSubject)).rejects.toThrow(
          StateMachinesIntrospectorError,
        );
        await expect(matcher.matches(matcherSubject)).rejects.toThrow(
          "Option :on_event cannot be nil",
        );
      });
    });

    describe("when :from states, :to_state and :on_event is specified", () => {
      describe("and :to_state doesn't defined", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
            machine.state("artsy");

            machine.event("mathematize", (event: any) =>
              event.transition({ from: machine.any, to: machine.same }),
            );
          });

          matcherSubject = new klass();
          matcher = new HandleTransitionFromMatcher("mathy", {
            toState: "polynomial",
            onEvent: "mathematize",
          });
        });

        it("raise", async () => {
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            StateMachinesIntrospectorError,
          );
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            `${rbModToS(klass)} does not define state: polynomial`,
          );
        });
      });

      describe("and :on_event doesn't defined", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
            machine.state("artsy");

            machine.event("mathematize", (event: any) =>
              event.transition({ from: machine.any, to: machine.same }),
            );
          });

          matcherSubject = new klass();
          matcher = new HandleTransitionFromMatcher("mathy", {
            toState: "arsty",
            onEvent: "algebraify",
          });
        });

        it("raise", async () => {
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            StateMachinesIntrospectorError,
          );
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            `${rbModToS(klass)} does not define event :algebraify`,
          );
        });
      });

      describe("and from state doesn't defined", () => {
        beforeEach(() => {
          klass = newClass();
          klass.stateMachine("state", { initial: "mathy" }, (machine: any) => {
            machine.state("artsy");

            machine.event("mathematize", (event: any) =>
              event.transition({ from: machine.any, to: machine.same }),
            );
          });

          matcherSubject = new klass();
          matcher = new HandleTransitionFromMatcher("polynomial", {
            toState: "arsty",
            onEvent: "mathematize",
          });
        });

        it("raise", async () => {
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            StateMachinesIntrospectorError,
          );
          await expect(matcher.matches(matcherSubject)).rejects.toThrow(
            `${rbModToS(klass)} does not define state: polynomial`,
          );
        });
      });
    });

    describe("when subject can perform transition", () => {
      beforeEach(() => {
        klass = newClass();
        klass.stateMachine("mathiness", { initial: "mathy" }, (machine: any) => {
          machine.state("polynomial");

          machine.event("algebraify", (event: any) =>
            event.transition({ from: "polynomial", to: "mathy" }),
          );
        });

        matcherSubject = new klass();
        matcher = new HandleTransitionFromMatcher("polynomial", {
          toState: "mathy",
          onEvent: "algebraify",
          on: "mathiness",
        });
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

          machine.event("algebraify", (event: any) =>
            event.transition({ from: "polynomial", to: machine.same }),
          );
          machine.event("trigonomalize", (event: any) =>
            event.transition({ from: "trigonomalize", to: machine.same }),
          );
        });

        matcherSubject = new klass();
      });

      describe("because it cannot perform the event", () => {
        beforeEach(() => {
          matcher = new HandleTransitionFromMatcher("mathy", {
            toState: "polynomial",
            onEvent: "algebraify",
          });
        });

        it("sets a failure message", async () => {
          await matcher.matches(matcherSubject);
          expect(matcher.failureMessage).toEqual(
            "Expected to be able to transition state from: mathy to: polynomial, on_event: algebraify",
          );
        });
        it("returns false", async () => {
          expect(await matcher.matches(matcherSubject)).toBeFalsy();
        });
      });
    });

    describe("#description", () => {
      describe("with one from state", () => {
        beforeEach(() => {
          matcher = new HandleTransitionFromMatcher("mathy", {
            toState: "polynomial",
            onEvent: "trigonomalize",
          });
        });

        it("returns a string description", async () => {
          expect(matcher.description()).toEqual(
            "transition state to :polynomial from :mathy on event :trigonomalize",
          );
        });
      });

      describe("when multiple from states", () => {
        beforeEach(() => {
          matcher = new HandleTransitionFromMatcher("mathy", "arsty", {
            toState: "polynomial",
            onEvent: "trigonomalize",
          });
        });

        it("mentions the requisite state", async () => {
          expect(matcher.description()).toEqual(
            "transition state to :polynomial from :mathy, :arsty on event :trigonomalize",
          );
        });
      });

      describe("when :on is specified", () => {
        beforeEach(() => {
          matcher = new HandleTransitionFromMatcher("mathy", {
            toState: "polynomial",
            onEvent: "trigonomalize",
            on: "mathiness",
          });
        });

        it("mentions the state machines variable", async () => {
          expect(matcher.description()).toEqual(
            "transition state to :polynomial from :mathy on event :trigonomalize on :mathiness",
          );
        });
      });
    });
  });
});
