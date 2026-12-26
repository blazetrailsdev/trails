import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { InertiaRails, LazyProp } from "../../lib/index.js";
import type { ApplicationController } from "../dummy/app/controllers/application-controller.js";
import { itBehavesLikeBaseProp, mimicController } from "../support/shared-examples.js";

describe("InertiaRails::LazyProp", () => {
  itBehavesLikeBaseProp(LazyProp);
  it("is deprecated", () => {
    const deprecator = { warn: vi.fn() };
    vi.spyOn(InertiaRails, "deprecator").mockReturnValue(deprecator as never);
    new LazyProp("value");
    expect(deprecator.warn).toHaveBeenCalledWith(
      "`lazy` is deprecated and will be removed in InertiaRails 4.0, use `optional` instead.",
    );
  });

  describe("#call", () => {
    it("is expected to eq('value')", async () => {
      const prop = new LazyProp("value");
      const controller = mimicController();
      expect(await prop.call(controller)).toBe("value");
    });

    describe("with false as value", () => {
      it("is expected to eq(false)", async () => {
        const prop = new LazyProp(false);
        const controller = mimicController();
        expect(await prop.call(controller)).toBe(false);
      });
    });

    describe("with nil as value", () => {
      it("is expected to eq(nil)", async () => {
        const prop = new LazyProp(null);
        const controller = mimicController();
        expect(await prop.call(controller)).toBe(null);
      });
    });

    describe("with a callable value", () => {
      it("is expected to eq('callable')", async () => {
        const prop = new LazyProp(() => "callable");
        const controller = mimicController();
        expect(await prop.call(controller)).toBe("callable");
      });

      describe("with dependency on the context of a controller", () => {
        it("is expected to eq('controller_method value')", async () => {
          const prop = new LazyProp(function (this: ApplicationController) {
            return this.controllerMethod();
          });
          const controller = mimicController();
          expect(await prop.call(controller)).toBe("controller_method value");
        });
      });
    });
  });
});
