import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithDuplicateActionsTest", () => {
  let klass: any;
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
      save() {
        (this.actions ??= []).push("save");
        return "save";
      }
    };
    state = new Machine(klass, { initial: "parked", action: "save" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    transitions = new TransitionCollection([
      (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
      (statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear")),
    ]);
    result = await transitions.perform();
  });

  it("should succeed", () => {
    expect(result).toEqual("save");
  });

  it("should persist states", () => {
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should run action once", () => {
    expect(object.actions).toEqual(["save"]);
  });

  it("should store results in transitions", () => {
    expect(stateTransition.result).toEqual("save");
    expect(statusTransition.result).toEqual("save");
  });
});
