import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithoutCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let ranBlock: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should succeed", async () => {
    expect(await transition.runCallbacks()).toBeTruthy();
  });

  it("should succeed if after callbacks skipped", async () => {
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
  });

  it("should call block if provided", async () => {
    await transition.runCallbacks(() => {
      ranBlock = true;
      return {};
    });
    expect(ranBlock).toBeTruthy();
  });

  it("should track block result", async () => {
    await transition.runCallbacks(() => ({ result: 1 }));
    expect(transition.result).toEqual(1);
  });
});
