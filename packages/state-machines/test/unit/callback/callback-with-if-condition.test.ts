import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithIfConditionTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should call if true", async () => {
    const callback: any = new Callback("before", { if: () => true, do: () => {} });
    expect(await callback.call(object)).toBeTruthy();
  });

  it("should not call if false", async () => {
    const callback: any = new Callback("before", { if: () => false, do: () => {} });
    expect(await callback.call(object)).toBeFalsy();
  });
});
