import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";

describe("StateContextWithMatchingTransitionTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let stateContext: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    state = machine.state("parked");
    stateContext = new StateContext(state);
    stateContext.transition({ to: "idling" }, { on: "ignite" });
    event = machine.event("ignite");
    object = new klass();
  });

  it("should be able to fire", async () => {
    expect(await event.canFire(object)).toBeTruthy();
  });

  it("should have a transition", async () => {
    const transition: any = await event.transitionFor(object);
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("parked");
    expect(transition.to).toEqual("idling");
    expect(transition.event).toEqual("ignite");
  });
});
