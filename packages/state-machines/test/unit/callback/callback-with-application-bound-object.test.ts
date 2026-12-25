import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithApplicationBoundObjectTest", () => {
  let originalBindToObject: any;
  let callback: any;
  let object: any;
  let context: any;

  beforeEach(async () => {
    originalBindToObject = Callback.bindToObject;
    Callback.bindToObject = true;
    const contexts: any[] = [];
    callback = new Callback("before", {
      do: function (this: any, ..._args: any[]) {
        contexts.push(this);
      },
    });
    object = {};
    await callback.call(object);
    context = contexts[0];
  });

  afterEach(() => {
    Callback.bindToObject = originalBindToObject;
  });

  it("should call method within the context of the object", () => {
    expect(context).toEqualRuby(object);
  });
});
