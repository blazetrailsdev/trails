import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { rbObjMethods } from "@blazetrails/ruby-compat/method";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackCallablesTest", () => {
  let lambda: any;
  let block: any;
  let callback: any;

  beforeEach(() => {
    lambda = (_object: any) => {};
    block = () => {};
    callback = new Callback("before", "log", "audit", { do: ["notify", lambda] }, block);
  });

  it("should list the methods in configured order", () => {
    expect(callback.callables).toEqualRuby(["log", "audit", "notify", lambda, block]);
  });

  it("should return the users own procs", () => {
    expect(callback.callables[3]).toBe(lambda);
    expect(callback.callables[4]).toBe(block);
  });

  it("should be frozen", () => {
    expect(Object.isFrozen(callback.callables)).toBeTruthy();
    expect(() => {
      callback.callables.push("other");
    }).toThrow(TypeError);
  });

  it("should not shadow object methods", () => {
    expect(rbObjMethods(callback)).toContain("callables");
  });

  it("should run after being read", async () => {
    const object: any = {};
    const ran: any = [];
    const callback: any = new Callback("before", { do: (target: any) => ran.push(target) });
    void callback.callables;
    await callback.call(object);
    expect(ran).toEqualRuby([object]);
  });
});

describe("CallbackCallablesWithBoundObjectTest", () => {
  let lambda: any;
  let callback: any;

  beforeEach(() => {
    lambda = function (this: any, ...args: any[]) {
      return [this, ...args];
    };
    callback = new Callback("before", "log", { do: lambda, bindToObject: true });
  });

  it("should return the users proc not the binding proxy", () => {
    expect(callback.callables).toEqualRuby(["log", lambda]);
    expect(callback.callables.at(-1)).toBe(lambda);
  });

  // PERMANENT-SKIP: a JS function carries no `source_location`
  it.skip("should keep its source location", () => {});

  it("should still run it bound to the object", async () => {
    const object: any = {};
    let result: any = null;
    const callback: any = new Callback("before", {
      do: function (this: any, ...args: any[]) {
        result = [this, ...args];
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1]);
    expect(result).toEqualRuby([object, 1]);
  });

  it("should be frozen", () => {
    expect(Object.isFrozen(callback.callables)).toBeTruthy();
  });
});
