import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithArgumentsTest", () => {
  let callback: any;
  let args: any;
  let object: any;

  beforeEach(async () => {
    callback = new Callback("before", { do: (...localArgs: any[]) => (args = localArgs) });
    object = {};
    await callback.call(object, {}, [1, 2, 3]);
  });

  it("should call method with all arguments", () => {
    expect(args).toEqualRuby([object, 1, 2, 3]);
  });
});
