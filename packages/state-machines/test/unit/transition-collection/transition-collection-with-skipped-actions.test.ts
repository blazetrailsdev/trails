import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithSkippedActionsTest", () => {
  let klass: any;
  let callbacks: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let statusTransition: any;
  let result: any;

  beforeEach(async () => {
    klass = class {
      [key: string]: any;
      actions: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      saveState() {
        (this.actions ??= []).push("save_state");
        return "save_state";
      }
      saveStatus() {
        (this.actions ??= []).push("save_status");
        return "save_status";
      }
    };
    callbacks = [];
    state = new Machine(klass, { initial: "parked", action: "saveState" });
    state.state("idling");
    state.event("ignite");
    state.beforeTransition(() => callbacks.push("state_before"));
    state.afterTransition(() => callbacks.push("state_after"));
    state.aroundTransition(async (block: any) => {
      callbacks.push("state_around_before");
      await block();
      return callbacks.push("state_around_after");
    });
    status = new Machine(klass, "status", { initial: "first_gear", action: "saveStatus" });
    status.state("second_gear");
    status.event("shift_up");
    status.beforeTransition(() => callbacks.push("status_before"));
    status.afterTransition(() => callbacks.push("status_after"));
    status.aroundTransition(async (block: any) => {
      callbacks.push("status_around_before");
      await block();
      return callbacks.push("status_around_after");
    });
    object = new klass();
    transitions = new TransitionCollection(
      [
        (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
        (statusTransition = new Transition(
          object,
          status,
          "shift_up",
          "first_gear",
          "second_gear",
        )),
      ],
      { actions: false },
    );
    result = await transitions.perform();
  });

  it("should skip actions", () => {
    expect(transitions.skipActions).toBeTruthy();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should persist states", () => {
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should not run actions", () => {
    expect(object.actions).toBeNull();
  });

  it("should store results in transitions", () => {
    expect(stateTransition.result).toBeNull();
    expect(statusTransition.result).toBeNull();
  });

  it("should run all callbacks", () => {
    expect(callbacks).toEqual([
      "state_before",
      "state_around_before",
      "status_before",
      "status_around_before",
      "status_around_after",
      "status_after",
      "state_around_after",
      "state_after",
    ]);
  });
});
