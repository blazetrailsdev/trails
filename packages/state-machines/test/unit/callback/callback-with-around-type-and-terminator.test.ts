import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithAroundTypeAndTerminatorTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should not halt if terminator does not match", async () => {
    const callback: any = new Callback("around", {
      do: async (block: any) => {
        await block();
        return false;
      },
      terminator: (result: any) => result === true,
    });
    await callback.call(object);
  });

  it("should not halt if terminator matches", async () => {
    const callback: any = new Callback("around", {
      do: async (block: any) => {
        await block();
        return false;
      },
      terminator: (result: any) => result === false,
    });
    await callback.call(object);
  });
});
