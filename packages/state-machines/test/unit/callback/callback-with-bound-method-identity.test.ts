import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { assertBeforeTransition } from "@blazetrails/state-machines/test-helper";
import { rbInspect } from "@blazetrails/ruby-compat/object";

describe("CallbackWithBoundMethodIdentityTest", () => {
  let block: any;
  let callback: any;
  let methods: any;

  beforeEach(() => {
    block = function (this: any, ...args: any[]) {
      return [this, ...args];
    };
    callback = new Callback("before", { do: block, bindToObject: true });
    methods = callback.callables;
  });

  it("should keep the users block", () => {
    expect(methods[0]).toBe(block);
  });

  // PERMANENT-SKIP: a JS function carries no `source_location`
  it.skip("should keep its source location", () => {});

  it("should keep its inspect", () => {
    expect(rbInspect(methods[0])).toEqual(rbInspect(block));
  });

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

  // PERMANENT-SKIP: `Symbol#to_proc` has no JS form
  it.skip("should keep a symbol proc recognisable", () => {});

  it("should keep a block given to the callback", () => {
    const block: any = () => "ran";
    const callback: any = new Callback("before", { bindToObject: true }, block);
    expect(callback.callables[0]).toBe(block);
  });
});

describe("CallbackAssertionWithBoundBlockTest", () => {
  const AUDIT = (..._args: any[]) => {};

  it("should match a bound block by identity", () => {
    const machine: any = new Machine(newClass(), { initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.beforeTransition({ on: "ignite", do: AUDIT, bindToObject: true });
    });
    assertBeforeTransition(machine, { on: "ignite", do: AUDIT });
  });
});
