import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithBeforeCallbacksSkippedTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let run: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should not run before callbacks", async () => {
    run = false;
    machine.beforeTransition(() => (run = true));
    expect(await transition.runCallbacks({ before: false })).toBeFalsy();
    expect(run).toBeFalsy();
  });

  it("should run failure callbacks", async () => {
    machine.afterFailure(() => (run = true));
    expect(await transition.runCallbacks({ before: false })).toBeFalsy();
    expect(run).toBeTruthy();
  });
});
