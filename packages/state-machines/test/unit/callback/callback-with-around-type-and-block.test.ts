import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";
import { assertThrows } from "../../support/assertions.js";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("CallbackWithAroundTypeAndBlockTest", () => {
  let object: any;
  let callbacks: any;
  let args: any;

  beforeEach(() => {
    object = {};
    callbacks = [];
  });

  it("should evaluate before without after", async () => {
    const callback: any = new Callback("around", async (...localArgs: any[]) => {
      const block: any = localArgs.pop();
      args = localArgs;
      return await block();
    });
    expect(await callback.call(object)).toBeTruthy();
    expect(args).toEqualRuby([object]);
  });

  it("should evaluate after without before", async () => {
    const callback: any = new Callback("around", async (...localArgs: any[]) => {
      const block: any = localArgs.pop();
      await block();
      return (args = localArgs);
    });
    expect(await callback.call(object)).toBeTruthy();
    expect(args).toEqualRuby([object]);
  });

  it("should halt if not yielded", async () => {
    const callback: any = new Callback("around", (_block: any) => {});
    await assertThrows(":halt", async () => {
      await callback.call(object);
    });
  });

  it("should call block after before", async () => {
    const callback: any = new Callback("around", async (block: any) => {
      callbacks.push("before");
      return await block();
    });
    expect(await callback.call(object, {}, [], () => callbacks.push("block"))).toBeTruthy();
    expect(callbacks).toEqual(["before", "block"]);
  });

  it("should call block before after", async () => {
    callbacks = [];
    const callback: any = new Callback("around", async (block: any) => {
      await block();
      return callbacks.push("after");
    });
    expect(await callback.call(object, {}, [], () => callbacks.push("block"))).toBeTruthy();
    expect(callbacks).toEqual(["block", "after"]);
  });

  it("should halt if block halts", async () => {
    const callback: any = new Callback("around", async (block: any) => {
      await block();
      return callbacks.push("after");
    });
    await assertThrows(":halt", async () => {
      await callback.call(object, {}, [], () => {
        kernelThrow(":halt");
      });
    });
    expect(callbacks).toHaveLength(0);
  });
});
