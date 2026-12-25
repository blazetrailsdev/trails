import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithSkippedActionsAndBlockTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let result: any;
  let ranBlock: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked", action: "saveState" });
    machine.state("idling");
    machine.event("ignite");
    object = new klass();
    transitions = new TransitionCollection(
      [(stateTransition = new Transition(object, machine, "ignite", "parked", "idling"))],
      { actions: false },
    );
    result = await transitions.perform(() => {
      ranBlock = true;
      return 1;
    });
  });

  it("should succeed", () => {
    expect(result).toEqual(1);
  });

  it("should persist states", () => {
    expect(object.state).toEqual("idling");
  });

  it("should run block", () => {
    expect(ranBlock).toBeTruthy();
  });

  it("should store results in transitions", () => {
    expect(stateTransition.result).toEqual(1);
  });
});
