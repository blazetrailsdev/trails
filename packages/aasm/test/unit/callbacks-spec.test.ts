/* eslint-disable @typescript-eslint/no-explicit-any */
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { Basic } from "../models/callbacks/basic.js";
import { GuardWithinBlock } from "../models/callbacks/guard-within-block.js";
import { MultipleTransitionsTransitionGuard } from "../models/callbacks/multiple-transitions-transition-guard.js";
import { PrivateMethod } from "../models/callbacks/private-method.js";
import { WithArgs } from "../models/callbacks/with-args.js";
import { WithStateArg } from "../models/callbacks/with-state-arg.js";
import { Foo, FooGlobal } from "../models/foo.js";
import "../support/receive.js";
import { double } from "../support/double.js";
import "../test-helper.js";

function anImplementedCallbackThatAcceptsError(aasmModel: () => any, callbackName: string): void {
  describe("with callback defined", () => {
    it("should run error_callback if an exception is raised and always return false", async () => {
      aasmModel()[callbackName] = function (this: any, e: any) {
        this._data = [e];
        return true;
      };
      const e = new StandardError();
      aasmModel().beforeEnter = () => {
        throw e;
      };

      expect(await aasmModel().safeCloseBang()).toBe(false);
      expect(aasmModel()._data).toEqual([e]);
    });

    it("should run error_callback without parameters if callback does not support any", async () => {
      aasmModel()[callbackName] = function (this: any, _e: any) {
        return (this._data = []);
      };
      aasmModel().beforeEnter = () => {
        throw new StandardError();
      };

      await aasmModel().safeCloseBang("arg1", "arg2");
      expect(aasmModel()._data).toEqual([]);
    });

    it("should run error_callback with parameters if callback supports them", async () => {
      aasmModel()[callbackName] = function (this: any, _e: any, arg1: any, arg2: any) {
        return (this._data = [arg1, arg2]);
      };
      aasmModel().beforeEnter = () => {
        throw new StandardError();
      };

      await aasmModel().safeCloseBang("arg1", "arg2");
      expect(aasmModel()._data).toEqual(["arg1", "arg2"]);
    });
  });
}

function anImplementedCallback(aasmModel: () => any, callbackName: string): void {
  describe("with callback defined", () => {
    it("should run callback without parameters if callback does not support any", async () => {
      aasmModel()[callbackName] = function (this: any) {
        this._data = ["callback-was-called"];
      };

      await aasmModel().safeCloseBang();
      expect(aasmModel()._data).toEqual(["callback-was-called"]);
    });

    it("should run callback with parameters if callback supports them", async () => {
      aasmModel()[callbackName] = function (this: any, arg1: any, arg2: any) {
        this._data = [arg1, arg2];
      };

      await aasmModel().safeCloseBang("arg1", "arg2");
      expect(aasmModel()._data).toEqual(["arg1", "arg2"]);
    });
  });
}

let foo: any;

