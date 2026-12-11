/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
/* eslint-disable @typescript-eslint/no-empty-object-type */
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { ConditionVariable } from "@blazetrails/ruby-compat/mutex";
import { describe, expect, it, vi } from "vitest";

import { type ClassMethods, FSM } from "../../lib/fsm.js";

describe("Listen::FSM", () => {
  describe("simple FSM", () => {
    interface SpecSimpleFsm extends Included<typeof FSM> {
      readonly state: string;
    }
    class SpecSimpleFsm {
      declare static startState: typeof ClassMethods.startState;
      declare static states: typeof ClassMethods.states;
      declare static state: typeof ClassMethods.state;

      enteredStarted?: boolean;

      start() {
        return this._transition(":started");
      }

      stop() {
        return this._transition(":stopped");
      }

      fail() {
        return this._transition(":failed");
      }

      constructor() {
        this.initializeFsm();
      }
    }
    include(SpecSimpleFsm, FSM);
    SpecSimpleFsm.startState(":initial");
    SpecSimpleFsm.state(":started", { to: ":stopped" }, function (this: SpecSimpleFsm) {
      this.enteredStarted = true;
    });
    SpecSimpleFsm.state(":failed", { to: ":stopped" });
    SpecSimpleFsm.state(":stopped");

    const subject = () => new SpecSimpleFsm();
    const ivars = (fsm: SpecSimpleFsm) =>
      fsm as unknown as { _state: string; _stateChanged: ConditionVariable };

    it("starts in start_state", () => {
      expect(subject().state).toBe(":initial");
    });

    it("allows transitions", async () => {
      const fsm = subject();
      await fsm.start();
      expect(fsm.state).toBe(":started");
      expect(fsm.enteredStarted).toBe(true);
    });

    it("raises on disallowed transitions", async () => {
      const fsm = subject();
      await fsm.fail();
      await expect(fsm.start()).rejects.toThrow(
        new ArgumentError(
          "SpecSimpleFsm can't change state from 'failed' to 'started', only to: stopped",
        ),
      );
      expect(fsm.state).toBe(":failed");
      expect(fsm.enteredStarted).toEqual(undefined);
    });

    // PERMANENT-SKIP: CLAUDE.md, "Method visibility is compile-time only".
    it.skip("declares transition and transition! private", () => {});

    describe("#wait_for_state", () => {
      it("returns truthy immediately if already in the desired state", async () => {
        const fsm = subject();
        const wait = vi.spyOn(ivars(fsm)._stateChanged, "wait");
        const result = await fsm.waitForState(":initial");
        expect(wait).not.toHaveBeenCalled();
        expect(result).toBeTruthy();
      });

      it("waits for the next state change and returns truthy if then in the desired state", async () => {
        const fsm = subject();
        const wait = vi.spyOn(ivars(fsm)._stateChanged, "wait").mockImplementation(async () => {
          ivars(fsm)._state = ":started";
          return null;
        });
        const result = await fsm.waitForState(":started");
        expect(wait).toHaveBeenCalled();
        expect(result).toBeTruthy();
      });

      it("waits for the next state change and returns falsey if then not the desired state", async () => {
        const fsm = subject();
        const wait = vi.spyOn(ivars(fsm)._stateChanged, "wait").mockResolvedValue(null);
        const result = await fsm.waitForState(":started");
        expect(wait).toHaveBeenCalled();
        expect(result).toBeFalsy();
      });

      it("passes the timeout: down to wait, if given", async () => {
        const fsm = subject();
        const wait = vi.spyOn(ivars(fsm)._stateChanged, "wait").mockResolvedValue(null);
        await fsm.waitForState(":started", { timeout: 5.0 });
        expect(wait).toHaveBeenCalledWith(expect.anything(), 5.0);
      });

      it("passes nil (infinite) timeout: down to wait, if none given", async () => {
        const fsm = subject();
        const wait = vi.spyOn(ivars(fsm)._stateChanged, "wait").mockResolvedValue(null);
        await fsm.waitForState(":started");
        expect(wait).toHaveBeenCalledWith(expect.anything(), null);
      });

      it("enforces precondition that states must be symbols", async () => {
        await expect(subject().waitForState(":started", "stopped")).rejects.toThrow(
          /states must be symbols .*got "stopped"/,
        );
      });
    });
  });

  describe("FSM with no start state", () => {
    interface SpecFsmWithNoStartState extends Included<typeof FSM> {}
    class SpecFsmWithNoStartState {
      declare static startState: typeof ClassMethods.startState;
      declare static states: typeof ClassMethods.states;
      declare static state: typeof ClassMethods.state;

      constructor() {
        this.initializeFsm();
      }
    }
    include(SpecFsmWithNoStartState, FSM);
    SpecFsmWithNoStartState.state(":started", { to: ":stopped" });
    SpecFsmWithNoStartState.state(":failed", { to: ":stopped" });
    SpecFsmWithNoStartState.state(":stopped");

    it("raises ArgumentError on new", () => {
      expect(() => new SpecFsmWithNoStartState()).toThrow(
        /`start_state :<state>` must be declared before `new`/,
      );
    });
  });

  describe("FSM with string state name", () => {
    const subject = () => {
      interface SpecFsmWithStringState extends Included<typeof FSM> {}
      class SpecFsmWithStringState {
        declare static startState: typeof ClassMethods.startState;
        declare static states: typeof ClassMethods.states;
        declare static state: typeof ClassMethods.state;

        constructor() {
          this.initializeFsm();
        }
      }
      include(SpecFsmWithStringState, FSM);
      SpecFsmWithStringState.state("started", { to: "stopped" });
      SpecFsmWithStringState.state("stopped");
      return SpecFsmWithStringState;
    };

    it("raises ArgumentError on new", () => {
      expect(subject).toThrow(/state name must be a Symbol/);
    });
  });
});
