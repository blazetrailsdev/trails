import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { HttpCacheResponder } from "../../lib/index.js";
import { ApplicationController } from "../test-helper.js";

describe("ControllerMethod", () => {
  it("includes a module passed directly", () => {
    const Unnamed = { toHtml() {} };
    const controller = class extends ApplicationController {};
    controller.responders(HttpCacheResponder, Unnamed);

    const responder = controller.responder as { prototype: object };
    expect(isModuleIncluded(responder as never, HttpCacheResponder)).toBe(true);
    expect(isModuleIncluded(responder as never, Unnamed)).toBe(true);
  });

  it("raises for a responder that is not a string, a symbol or a module", () => {
    for (const responder of [[], new Date()]) {
      expect(() => class extends ApplicationController {}.responders(responder)).toThrow(
        RuntimeError,
      );
    }
  });
});
