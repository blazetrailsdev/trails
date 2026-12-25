import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionValidTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let result: any;
  let stateTransition: any;
  let statusTransition: any;

  beforeEach(async () => {
    klass = class {
      [key: string]: any;
      declare persisted: any;
      constructor() {
        this.persisted = null;
        this.initializeStateMachines?.();
        this.persisted = [];
      }
      set state(value: any) {
        if (this.persisted) {
          this.persisted.push("state");
        }
        this._state = value;
      }
      set status(value: any) {
        if (this.persisted) {
          this.persisted.push("status");
        }
        this._status = value;
      }
    };
    state = new Machine(klass, { initial: "parked" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    result = await new TransitionCollection([
      (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
      (statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear")),
    ]).perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should persist each state", () => {
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should persist in order", () => {
    expect(object.persisted).toEqual(["state", "status"]);
  });

  it("should store results in transitions", () => {
    expect(stateTransition.result).toBeNull();
    expect(statusTransition.result).toBeNull();
  });
});