describe("callbacks for the new DSL", () => {
  it("be called in order", async () => {
    const callback: any = new Basic({ log: false });
    void callback.aasm().currentState;

    expect(callback).toReceive("beforeAllEvents", { ordered: true });
    expect(callback).toReceive("beforeEvent", { ordered: true });
    expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
    expect(callback).toReceive("transitionGuard", { ordered: true, returns: true });
    expect(callback).toReceive("beforeExitOpen", { ordered: true });
    expect(callback).toReceive("exitOpen", { ordered: true });
    expect(callback).toReceive("afterAllTransitions", { ordered: true });
    expect(callback).toReceive("afterTransition", { ordered: true });
    expect(callback).toReceive("beforeEnterClosed", { ordered: true });
    expect(callback).toReceive("enterClosed", { ordered: true });
    expect(callback).toReceive("aasmWriteState", { ordered: true, returns: true });
    expect(callback).toReceive("afterExitOpen", { ordered: true });
    expect(callback).toReceive("afterEnterClosed", { ordered: true });
    expect(callback).toReceive("afterEvent", { ordered: true });
    expect(callback).toReceive("afterAllEvents", { ordered: true });
    expect(callback).toReceive("ensureEvent", { ordered: true });
    expect(callback).toReceive("ensureOnAllEvents", { ordered: true });

    await callback.closeBang();
  });

  it("works fine after reload", async () => {
    const callback: any = new Basic({ log: false });
    void callback.aasm().currentState;

    await vi.importActual("../models/callbacks/basic.js?reloaded");

    expect(callback).toReceive("beforeEvent", { ordered: true });
    expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
    expect(callback).toReceive("transitionGuard", { ordered: true, returns: true });
    expect(callback).toReceive("beforeExitOpen", { ordered: true });
    expect(callback).toReceive("exitOpen", { ordered: true });
    expect(callback).toReceive("afterAllTransitions", { ordered: true });
    expect(callback).toReceive("afterTransition", { ordered: true });
    expect(callback).toReceive("beforeEnterClosed", { ordered: true });
    expect(callback).toReceive("enterClosed", { ordered: true });
    expect(callback).toReceive("aasmWriteState", { ordered: true, returns: true });
    expect(callback).toReceive("eventBeforeSuccess", { ordered: true });
    expect(callback).toReceive("successTransition", { ordered: true, returns: true });
    expect(callback).toReceive("afterExitOpen", { ordered: true });
    expect(callback).toReceive("afterEnterClosed", { ordered: true });
    expect(callback).toReceive("afterEvent", { ordered: true });

    await callback.closeBang();
  });

  it("does not run callbacks if firing an unknown event", async () => {
    const callback: any = new Basic({ log: false });

    expect(callback).not.toReceive("beforeAllEvents");
    expect(callback).not.toReceive("beforeEvent");
    expect(callback).not.toReceive("eventGuard");
    expect(callback).not.toReceive("transitionGuard");
    expect(callback).not.toReceive("beforeExitOpen");
    expect(callback).not.toReceive("exitOpen");
    expect(callback).not.toReceive("afterAllTransitions");
    expect(callback).not.toReceive("afterTransition");
    expect(callback).not.toReceive("beforeEnterClosed");
    expect(callback).not.toReceive("enterClosed");
    expect(callback).not.toReceive("aasmWriteState");
    expect(callback).not.toReceive("eventBeforeSuccess");
    expect(callback).not.toReceive("successTransition");
    expect(callback).not.toReceive("afterExitOpen");
    expect(callback).not.toReceive("afterEnterClosed");
    expect(callback).not.toReceive("afterEvent");
    expect(callback).not.toReceive("afterAllEvents");
    expect(callback).not.toReceive("ensureEvent");
    expect(callback).not.toReceive("ensureOnAllEvents");

    await expect(callback.aasm().fire("unknown")).rejects.toThrow("Event :unknown doesn't exist");

    await expect(callback.aasm().fireBang("unknown")).rejects.toThrow(
      "Event :unknown! doesn't exist",
    );
  });

  it("does not run any state callback if the event guard fails", async () => {
    const callback: any = new Basic({ log: false });
    void callback.aasm().currentState;

    expect(callback).toReceive("beforeAllEvents", { ordered: true });
    expect(callback).toReceive("beforeEvent", { ordered: true });
    expect(callback).toReceive("eventGuard", { ordered: true, returns: false });
    expect(callback).not.toReceive("transitionGuard");
    expect(callback).not.toReceive("beforeExitOpen");
    expect(callback).not.toReceive("exitOpen");
    expect(callback).not.toReceive("afterAllTransitions");
    expect(callback).not.toReceive("afterTransition");
    expect(callback).not.toReceive("beforeEnterClosed");
    expect(callback).not.toReceive("enterClosed");
    expect(callback).not.toReceive("aasmWriteState");
    expect(callback).not.toReceive("eventBeforeSuccess");
    expect(callback).not.toReceive("successTransition");
    expect(callback).not.toReceive("afterExitOpen");
    expect(callback).not.toReceive("afterEnterClosed");
    expect(callback).not.toReceive("afterEvent");
    expect(callback).not.toReceive("afterAllEvents");
    expect(callback).toReceive("ensureEvent", { ordered: true });
    expect(callback).toReceive("ensureOnAllEvents", { ordered: true });

    await expect(callback.closeBang()).rejects.toThrow(InvalidTransition);
  });

  it("handles private callback methods as well", async () => {
    const callback: any = new PrivateMethod({ log: false });
    void callback.aasm().currentState;

    await expect(callback.closeBang()).resolves.not.toThrow();
  });

  describe("if the transition guard fails", () => {
    it("does not run any state callback if guard is defined inline", async () => {
      const callback: any = new Basic({ log: false, failTransitionGuard: true });
      void callback.aasm().currentState;

      expect(callback).toReceive("beforeAllEvents", { ordered: true });
      expect(callback).toReceive("beforeEvent", { ordered: true });
      expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
      expect(callback).toReceive("transitionGuard", { ordered: true, returns: false });
      expect(callback).not.toReceive("beforeExitOpen");
      expect(callback).not.toReceive("exitOpen");
      expect(callback).not.toReceive("afterAllTransitions");
      expect(callback).not.toReceive("afterTransition");
      expect(callback).not.toReceive("beforeEnterClosed");
      expect(callback).not.toReceive("enterClosed");
      expect(callback).not.toReceive("aasmWriteState");
      expect(callback).not.toReceive("eventBeforeSuccess");
      expect(callback).not.toReceive("successTransition");
      expect(callback).not.toReceive("afterExitOpen");
      expect(callback).not.toReceive("afterEnterClosed");
      expect(callback).not.toReceive("afterEvent");
      expect(callback).not.toReceive("afterAllEvents");
      expect(callback).toReceive("ensureEvent", { ordered: true });
      expect(callback).toReceive("ensureOnAllEvents", { ordered: true });

      await expect(callback.closeBang()).rejects.toThrow(InvalidTransition);
    });

    it("does not propagate failures to next attempt of same transition", async () => {
      const callback: any = new Basic({ log: false, failTransitionGuard: true });

      await expect(callback.closeBang()).rejects.toThrow(
        "Event 'close' cannot transition from 'open'. Failed callback(s): [:transitionGuard].",
      );

      await expect(callback.closeBang()).rejects.toThrow(
        "Event 'close' cannot transition from 'open'. Failed callback(s): [:transitionGuard].",
      );
    });

    it("does not propagate failures to next attempt of same event when no transition is applicable", async () => {
      const callback: any = new Basic({ log: false, failTransitionGuard: true });

      await expect(callback.closeBang()).rejects.toThrow(
        "Event 'close' cannot transition from 'open'. Failed callback(s): [:transitionGuard].",
      );

      callback.aasm().currentState = "closed";

      await expect(callback.closeBang()).rejects.toThrow(
        "Event 'close' cannot transition from 'closed'.",
      );
    });

    it("does not run transition_guard twice for multiple permitted transitions", async () => {
      const callback: any = new MultipleTransitionsTransitionGuard({
        log: false,
        failTransitionGuard: true,
      });
      void callback.aasm().currentState;

      expect(callback).toReceive("before", { ordered: true });
      expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
      expect(callback).toReceive("transitionGuard", { ordered: true, returns: false });
      expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
      expect(callback).toReceive("beforeExitOpen", { ordered: true });
      expect(callback).toReceive("exitOpen", { ordered: true });
      expect(callback).toReceive("aasmWriteState", { ordered: true, returns: true });
      expect(callback).toReceive("afterExitOpen", { ordered: true });
      expect(callback).toReceive("after", { ordered: true });

      expect(callback).not.toReceive("transitioning");
      expect(callback).not.toReceive("eventBeforeSuccess");
      expect(callback).not.toReceive("successTransition");
      expect(callback).not.toReceive("beforeEnterClosed");
      expect(callback).not.toReceive("enterClosed");
      expect(callback).not.toReceive("afterEnterClosed");

      await callback.closeBang();
      expect(callback.aasm().currentState).toBe("failed");
    });

    it("does not run any state callback if guard is defined with block", async () => {
      const callback: any = new GuardWithinBlock();
      void callback.aasm().currentState;

      expect(callback).toReceive("before", { ordered: true });
      expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
      expect(callback).toReceive("transitionGuard", { ordered: true, returns: false });
      expect(callback).not.toReceive("beforeExitOpen");
      expect(callback).not.toReceive("exitOpen");
      expect(callback).not.toReceive("transitioning");
      expect(callback).not.toReceive("beforeEnterClosed");
      expect(callback).not.toReceive("enterClosed");
      expect(callback).not.toReceive("aasmWriteState");
      expect(callback).not.toReceive("eventBeforeSuccess");
      expect(callback).not.toReceive("successTransition");
      expect(callback).not.toReceive("afterExitOpen");
      expect(callback).not.toReceive("afterEnterClosed");
      expect(callback).not.toReceive("after");

      await expect(callback.closeBang()).rejects.toThrow(InvalidTransition);
    });
  });

  it("should properly pass arguments", async () => {
    const cb: any = new WithArgs({ log: false });
    void cb.aasm().currentState;

    cb.resetData();
    await cb.closeBang("arg1", "arg2");
    expect(cb.data()).toBe(
      'before("arg1","arg2") before_exit_open("arg1","arg2") transition_proc("arg1","arg2") before_enter_closed("arg1","arg2") aasm_write_state transition_success("arg1","arg2") after_exit_open("arg1","arg2") after_enter_closed("arg1","arg2") after("arg1","arg2")',
    );
  });

  it("should call the callbacks given the to-state as argument", async () => {
    let cb: any = new WithStateArg();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("transitionMethod", { times: 0 });
    expect(cb).toReceive("successMethod", { times: 0 });
    expect(cb).toReceive("transitionMethod2", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("successMethod2", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("afterMethod", { ordered: true, with: ["arg1"] });
    await cb.closeBang("out_to_lunch", "arg1");

    cb = new WithStateArg();
    const someObject: any = double();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("transitionMethod2", { ordered: true, with: [someObject] });
    expect(cb).toReceive("successMethod2", { ordered: true, with: [someObject] });
    expect(cb).toReceive("afterMethod", { ordered: true, with: [someObject] });
    await cb.closeBang("out_to_lunch", someObject);
  });

  it("should call the proper methods just with arguments", async () => {
    let cb: any = new WithStateArg();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("transitionMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("transitionMethod", { times: 0 });
    expect(cb).toReceive("beforeSuccessMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("successMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("successMethod3", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("successMethod", { times: 0 });
    expect(cb).toReceive("afterMethod", { ordered: true, with: ["arg1"] });
    await cb.closeBang("arg1");

    cb = new WithStateArg();
    const someObject: any = double();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("transitionMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("transitionMethod", { times: 0 });
    expect(cb).toReceive("beforeSuccessMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("successMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("successMethod3", { ordered: true, with: [someObject] });
    expect(cb).toReceive("successMethod", { times: 0 });
    expect(cb).toReceive("afterMethod", { ordered: true, with: [someObject] });
    await cb.closeBang(someObject);
  });
});

describe("event callbacks", () => {
  describe("with an error callback defined", () => {
    beforeEach(() => {
      Foo.aasm((aasm) => {
        aasm.event(
          "safe_close",
          { success: "successCallback", error: "errorCallback" },
          (event) => {
            event.transitions({
              to: "closed",
              from: ["open"],
              success: "transitionSuccessCallback",
            });
          },
        );
      });

      foo = new Foo();
    });

    anImplementedCallbackThatAcceptsError(() => foo, "errorCallback");

    it("should raise NoMethodError if exception is raised and error_callback is declared but not defined", async () => {
      foo.beforeEnter = () => {
        throw new StandardError();
      };
      await expect(foo.safeCloseBang()).rejects.toThrow(NoMethodError);
    });

    it("should propagate an error if no error callback is declared", async () => {
      foo.beforeEnter = () => {
        throw new RuntimeError("Cannot enter safe");
      };
      await expect(foo.closeBang()).rejects.toThrow("Cannot enter safe");
    });
  });

  describe("with an ensure callback defined", () => {
    beforeEach(() => {
      Foo.aasm((aasm) => {
        aasm.event(
          "safe_close",
          { success: "successCallback", ensure: "ensureCallback" },
          (event) => {
            event.transitions({ to: "closed", from: ["open"] });
          },
        );
      });

      foo = new Foo();
    });

    anImplementedCallback(() => foo, "ensureCallback");

    it("should raise NoMethodError if ensure_callback is declared but not defined", async () => {
      await expect(foo.safeCloseBang()).rejects.toThrow(NoMethodError);
    });

    it("should not raise any error if no ensure_callback is declared", async () => {
      await expect(foo.closeBang()).resolves.not.toThrow();
    });
  });

  describe("with aasm_event_fired defined", () => {
    beforeEach(() => {
      foo = new Foo();
      foo.aasmEventFired = (_event: any, _from: any, _to: any) => {};
    });

    it("should call it for successful bang fire", async () => {
      expect(foo).toReceive("aasmEventFired", { with: ["close", "open", "closed"] });
      await foo.closeBang();
    });

    it("should call it for successful non-bang fire", async () => {
      expect(foo).toReceive("aasmEventFired");
      await foo.close();
    });

    it("should not call it for failing bang fire", async () => {
      foo.aasm().setCurrentStateWithPersistence = () => false;
      expect(foo).not.toReceive("aasmEventFired");
      await foo.closeBang();
    });
  });

  describe("with aasm_event_failed defined", () => {
    beforeEach(() => {
      foo = new Foo();
      foo.aasmEventFailed = (_event: any, _from: any) => {};
    });

    it("should call it when transition failed for bang fire", async () => {
      expect(foo).toReceive("aasmEventFailed", { with: ["null", "open"] });
      await expect(foo.nullBang()).rejects.toThrow(InvalidTransition);
    });

    it("should call it when transition failed for non-bang fire", async () => {
      expect(foo).toReceive("aasmEventFailed", { with: ["null", "open"] });
      await expect(foo.null()).rejects.toThrow(InvalidTransition);
    });

    it("should not call it if persist fails for bang fire", async () => {
      foo.aasm().setCurrentStateWithPersistence = () => false;
      expect(foo).toReceive("aasmEventFailed");
      await foo.closeBang();
    });
  });
});

describe("global error_on_all_events_callback callbacks", () => {
  describe("with an error_on_all_events", () => {
    beforeEach(() => {
      FooGlobal.aasm((aasm) => {
        aasm.errorOnAllEvents("errorOnAllEventsCallback");

        aasm.event("safe_close", (event) => {
          event.transitions({ to: "closed", from: ["open"] });
        });
      });

      foo = new FooGlobal();
    });

    anImplementedCallbackThatAcceptsError(() => foo, "errorOnAllEventsCallback");

    it("should raise NoMethodError if exception is raised and error_callback is declared but not defined", async () => {
      foo.beforeEnter = () => {
        throw new StandardError();
      };
      await expect(foo.safeCloseBang()).rejects.toThrow(NoMethodError);
    });

    it("should raise NoMethodError if no error callback is declared", async () => {
      foo.beforeEnter = () => {
        throw new RuntimeError("Cannot enter safe");
      };
      await expect(foo.closeBang()).rejects.toThrow(NoMethodError);
    });
  });
});

describe("global ensure_on_all_events_callback callbacks", () => {
  describe("with an ensure_on_all_events", () => {
    beforeEach(() => {
      FooGlobal.aasm((aasm) => {
        aasm.ensureOnAllEvents("ensureOnAllEventsCallback");

        aasm.event("safe_close", (event) => {
          event.transitions({ to: "closed", from: ["open"] });
        });
      });

      foo = new FooGlobal();
    });

    anImplementedCallback(() => foo, "ensureOnAllEventsCallback");

    it("should raise NoMethodError if ensure_on_all_events callback is declared but not defined", async () => {
      await expect(foo.safeCloseBang()).rejects.toThrow(NoMethodError);
    });

    it("should raise NoMethodError if no ensure_on_all_events callback is declared", async () => {
      await expect(foo.closeBang()).rejects.toThrow(NoMethodError);
    });
  });
});
