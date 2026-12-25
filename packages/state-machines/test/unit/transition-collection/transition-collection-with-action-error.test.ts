import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithActionErrorTest", () => {
  let klass: any;
  let beforeCount: any;
  let aroundBeforeCount: any;
  let afterCount: any;
  let aroundAfterCount: any;
  let failureCount: any;
  let machine: any;
  let object: any;
  let transitions: any;
  let raised: any;

  beforeEach(async () => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        return raise(new ArgumentError());
      }
    };
    beforeCount = 0;
    aroundBeforeCount = 0;
    afterCount = 0;
    aroundAfterCount = 0;
    failureCount = 0;
    machine = new Machine(klass, { initial: "parked", action: "save" });
    machine.state("idling");
    machine.event("ignite");
    machine.beforeTransition(() => (beforeCount += 1));
    machine.afterTransition(() => (afterCount += 1));
    machine.aroundTransition(async (block: any) => {
      aroundBeforeCount += 1;
      await block();
      return (aroundAfterCount += 1);
    });
    machine.afterFailure(() => (failureCount += 1));
    object = new klass();
    transitions = new TransitionCollection([
      new Transition(object, machine, "ignite", "parked", "idling"),
    ]);
    raised = true;
    try {
      await transitions.perform();
      raised = false;
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
    }
  });

  it("should not catch exception", () => {
    expect(raised).toBeTruthy();
  });

  it("should not persist state", () => {
    expect(object.state).toEqual("parked");
  });

  it("should run before callbacks", () => {
    expect(beforeCount).toEqual(1);
  });

  it("should run around callbacks before yield", () => {
    expect(aroundBeforeCount).toEqual(1);
  });

  it("should not run after callbacks", () => {
    expect(afterCount).toEqual(0);
  });

  it("should not run around callbacks after yield", () => {
    expect(aroundAfterCount).toEqual(0);
  });

  it("should not run failure callbacks", () => {
    expect(failureCount).toEqual(0);
  });
});
