import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ApplicationController } from "../test-helper.js";

describe("ControllerMethod", () => {
  it("raises for a responder that is not a string, a symbol or a module", () => {
    for (const responder of [[], new Date()]) {
      expect(() => class extends ApplicationController {}.responders(responder)).toThrow(
        RuntimeError,
      );
    }
  });
});
