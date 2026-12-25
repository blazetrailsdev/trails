import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { rbModDefineMethod, rbModRemoveMethod } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

describe("TransitionCollectionWithDifferentActionsTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let statusTransition: any;
  let callbacks: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      actions: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      saveState() {
        (this.actions ??= []).push("save_state");
        return "save_state";
      }
      saveStatus() {
        (this.actions ??= []).push("save_status");
        return "save_status";
      }
    };
    state = new Machine(klass, { initial: "parked", action: "saveState" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear", action: "saveStatus" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    transitions = new TransitionCollection([
      (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
      (statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear")),
    ]);
  });

  it("should succeed", async () => {
    expect(await transitions.perform()).toBeTruthy();
  });

  it("should persist states", async () => {
    await transitions.perform();
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should run actions in order", async () => {
    await transitions.perform();
    expect(object.actions).toEqual(["save_state", "save_status"]);
  });

  it("should store results in transitions", async () => {
    await transitions.perform();
    expect(stateTransition.result).toEqual("save_state");
    expect(statusTransition.result).toEqual("save_status");
  });

  it("should not halt if action fails for first transition", async () => {
    rbModRemoveMethod(klass, "saveState");
    rbModDefineMethod(klass, "saveState", function (this: any) {
      (this.actions ??= []).push("save_state");
      return false;
    });
    expect(await transitions.perform()).toBeFalsy();
    expect(object.actions).toEqual(["save_state", "save_status"]);
  });

  it("should halt if action fails for second transition", async () => {
    rbModRemoveMethod(klass, "saveStatus");
    rbModDefineMethod(klass, "saveStatus", function (this: any) {
      (this.actions ??= []).push("save_status");
      return false;
    });
    expect(await transitions.perform()).toBeFalsy();
    expect(object.actions).toEqual(["save_state", "save_status"]);
  });

  it("should rollback if action errors for first transition", async () => {
    rbModRemoveMethod(klass, "saveState");
    rbModDefineMethod(klass, "saveState", function (this: any) {
      return raise(new ArgumentError());
    });
    try {
      await transitions.perform();
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
    }
    expect(object.state).toEqual("parked");
    expect(object.status).toEqual("first_gear");
  });

  it("should rollback if action errors for second transition", async () => {
    rbModRemoveMethod(klass, "saveStatus");
    rbModDefineMethod(klass, "saveStatus", function (this: any) {
      return raise(new ArgumentError());
    });
    try {
      await transitions.perform();
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
    }
    expect(object.state).toEqual("parked");
    expect(object.status).toEqual("first_gear");
  });

  it("should not run after callbacks if action fails for first transition", async () => {
    rbModRemoveMethod(klass, "saveState");
    rbModDefineMethod(klass, "saveState", function (this: any) {
      return false;
    });
    callbacks = [];
    state.afterTransition(() => callbacks.push("state_after"));
    state.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push("state_around");
    });
    status.afterTransition(() => callbacks.push("status_after"));
    status.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push("status_around");
    });
    await transitions.perform();
    expect(callbacks).toHaveLength(0);
  });

  it("should not run after callbacks if action fails for second transition", async () => {
    rbModRemoveMethod(klass, "saveStatus");
    rbModDefineMethod(klass, "saveStatus", function (this: any) {
      return false;
    });
    callbacks = [];
    state.afterTransition(() => callbacks.push("state_after"));
    state.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push("state_around");
    });
    status.afterTransition(() => callbacks.push("status_after"));
    status.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push("status_around");
    });
    await transitions.perform();
    expect(callbacks).toHaveLength(0);
  });

  it("should run after failure callbacks if action fails for first transition", async () => {
    rbModRemoveMethod(klass, "saveState");
    rbModDefineMethod(klass, "saveState", function (this: any) {
      return false;
    });
    callbacks = [];
    state.afterFailure(() => callbacks.push("state_after"));
    status.afterFailure(() => callbacks.push("status_after"));
    await transitions.perform();
    expect(callbacks).toEqual(["status_after", "state_after"]);
  });

  it("should run after failure callbacks if action fails for second transition", async () => {
    rbModRemoveMethod(klass, "saveStatus");
    rbModDefineMethod(klass, "saveStatus", function (this: any) {
      return false;
    });
    callbacks = [];
    state.afterFailure(() => callbacks.push("state_after"));
    status.afterFailure(() => callbacks.push("status_after"));
    await transitions.perform();
    expect(callbacks).toEqual(["status_after", "state_after"]);
  });
});
