/* eslint-disable @typescript-eslint/no-explicit-any */
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { BasicMultiple } from "../models/callbacks/basic-multiple.js";
import { GuardWithinBlockMultiple } from "../models/callbacks/guard-within-block-multiple.js";
import { MultipleTransitionsTransitionGuardMultiple } from "../models/callbacks/multiple-transitions-transition-guard-multiple.js";
import { PrivateMethodMultiple } from "../models/callbacks/private-method-multiple.js";
import { WithArgsMultiple } from "../models/callbacks/with-args-multiple.js";
import { WithStateArgMultiple } from "../models/callbacks/with-state-arg-multiple.js";
import { FooMultiple } from "../models/foo.js";
import { FooCallbackMultiple } from "../models/foo-callback-multiple.js";
import "../support/receive.js";
import { double } from "../support/double.js";
import "../test-helper.js";

let foo: any;

describe("callbacks for the new DSL", () => {
  it("be called in order", async () => {
    const callback: any = new BasicMultiple({ log: false });
    void callback.aasm("left").currentState;

    expect(callback).toReceive("beforeEvent", { ordered: true });
    expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
    expect(callback).toReceive("transitionGuard", { ordered: true, returns: true });
    expect(callback).toReceive("beforeExitOpen", { ordered: true });
    expect(callback).toReceive("exitOpen", { ordered: true });
    expect(callback).toReceive("afterTransition", { ordered: true });
    expect(callback).toReceive("beforeEnterClosed", { ordered: true });
    expect(callback).toReceive("enterClosed", { ordered: true });
    expect(callback).toReceive("aasmWriteState", {
      ordered: true,
      with: ["closed", "left"],
      returns: true,
    });
    expect(callback).toReceive("afterExitOpen", { ordered: true });
    expect(callback).toReceive("afterEnterClosed", { ordered: true });
    expect(callback).toReceive("afterEvent", { ordered: true });

    await callback.leftCloseBang();
  });

  it("does not run any state callback if the event guard fails", async () => {
    const callback: any = new BasicMultiple({ log: false });
    void callback.aasm("left").currentState;

    expect(callback).toReceive("beforeEvent", { ordered: true });
    expect(callback).toReceive("eventGuard", { ordered: true, returns: false });
    expect(callback).not.toReceive("transitionGuard");
    expect(callback).not.toReceive("beforeExitOpen");
    expect(callback).not.toReceive("exitOpen");
    expect(callback).not.toReceive("afterTransition");
    expect(callback).not.toReceive("beforeEnterClosed");
    expect(callback).not.toReceive("enterClosed");
    expect(callback).not.toReceive("aasmWriteState");
    expect(callback).not.toReceive("afterExitOpen");
    expect(callback).not.toReceive("afterEnterClosed");
    expect(callback).not.toReceive("afterEvent");

    await expect(callback.leftCloseBang()).rejects.toThrow(
      "Event 'left_close' cannot transition from 'open'. Failed callback(s): [:eventGuard].",
    );
  });

  it("handles private callback methods as well", async () => {
    const callback: any = new PrivateMethodMultiple({ log: false });
    void callback.aasm("left").currentState;

    await expect(callback.closeBang()).resolves.not.toThrow();
  });

  describe("if the transition guard fails", () => {
    it("does not run any state callback if guard is defined inline", async () => {
      const callback: any = new BasicMultiple({ log: false, failTransitionGuard: true });
      void callback.aasm("left").currentState;

      expect(callback).toReceive("beforeEvent", { ordered: true });
      expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
      expect(callback).toReceive("transitionGuard", { ordered: true, returns: false });
      expect(callback).not.toReceive("beforeExitOpen");
      expect(callback).not.toReceive("exitOpen");
      expect(callback).not.toReceive("afterTransition");
      expect(callback).not.toReceive("beforeEnterClosed");
      expect(callback).not.toReceive("enterClosed");
      expect(callback).not.toReceive("aasmWriteState");
      expect(callback).not.toReceive("afterExitOpen");
      expect(callback).not.toReceive("afterEnterClosed");
      expect(callback).not.toReceive("afterEvent");

      await expect(callback.leftCloseBang()).rejects.toThrow(
        "Event 'left_close' cannot transition from 'open'. Failed callback(s): [:transitionGuard].",
      );
    });

    it("does not run transition_guard twice for multiple permitted transitions", async () => {
      const callback: any = new MultipleTransitionsTransitionGuardMultiple({
        log: false,
        failTransitionGuard: true,
      });
      void callback.aasm("left").currentState;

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
      expect(callback).not.toReceive("beforeEnterClosed");
      expect(callback).not.toReceive("enterClosed");
      expect(callback).not.toReceive("afterEnterClosed");

      await callback.closeBang();
      expect(callback.aasm("left").currentState).toBe("failed");
    });

    it("does not run any state callback if guard is defined with block", async () => {
      const callback: any = new GuardWithinBlockMultiple();
      void callback.aasm("left").currentState;

      expect(callback).toReceive("before", { ordered: true });
      expect(callback).toReceive("eventGuard", { ordered: true, returns: true });
      expect(callback).toReceive("transitionGuard", { ordered: true, returns: false });
      expect(callback).not.toReceive("beforeExitOpen");
      expect(callback).not.toReceive("exitOpen");
      expect(callback).not.toReceive("transitioning");
      expect(callback).not.toReceive("beforeEnterClosed");
      expect(callback).not.toReceive("enterClosed");
      expect(callback).not.toReceive("aasmWriteState");
      expect(callback).not.toReceive("afterExitOpen");
      expect(callback).not.toReceive("afterEnterClosed");
      expect(callback).not.toReceive("after");
      await expect(callback.closeBang()).rejects.toThrow(InvalidTransition);
    });
  });

  it("should properly pass arguments", async () => {
    const cb: any = new WithArgsMultiple({ log: false });
    void cb.aasm("left").currentState;

    cb.resetData();
    await cb.closeBang("arg1", "arg2");
    expect(cb.data()).toBe(
      'before("arg1","arg2") before_exit_open("arg1","arg2") transition_proc("arg1","arg2") before_enter_closed("arg1","arg2") aasm_write_state after_exit_open("arg1","arg2") after_enter_closed("arg1","arg2") after("arg1","arg2")',
    );
  });

  it("should call the callbacks given the to-state as argument", async () => {
    let cb: any = new WithStateArgMultiple();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("transitionMethod", { times: 0 });
    expect(cb).toReceive("transitionMethod2", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("beforeSuccessMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("successMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("afterMethod", { ordered: true, with: ["arg1"] });
    await cb.closeBang("out_to_lunch", "arg1");

    cb = new WithStateArgMultiple();
    const someObject: any = double();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("transitionMethod2", { ordered: true, with: [someObject] });
    expect(cb).toReceive("beforeSuccessMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("successMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("afterMethod", { ordered: true, with: [someObject] });
    await cb.closeBang("out_to_lunch", someObject);
  });

  it("should call the proper methods just with arguments", async () => {
    let cb: any = new WithStateArgMultiple();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("transitionMethod", { ordered: true, with: ["arg1"] });
    expect(cb).toReceive("transitionMethod", { times: 0 });
    expect(cb).toReceive("afterMethod", { ordered: true, with: ["arg1"] });
    await cb.closeBang("arg1");

    cb = new WithStateArgMultiple();
    const someObject: any = double();
    expect(cb).toReceive("beforeMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("transitionMethod", { ordered: true, with: [someObject] });
    expect(cb).toReceive("transitionMethod", { times: 0 });
    expect(cb).toReceive("afterMethod", { ordered: true, with: [someObject] });
    await cb.closeBang(someObject);
  });

  describe("event callbacks", () => {
    describe("with an error callback defined", () => {
      beforeEach(() => {
        FooCallbackMultiple.aasm("left", (aasm) => {
          aasm.event(
            "safe_close",
            { success: "successCallback", error: "errorCallback" },
            (event) => {
              event.transitions({ to: "closed", from: ["open"] });
            },
          );
        });

        foo = new FooCallbackMultiple();
      });

      describe("error_callback defined", () => {
        it("should run error_callback if an exception is raised", async () => {
          const e = new StandardError();
          foo.errorCallback = function (this: any, e: any) {
            return (this._data = [e]);
          };

          foo.beforeEnter = () => {
            throw e;
          };

          await foo.safeCloseBang();
          expect(foo._data).toEqual([e]);
        });

        it("should run error_callback without parameters if callback does not support any", async () => {
          const e = new StandardError();
          foo.errorCallback = function (this: any, _e: any) {
            return (this._data = []);
          };

          foo.beforeEnter = () => {
            throw e;
          };

          await foo.safeCloseBang("arg1", "arg2");
          expect(foo._data).toEqual([]);
        });

        it("should run error_callback with parameters if callback supports them", async () => {
          const e = new StandardError();
          foo.errorCallback = function (this: any, _e: any, arg1: any, arg2: any) {
            return (this._data = [arg1, arg2]);
          };

          foo.beforeEnter = () => {
            throw e;
          };

          await foo.safeCloseBang("arg1", "arg2");
          expect(foo._data).toEqual(["arg1", "arg2"]);
        });
      });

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

    describe("with aasm_event_fired defined", () => {
      beforeEach(() => {
        foo = new FooMultiple();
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
        foo.aasm("left").setCurrentStateWithPersistence = () => false;
        expect(foo).not.toReceive("aasmEventFired");
        await foo.closeBang();
      });
    });

    describe("with aasm_event_failed defined", () => {
      beforeEach(() => {
        foo = new FooMultiple();
        foo.aasmEventFailed = (_event: any, _from: any) => {};
      });

      it("should call it when transition failed for bang fire", async () => {
        expect(foo).toReceive("aasmEventFailed", { with: ["null", "open"] });
        await expect(foo.nullBang()).rejects.toThrow(
          "Event 'null' cannot transition from 'open'. Failed callback(s): [:alwaysFalse].",
        );
      });

      it("should call it when transition failed for non-bang fire", async () => {
        expect(foo).toReceive("aasmEventFailed", { with: ["null", "open"] });
        await expect(foo.null()).rejects.toThrow(
          "Event 'null' cannot transition from 'open'. Failed callback(s): [:alwaysFalse].",
        );
      });

      it("should not call it if persist fails for bang fire", async () => {
        foo.aasm("left").setCurrentStateWithPersistence = () => false;
        expect(foo).toReceive("aasmEventFailed");
        await foo.closeBang();
      });
    });
  });
});
