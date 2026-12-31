import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { findEditor, DEFAULT_MAX_WAIT_TIME } from "../test-helpers/editor-helper.js";
import { assertEqualHtml } from "../test-helpers/html-helper.js";
import { applyHighlightOption } from "../test-helpers/toolbar-helper.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("ColorHighlighterTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
    await page.goto(t.editPostUrl(await fx.posts("hello_world")));
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("use bold and italic together", async () => {
    await findEditor(page).select("everyone");
    await findEditor(page).toggleCommand("bold");
    await findEditor(page).toggleCommand("italic");

    await page.getByRole("button", { name: "Update Post" }).click();
    await page.getByText("Edit this post").click();

    assertEqualHtml(
      "<p>Hello <i><strong>everyone</strong></i></p>",
      await findEditor(page).value(),
    );
  }, 60_000);

  it("color highlighting is preserved after saving", async () => {
    await findEditor(page).select("everyone");
    await applyHighlightOption(page, "background-color", 1);

    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(
        () =>
          page
            .locator("mark[style='background-color:var(--highlight-bg-1);']", {
              hasText: /everyone/,
            })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
  }, 60_000);
});
