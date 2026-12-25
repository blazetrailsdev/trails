import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithoutTerminatorTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should not halt if result is false", async () => {
    const callback: any = new Callback("before", { do: () => false, terminator: null });
    await callback.call(object);
  });
});
