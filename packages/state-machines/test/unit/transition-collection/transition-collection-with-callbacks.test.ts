import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";

describe("TransitionCollectionWithCallbacksTest", () => {
  let klass: any;
  let beforeCallbacks: any;
  let afterCallbacks: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let beforeState: any;
  let aroundState: any;
  let afterSaved: any;
  let aroundSaved: any;
  let savedOnPersist: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      saved: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        return (this.saved = true);
      }
    };
    beforeCallbacks = [];
    afterCallbacks = [];
    state = new Machine(klass, { initial: "parked", action: "save" });
    state.state("idling");
    state.event("ignite");
    state.beforeTransition(() => beforeCallbacks.push("state_before"));
    state.afterTransition(() => afterCallbacks.push("state_after"));
    state.aroundTransition(async (block: any) => {
      beforeCallbacks.push("state_around");
      await block();
      return afterCallbacks.push("state_around");
    });
    status = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    status.state("second_gear");
    status.event("shift_up");
    status.beforeTransition(() => beforeCallbacks.push("status_before"));
    status.afterTransition(() => afterCallbacks.push("status_after"));
    status.aroundTransition(async (block: any) => {
      beforeCallbacks.push("status_around");
      await block();
      return afterCallbacks.push("status_around");
    });
    object = new klass();
    transitions = new TransitionCollection([
      new Transition(object, state, "ignite", "parked", "idling"),
      new Transition(object, status, "shift_up", "first_gear", "second_gear"),
    ]);
  });

  it("should run before callbacks in order", async () => {
    await transitions.perform();
    expect(beforeCallbacks).toEqual([
      "state_before",
      "state_around",
      "status_before",
      "status_around",
    ]);
  });

  it("should halt if before callback halted for first transition", async () => {
    state.beforeTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transitions.perform()).toBeFalsy();
    expect(beforeCallbacks).toEqual(["state_before", "state_around"]);
  });

  it("should halt if before callback halted for second transition", async () => {
    status.beforeTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transitions.perform()).toBeFalsy();
    expect(beforeCallbacks).toEqual([
      "state_before",
      "state_around",
      "status_before",
      "status_around",
    ]);
  });

  it("should halt if around callback halted before yield for first transition", async () => {
    state.aroundTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transitions.perform()).toBeFalsy();
    expect(beforeCallbacks).toEqual(["state_before", "state_around"]);
  });

  it("should halt if around callback halted before yield for second transition", async () => {
    status.aroundTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transitions.perform()).toBeFalsy();
    expect(beforeCallbacks).toEqual([
      "state_before",
      "state_around",
      "status_before",
      "status_around",
    ]);
  });

  it("should run after callbacks in reverse order", async () => {
    await transitions.perform();
    expect(afterCallbacks).toEqual([
      "status_around",
      "status_after",
      "state_around",
      "state_after",
    ]);
  });

  it("should not halt if after callback halted for first transition", async () => {
    state.afterTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transitions.perform()).toBeTruthy();
    expect(afterCallbacks).toEqual([
      "status_around",
      "status_after",
      "state_around",
      "state_after",
    ]);
  });

  it("should not halt if around callback halted for second transition", async () => {
    status.aroundTransition(async (block: any) => {
      await block();
      kernelThrow(":halt");
    });
    expect(await transitions.perform()).toBeTruthy();
    expect(afterCallbacks).toEqual(["state_around", "state_after"]);
  });

  it("should run before callbacks before persisting the state", async () => {
    state.beforeTransition((object: any) => (beforeState = object.state));
    state.aroundTransition(async (object: any, _transition: any, block: any) => {
      aroundState = object.state;
      return await block();
    });
    await transitions.perform();
    expect(beforeState).toEqual("parked");
    expect(aroundState).toEqual("parked");
  });

  it("should persist state before running action", async () => {
    rbModDefineMethod(klass, "state", {
      set: function (this: any, value: any) {
        this._state = value;
        savedOnPersist = this.saved;
      },
    });
    await transitions.perform();
    expect(savedOnPersist).toBeFalsy();
  });

  it("should persist state before running action block", async () => {
    rbModDefineMethod(klass, "state", {
      set: function (this: any, value: any) {
        this._state = value;
        savedOnPersist = this.saved;
      },
    });
    await transitions.perform(() => (object.saved = true));
    expect(savedOnPersist).toBeFalsy();
  });

  it("should run after callbacks after running the action", async () => {
    state.afterTransition((object: any) => (afterSaved = object.saved));
    state.aroundTransition(async (object: any, _transition: any, block: any) => {
      await block();
      return (aroundSaved = object.saved);
    });
    await transitions.perform();
    expect(afterSaved).toBeTruthy();
    expect(aroundSaved).toBeTruthy();
  });
});
