import { describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { Devise, Responder, ScopedViews } from "../../lib/index.js";
import { Responder as ActionControllerResponder } from "@blazetrails/responders";
import { swap } from "../support/helpers.js";

interface ScopedViewsClass {
  isScopedViews(): unknown;
  scopedViews: unknown;
}

describe("Devise::Controllers::ScopedViews", () => {
  it("answers Devise.scoped_views until the class sets its own", async () => {
    class Controller {}
    include(Controller, ScopedViews);
    class Child extends Controller {}
    const [controller, child] = [Controller, Child] as unknown as ScopedViewsClass[];
    expect(controller.isScopedViews()).toBe(false);
    await swap(Devise, { scopedViews: true }, () => {
      expect(controller.isScopedViews()).toBe(true);
    });
    controller.scopedViews = "own";
    expect(controller.isScopedViews()).toBe("own");
    expect(child.isScopedViews()).toBe(false);
    child.scopedViews = null;
    await swap(Devise, { scopedViews: true }, () => {
      expect(child.isScopedViews()).toBeNull();
    });
  });
});

describe("Devise::Controllers::Responder", () => {
  it("sets its own error and redirect statuses", () => {
    expect(Responder.errorStatus).toBe(":ok");
    expect(Responder.redirectStatus).toBe(":found");
    expect(Object.getPrototypeOf(Responder)).toBe(ActionControllerResponder);
    expect(Devise.Controllers.Responder).toBe(Responder);
  });
});
