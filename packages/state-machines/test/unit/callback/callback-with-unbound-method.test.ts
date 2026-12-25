import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithUnboundMethodTest", () => {
  let callback: any;
  let context: any;
  let object: any;

  beforeEach(async () => {
    callback = new Callback("before", {
      do: function (this: any, ...args: any[]) {
        context = [this, ...args];
      },
    });
    object = {};
    await callback.call(object, {}, [1, 2, 3]);
  });

  it("should call method outside the context of the object", () => {
    expect(context).toEqualRuby([undefined, object, 1, 2, 3]);
  });
});
