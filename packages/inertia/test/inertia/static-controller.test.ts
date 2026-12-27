import { ActionController } from "@blazetrails/actionpack";
import { MockRequest, type RackApp } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { InertiaRails } from "../../lib/index.js";
import "../test-helper.js";
import { stubConst } from "../support/stub-const.js";

let reloads = 0;

async function reloadStaticControllerBang(): Promise<void> {
  const path = `../../lib/app/controllers/inertia-rails/static-controller.ts?reload=${(reloads += 1)}`;
  await import(path);
}

describe("InertiaRails::StaticController", () => {
  describe("when parent_controller does not inherit from ActionController::Base", () => {
    it("loads the controller class but raises when the action runs", async () => {
      const original = InertiaRails.configuration().parentController;
      try {
        stubConst("ApiParentController", class extends ActionController.API {});
        InertiaRails.configure((config) => (config.parentController = "ApiParentController"));

        await expect(reloadStaticControllerBang()).resolves.not.toThrow();

        const env = MockRequest.envFor("/about", { params: { component: "About" } });
        await expect(
          (InertiaRails.StaticController!.action("static") as RackApp)(env),
        ).rejects.toThrow(/must inherit from ActionController::Base/);
      } finally {
        InertiaRails.configure((config) => (config.parentController = original));
        await reloadStaticControllerBang();
      }
    });
  });
});
