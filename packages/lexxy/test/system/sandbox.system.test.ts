import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { vite } from "../../../actionpack/lib/action-dispatch/system-testing/server.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { waitForEditor } from "../test-helpers/editor-helper.js";
import { SandboxController } from "../dummy/app/controllers/sandbox-controller.js";
import { fixturesAll } from "../test-helper.js";

describe("SandboxTest", () => {
  fixturesAll();

  const SANDBOX_BUTTON_LABELS: Record<string, string> = {
    default: "Default",
    tables: "Tables",
    code: "Code blocks",
    lists: "Lists",
    highlights: "Text Highlights",
    images: "Images",
    empty: "Empty",
  };

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  for (const template of SandboxController.ALLOWED_TEMPLATES) {
    it(`sandbox/${template} loads without console errors`, async () => {
      await page.goto(
        vite.appHost + (template === "default" ? "/sandbox" : `/sandbox/${template}`),
      );
      await waitForEditor(page);
    }, 60_000);
  }

  it("navigating between sandbox templates via turbo-frame loads cleanly", async () => {
    await page.goto(vite.appHost + "/sandbox");
    await waitForEditor(page);

    const { default: _default, ...rest } = SANDBOX_BUTTON_LABELS;
    for (const label of Object.values(rest)) {
      await page.getByRole("link", { name: label, exact: true }).click();
      await waitForEditor(page);
    }

    await page.getByRole("link", { name: "Default", exact: true }).click();
    await waitForEditor(page);
  }, 60_000);
});
