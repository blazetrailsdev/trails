import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithMultipleBoundMethodsTest", () => {
  let object: any;
  let callback: any;
  let firstContext: any;
  let secondContext: any;

  beforeEach(async () => {
    object = {};
    const firstContexts: any[] = [];
    const secondContexts: any[] = [];
    callback = new Callback("before", {
      do: [
        function (this: any) {
          firstContexts.push(this);
        },
        function (this: any) {
          secondContexts.push(this);
        },
      ],
      bindToObject: true,
    });
    await callback.call(object);
    firstContext = firstContexts[0];
    secondContext = secondContexts[0];
  });

  it("should call each method within the context of the object", () => {
    expect(firstContext).toEqualRuby(object);
    expect(secondContext).toEqualRuby(object);
  });
});
