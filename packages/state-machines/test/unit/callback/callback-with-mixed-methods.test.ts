import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithMixedMethodsTest", () => {
  let callback: any;
  let object: any;
  let result: any;

  beforeEach(async () => {
    callback = new Callback("before", "runArgument", { do: "runDo" }, (localObject: any) =>
      localObject.callbacks.push("block"),
    );
    object = {};
    object.callbacks = null;
    object.runArgument = function (this: any) {
      return (this.callbacks ??= []).push("argument");
    };
    object.runDo = function (this: any) {
      return (this.callbacks ??= []).push("do");
    };
    result = await callback.call(object);
  });

  it("should be successful", () => {
    expect(result).toBeTruthy();
  });

  it("should call each callback in order", () => {
    expect(object.callbacks).toEqual(["argument", "do", "block"]);
  });
});
