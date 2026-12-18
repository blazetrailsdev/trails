import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Methods } from "@blazetrails/rack-test";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation, Rack } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";

type Host = Generation &
  Pick<Rack, "app"> & {
    post(path: string): Promise<unknown>;
    lastResponse(): { status: number; body: string };
  };

class InstallationIntegrationTest extends TestCase {}
include(InstallationIntegrationTest, Isolation);
include(InstallationIntegrationTest, Methods);
registerSpecType(/^InstallationIntegrationTest$/, InstallationIntegrationTest);

describe("InstallationIntegrationTest", { timeout: 120_000 }, () => {
  let t: Host;

  beforeEach(async () => {
    t = new InstallationIntegrationTest("test") as unknown as Host;
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("renders actionable exception page when action text not installed", async () => {
    await t.appFile(
      "config/routes.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application!.routes().draw(function () {
          this.post("/rich_texts", { to: "rich_texts#create" });
        });
`,
    );
    await t.appFile(
      "app/controllers/rich-texts-controller.ts",
      `
        import { ActionController } from "@blazetrails/actionpack";
        import { RichText } from "@blazetrails/actiontext/rich-text.js";
        export class RichTextsController extends ActionController.Base {
          async create() {
            await new RichText().saveBang({ validate: false });
          }
        }
`,
    );
    await t.app("development");

    await t.post("/rich_texts");

    expect(t.lastResponse().status).toBe(500);
    expect(t.lastResponse().body).toMatch(
      "To resolve this issue run: bin/trails action_text:install",
    );
  });
});
