import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { onLoad } from "@blazetrails/activesupport";
import "../test-helper.js";
import { DeviseController } from "../../lib/app/controllers/devise-controller.js";

describe("LoadHooksControllerTest", () => {
  beforeEach(() => {
    onLoad("devise_controller", function (this: { prototype: object }) {
      Object.defineProperty(this.prototype, "definedByLoadHook", {
        value: function () {
          console.log("I am defined dynamically by activesupport load hook");
        },
        configurable: true,
        writable: true,
      });
    });
  });

  afterEach(() => {
    delete (DeviseController.prototype as { definedByLoadHook?: unknown }).definedByLoadHook;
  });

  it("load hook called when controller is loaded", () => {
    expect(Object.getOwnPropertyNames(DeviseController.prototype)).toContain("definedByLoadHook");
  });
});
