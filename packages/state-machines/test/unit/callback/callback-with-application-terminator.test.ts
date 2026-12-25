import { afterEach, beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";
import { assertThrows } from "../../support/assertions.js";

describe("CallbackWithApplicationTerminatorTest", () => {
  let originalTerminator: any;
  let object: any;

  beforeEach(() => {
    originalTerminator = Callback.terminator;
    Callback.terminator = (result: any) => result === false;
    object = {};
  });

  afterEach(() => {
    Callback.terminator = originalTerminator;
  });

  it("should not halt if terminator does not match", async () => {
    const callback: any = new Callback("before", { do: () => true });
    await callback.call(object);
  });

  it("should halt if terminator matches", async () => {
    const callback: any = new Callback("before", { do: () => false });
    await assertThrows(":halt", async () => {
      await callback.call(object);
    });
  });
});
