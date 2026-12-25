import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithBoundMethodTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should call method within the context of the object for block methods", async () => {
    let context: any = null;
    const callback: any = new Callback("before", {
      do: function (this: any, ...args: any[]) {
        context = [this, ...args];
      },
      bindToObject: true,
    });
    await callback.call(object, {}, [1, 2, 3]);
    expect(context).toEqualRuby([object, 1, 2, 3]);
  });

  it("should ignore option for symbolic methods", async () => {
    object.context = null;
    object.afterIgnite = function (this: any, ...args: any[]) {
      return (this.context = args);
    };
    const callback: any = new Callback("before", { do: "afterIgnite", bindToObject: true });
    await callback.call(object);
    expect(object.context).toHaveLength(0);
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("should ignore option for string methods", () => {});
});
