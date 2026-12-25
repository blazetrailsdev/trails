import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";

describe("AttributeTransitionCollectionWithNestedTransitionsTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let afterTransitions: any;
  let object: any;
  let stateTransition: any;
  let statusTransition: any;
  let result: any;

  beforeEach(async () => {
    klass = newClass();
    state = new Machine(klass, { initial: "parked", action: "save" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    status.state("second_gear");
    status.event("shift_up");
    afterTransitions = [];
    state.afterTransition((_object: any, transition: any) => afterTransitions.push(transition));
    status.afterTransition((_object: any, transition: any) => afterTransitions.push(transition));
    object = new klass();
    stateTransition = new Transition(object, state, "ignite", "parked", "idling");
    statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear");
    result = await new AttributeTransitionCollection([stateTransition]).perform(async () => {
      await new AttributeTransitionCollection([statusTransition], { after: false }).perform(
        () => true,
      );
      return true;
    });
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should run after callbacks for outer transition", () => {
    expect(afterTransitions).toContain(stateTransition);
  });

  it("should run after callbacks for nested transition in same cycle", () => {
    expect(afterTransitions).toContain(statusTransition);
  });

  it("should run outer after callbacks before nested ones", () => {
    expect(afterTransitions).toEqualRuby([stateTransition, statusTransition]);
  });

  it("should clear stored event transition", () => {
    expect(object.statusEventTransition).toBeNull();
  });

  it("should clear stored transitions hash", () => {
    expect(rbObjIvarGet(object, "@_state_machine_event_transitions")).toBeNull();
  });
});
