/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { SubClassMultiple } from "../models/sub-class.js";
import { SubClassWithMoreStatesMultiple } from "../models/sub-class-with-more-states.js";
import { SuperClassMultiple } from "../models/super-class.js";
import { names } from "../support/names.js";
import "../test-helper.js";

describe("subclassing with multiple state machines", () => {
  it("should have the parent states", async () => {
    for (const state of SuperClassMultiple.aasm("left").states) {
      expect(names(SubClassWithMoreStatesMultiple.aasm("left").states)).toContain(state.name);
    }
    expect(names(SubClassMultiple.aasm("left").states)).toEqual(
      names(SuperClassMultiple.aasm("left").states),
    );

    for (const state of SuperClassMultiple.aasm("right").states) {
      expect(names(SubClassWithMoreStatesMultiple.aasm("right").states)).toContain(state.name);
    }
    expect(names(SubClassMultiple.aasm("right").states)).toEqual(
      names(SuperClassMultiple.aasm("right").states),
    );
  });

  it("should not add the child states to the parent machine", async () => {
    expect(names(SuperClassMultiple.aasm("left").states)).not.toContain("foo");
    expect(names(SuperClassMultiple.aasm("right").states)).not.toContain("archived");
  });

  it("should have the same events as its parent", async () => {
    expect(names(SubClassMultiple.aasm("left").events)).toEqual(
      names(SuperClassMultiple.aasm("left").events),
    );
    expect(names(SubClassMultiple.aasm("right").events)).toEqual(
      names(SuperClassMultiple.aasm("right").events),
    );
  });

  it("should know how to respond to question methods", async () => {
    expect(await new SubClassMultiple().mayFoo()).toBeTruthy();
    expect(await new SubClassMultiple().mayClose()).toBeTruthy();
  });

  it("should not break if I call methods from super class", async () => {
    const son: any = new SubClassMultiple();
    await son.updateState();
    expect(son.aasm("left").currentState).toBe("ended");
  });

  it("should allow the child to modify its left state machine", async () => {
    const son: any = new SubClassMultiple();
    expect(son.leftCalledAfter).toBe(null);
    expect(son.rightCalledAfter).toBe(null);
    await son.foo();
    expect(son.leftCalledAfter).toBe(true);
    expect(son.rightCalledAfter).toBe(null);
    const globalCallbacks: any = SubClassMultiple.aasm("left").stateMachine.globalCallbacks;
    expect(Object.keys(globalCallbacks)).not.toHaveLength(0);
    expect(globalCallbacks.afterAllTransitions).toBe("leftAfterAllEvent");
  });

  it("should allow the child to modify its right state machine", async () => {
    const son: any = new SubClassMultiple();
    expect(son.rightCalledAfter).toBe(null);
    expect(son.leftCalledAfter).toBe(null);
    await son.close();
    expect(son.rightCalledAfter).toBe(true);
    expect(son.leftCalledAfter).toBe(null);
    const globalCallbacks: any = SubClassMultiple.aasm("right").stateMachine.globalCallbacks;
    expect(Object.keys(globalCallbacks)).not.toHaveLength(0);
    expect(globalCallbacks.afterAllTransitions).toBe("rightAfterAllEvent");
  });

  it("should not modify the parent left state machine", async () => {
    const superClassEvent: any = SuperClassMultiple.aasm("left").events.filter(
      (event) => event.name === "foo",
    )[0];
    expect(Object.keys(superClassEvent.options)).toHaveLength(0);
    expect(Object.keys(SuperClassMultiple.aasm("left").stateMachine.globalCallbacks)).toHaveLength(
      0,
    );
  });

  it("should not modify the parent right state machine", async () => {
    const superClassEvent: any = SuperClassMultiple.aasm("right").events.filter(
      (event) => event.name === "close",
    )[0];
    expect(Object.keys(superClassEvent.options)).toHaveLength(0);
    expect(Object.keys(SuperClassMultiple.aasm("right").stateMachine.globalCallbacks)).toHaveLength(
      0,
    );
  });
});
