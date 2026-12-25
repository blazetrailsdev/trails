import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithoutArgumentsTest", () => {
  let callback: any;
  let arg: any;
  let object: any;

  beforeEach(async () => {
    callback = new Callback("before", { do: (localObject: any) => (arg = localObject) });
    object = {};
    await callback.call(object, {}, [1, 2, 3]);
  });

  it("should call method with object as argument", () => {
    expect(arg).toEqualRuby(object);
  });
});
