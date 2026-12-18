import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionview/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { include } from "@blazetrails/ruby-compat/include";
import { Trails } from "../../lib/trails.js";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface ActionViewTestCaseIntegrationTest extends Omit<Generation, keyof TestCase> {}
class ActionViewTestCaseIntegrationTest extends TestCase {
  static HomeController = class HomeController extends ActionController.Base {
    index(): void {}

    override urlOptions = function (): Record<string, unknown> {
      return {};
    };
  };

  async setup(): Promise<void> {
    await this.buildApp();

    await this.appFile(
      "config/routes.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application!.routes().draw(function () {
          this.root({ to: "action_view_test_case_test/home#index" });
        });
`,
    );

    await this.bootTrails();

    const { HomeController } = ActionViewTestCaseIntegrationTest;
    include(HomeController, Trails.application!.routes().urlHelpers());
    this.controller = new HomeController() as never;
  }
}
include(ActionViewTestCaseIntegrationTest, Isolation);

describe("ActionViewTestCaseIntegrationTest", () => {
  let t: ActionViewTestCaseIntegrationTest & { rootPath(): string };
  beforeEach(async ({ task }) => {
    t = new ActionViewTestCaseIntegrationTest(task.name) as typeof t;
    await t.beforeSetup();
    await t.setup();
  }, 120_000);
  afterEach(() => t.teardownApp());

  it("can use url helpers", { timeout: 120_000 }, () => {
    expect(t.rootPath()).toBe("/");
  });
});
