import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithDoMethodTest", () => {
  let callback: any;
  let args: any;
  let object: any;
  let result: any;

  beforeEach(async () => {
    callback = new Callback("before", { do: (...localArgs: any[]) => (args = localArgs) });
    object = {};
    result = await callback.call(object);
  });

  it("should be successful", () => {
    expect(result).toBeTruthy();
  });

  it("should call with empty context", () => {
    expect(args).toEqualRuby([object]);
  });
});
