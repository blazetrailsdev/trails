/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { SubClass } from "../models/sub-class.js";
import { SubClassWithMoreStates } from "../models/sub-class-with-more-states.js";
import { SuperClass } from "../models/super-class.js";
import { names } from "../support/names.js";
import "../test-helper.js";

describe("subclassing", () => {
  it("should have the parent states", async () => {
    for (const state of SuperClass.aasm().states) {
      expect(names(SubClassWithMoreStates.aasm().states)).toContain(state.name);
    }
    expect(names(SubClass.aasm().states)).toEqual(names(SuperClass.aasm().states));
  });

  it("should not add the child states to the parent machine", async () => {
    expect(names(SuperClass.aasm().states)).not.toContain("foo");
  });

  it("should have the same events as its parent", async () => {
    expect(names(SubClass.aasm().events)).toEqual(names(SuperClass.aasm().events));
  });

  it("should know how to respond to question methods", async () => {
    expect(await new SubClass().mayFoo()).toBeTruthy();
  });

  it("should not break if I call methods from super class", async () => {
    const son: any = new SubClass();
    await son.updateState();
    expect(son.aasm().currentState).toBe("ended");
  });

  it("should allow the child to modify its state machine", async () => {
    const son: any = new SubClass();
    expect(son.calledAfter).toBe(null);
    await son.foo();
    expect(son.calledAfter).toBe(true);
    const globalCallbacks: any = SubClass.aasm().stateMachine.globalCallbacks;
    expect(Object.keys(globalCallbacks)).not.toHaveLength(0);
    expect(globalCallbacks.afterAllTransitions).toBe("afterAllEvent");
  });

  it("should not modify the parent state machine", async () => {
    const superClassEvent: any = SuperClass.aasm().events.filter(
      (event) => event.name === "foo",
    )[0];
    expect(Object.keys(superClassEvent.options)).toHaveLength(0);
    expect(Object.keys(SuperClass.aasm().stateMachine.globalCallbacks)).toHaveLength(0);
  });
});
