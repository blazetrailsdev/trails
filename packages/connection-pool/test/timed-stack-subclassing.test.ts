import { beforeEach, describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ConnectionPool } from "../lib/index.js";

type Extension = {
  tryFetchConnection(): unknown;
  isConnectionStored(...args: unknown[]): boolean;
  fetchConnection(): unknown;
};

describe("TestTimedStackSubclassing", () => {
  let klass: new (
    kwargs: { size: number },
    block: () => object,
  ) => InstanceType<typeof ConnectionPool.TimedStack<object>>;

  beforeEach(() => {
    klass = class extends ConnectionPool.TimedStack<object> {};
  });

  it("try fetch connection", async () => {
    const obj = new Object();
    const stack = new klass({ size: 1 }, () => obj);
    expect((stack as unknown as Extension).tryFetchConnection()).toBe(false);
    expect(await stack.pop()).toBe(obj);
    await stack.push(obj);
    expect((stack as unknown as Extension).tryFetchConnection()).toBe(obj);
  });

  it("override try fetch connection", async () => {
    const obj = new Object();

    const stack = new klass({ size: 1 }, () => obj);
    await stack.push((await stack.pop())!);

    const connectionStoredCalled = "cs_called";
    const ext = stack as unknown as Extension;
    ext.isConnectionStored = () => {
      throw new RuntimeError(connectionStoredCalled);
    };
    let e: Error | undefined;
    expect(() => {
      try {
        ext.tryFetchConnection();
      } catch (error) {
        e = error as Error;
        throw error;
      }
    }).toThrow();
    expect(e!.message).toBe(connectionStoredCalled);

    ext.tryFetchConnection = function (this: Extension) {
      return this.fetchConnection();
    };
    expect(ext.tryFetchConnection()).toBe(obj);
  });
});
