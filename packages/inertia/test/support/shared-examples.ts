import { describe, expect, it, vi } from "vitest";
import type { BaseProp, Controller, PropBlock } from "../../lib/base-prop.js";
import { ApplicationController } from "../dummy/app/controllers/application-controller.js";

export function mimicController(headers: Record<string, unknown> = {}): Controller {
  const controller = new ApplicationController();
  vi.spyOn(controller, "request", "get").mockReturnValue({ headers } as never);
  return controller;
}

export function itBehavesLikeBaseProp(describedClass: new (block: PropBlock) => BaseProp): void {
  describe("#call", () => {
    it("is expected to eq('block')", async () => {
      const prop = new describedClass(() => "block");
      expect(await prop.call(mimicController())).toBe("block");
    });

    describe("with dependency on the context of a controller", () => {
      it("is expected to eq('controller_method value')", async () => {
        const prop = new describedClass(function () {
          return this.controllerMethod();
        });
        expect(await prop.call(mimicController())).toBe("controller_method value");
      });
    });
  });
}
