import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithAroundTypeAndArgumentsTest", () => {
  let object: any;
  let args: any;

  beforeEach(() => {
    object = {};
  });

  it("should include object if specified", async () => {
    const callback: any = new Callback("around", async (localObject: any, block: any) => {
      args = [localObject];
      return await block();
    });
    await callback.call(object);
    expect(args).toEqualRuby([object]);
  });

  it("should include arguments if specified", async () => {
    const callback: any = new Callback(
      "around",
      async (localObject: any, arg1: any, arg2: any, arg3: any, block: any) => {
        args = [localObject, arg1, arg2, arg3];
        return await block();
      },
    );
    await callback.call(object, {}, [1, 2, 3]);
    expect(args).toEqualRuby([object, 1, 2, 3]);
  });

  it("should include arguments if splat used", async () => {
    const callback: any = new Callback("around", async (...localArgs: any[]) => {
      const block: any = localArgs.pop();
      args = localArgs;
      return await block();
    });
    await callback.call(object, {}, [1, 2, 3]);
    expect(args).toEqualRuby([object, 1, 2, 3]);
  });
});
