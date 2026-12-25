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
    let localFirstContext: any = null;
    let localSecondContext: any = null;
    callback = new Callback("before", {
      do: [
        function (this: any) {
          localFirstContext = this;
        },
        function (this: any) {
          localSecondContext = this;
        },
      ],
      bindToObject: true,
    });
    await callback.call(object);
    firstContext = localFirstContext;
    secondContext = localSecondContext;
  });

  it("should call each method within the context of the object", () => {
    expect(firstContext).toEqualRuby(object);
    expect(secondContext).toEqualRuby(object);
  });
});
