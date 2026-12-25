import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithBoundMethodAndArgumentsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should include single argument if specified", async () => {
    let context: any = null;
    const callback: any = new Callback("before", {
      do: (arg1: any) => {
        context = [arg1];
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1]);
    expect(context).toEqual([1]);
  });

  it("should include multiple arguments if specified", async () => {
    let context: any = null;
    const callback: any = new Callback("before", {
      do: (arg1: any, arg2: any, arg3: any) => {
        context = [arg1, arg2, arg3];
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1, 2, 3]);
    expect(context).toEqual([1, 2, 3]);
  });

  it("should include arguments if splat used", async () => {
    let context: any = null;
    const callback: any = new Callback("before", {
      do: (...args: any[]) => {
        context = args;
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1, 2, 3]);
    expect(context).toEqual([1, 2, 3]);
  });
});
