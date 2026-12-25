import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";
import { rbModRemoveMethod } from "@blazetrails/ruby-compat/object";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("CallbackWithAroundTypeAndMultipleMethodsTest", () => {
  let callback: any;
  let object: any;

  beforeEach(() => {
    callback = new Callback("around", "run1", "run2");
    object = {};
    object.beforeCallbacks = null;
    object.afterCallbacks = null;
    object.run1 = async function (this: any, block?: any) {
      (this.beforeCallbacks ??= []).push("run_1");
      await block();
      return (this.afterCallbacks ??= []).push("run_1");
    };
    object.run2 = async function (this: any, block?: any) {
      (this.beforeCallbacks ??= []).push("run_2");
      await block();
      return (this.afterCallbacks ??= []).push("run_2");
    };
  });

  it("should succeed", async () => {
    expect(await callback.call(object)).toBeTruthy();
  });

  it("should evaluate before callbacks in order", async () => {
    await callback.call(object);
    expect(object.beforeCallbacks).toEqual(["run_1", "run_2"]);
  });

  it("should evaluate after callbacks in reverse order", async () => {
    await callback.call(object);
    expect(object.afterCallbacks).toEqual(["run_2", "run_1"]);
  });

  it("should call block after before callbacks", async () => {
    await callback.call(object, {}, [], () => (object.beforeCallbacks ??= []).push("block"));
    expect(object.beforeCallbacks).toEqual(["run_1", "run_2", "block"]);
  });

  it("should call block before after callbacks", async () => {
    await callback.call(object, {}, [], () => (object.afterCallbacks ??= []).push("block"));
    expect(object.afterCallbacks).toEqual(["block", "run_2", "run_1"]);
  });

  it("should halt if first doesnt yield", async () => {
    rbModRemoveMethod(object, "run1");
    object.run1 = function (this: any) {
      return (this.beforeCallbacks ??= []).push("run_1");
    };
    await kernelCatch(":halt", () =>
      callback.call(object, {}, [], () => (object.beforeCallbacks ??= []).push("block")),
    );
    expect(object.beforeCallbacks).toEqual(["run_1"]);
    expect(object.afterCallbacks).toBeNull();
  });

  it("should halt if last doesnt yield", async () => {
    rbModRemoveMethod(object, "run2");
    object.run2 = function (this: any) {
      return (this.beforeCallbacks ??= []).push("run_2");
    };
    await kernelCatch(":halt", () => callback.call(object));
    expect(object.beforeCallbacks).toEqual(["run_1", "run_2"]);
    expect(object.afterCallbacks).toBeNull();
  });

  it("should not evaluate further methods if after halts", async () => {
    rbModRemoveMethod(object, "run2");
    object.run2 = async function (this: any, block?: any) {
      (this.beforeCallbacks ??= []).push("run_2");
      await block();
      (this.afterCallbacks ??= []).push("run_2");
      kernelThrow(":halt");
    };
    await kernelCatch(":halt", () => callback.call(object));
    expect(object.beforeCallbacks).toEqual(["run_1", "run_2"]);
    expect(object.afterCallbacks).toEqual(["run_2"]);
  });
});
