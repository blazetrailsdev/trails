import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithAroundTypeAndBoundMethodTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should call method within the context of the object", async () => {
    let context: any = null;
    const callback: any = new Callback("around", {
      do: async function (this: any, block: any) {
        context = this;
        return await block();
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1, 2, 3]);
    expect(context).toEqualRuby(object);
  });

  it("should include arguments if specified", async () => {
    let context: any = null;
    const callback: any = new Callback("around", {
      do: async (...args: any[]) => {
        const block: any = args.pop();
        context = args;
        return await block();
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1, 2, 3]);
    expect(context).toEqual([1, 2, 3]);
  });
});
