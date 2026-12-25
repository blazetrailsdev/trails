import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";
import { assertThrows } from "../../support/assertions.js";

describe("CallbackWithTerminatorTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should not halt if terminator does not match", async () => {
    const callback: any = new Callback("before", {
      do: () => false,
      terminator: (result: any) => result === true,
    });
    await callback.call(object);
  });

  it("should halt if terminator matches", async () => {
    const callback: any = new Callback("before", {
      do: () => false,
      terminator: (result: any) => result === false,
    });
    await assertThrows(":halt", async () => {
      await callback.call(object);
    });
  });

  it("should halt if terminator matches any method", async () => {
    const callback: any = new Callback("before", {
      do: [() => true, () => false],
      terminator: (result: any) => result === false,
    });
    await assertThrows(":halt", async () => {
      await callback.call(object);
    });
  });
});
