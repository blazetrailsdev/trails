import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithMultipleMethodArgumentsTest", () => {
  let callback: any;
  let object: any;
  let result: any;

  beforeEach(async () => {
    callback = new Callback("before", "run1", "run2");
    object = {};
    object.callbacks = null;
    object.run1 = function (this: any) {
      return (this.callbacks ??= []).push("run_1");
    };
    object.run2 = function (this: any) {
      return (this.callbacks ??= []).push("run_2");
    };
    result = await callback.call(object);
  });

  it("should be successful", () => {
    expect(result).toBeTruthy();
  });

  it("should call each callback in order", () => {
    expect(object.callbacks).toEqual(["run_1", "run_2"]);
  });
});
