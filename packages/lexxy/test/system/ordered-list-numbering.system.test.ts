import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import {
  findEditor,
  assertEditorHtml,
  waitForEditor,
  DEFAULT_MAX_WAIT_TIME,
} from "../test-helpers/editor-helper.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("OrderedListNumberingTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("ordered list numbering offset round-trips through edit, save, show, and re-edit", async () => {
    await page.goto(t.editPostUrl(await fx.posts("hello_world")));
    await waitForEditor(page);

    await findEditor(page).setValue('<ol start="2"><li>Second item</li><li>Third item</li></ol>');

    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(
        () =>
          page
            .locator("article.post")
            .locator("ol[start='2'] li", { hasText: /Second item/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);

    await page.getByText("Edit this post").click();
    await waitForEditor(page);

    await assertEditorHtml(
      page,
      '<ol start="2"><li value="2">Second item</li><li value="3">Third item</li></ol>',
    );
  }, 60_000);
});
