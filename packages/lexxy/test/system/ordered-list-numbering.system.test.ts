import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { findEditor, assertEditorHtml, waitForEditor } from "../test-helpers/editor-helper.js";
import { assertSelector } from "../test-helpers/vitest-helper.js";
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

  afterEach(async () => {
    try {
      await t.runCallbacks("teardown");
    } finally {
      await t._context?.close();
    }
  });

  it("ordered list numbering offset round-trips through edit, save, show, and re-edit", async () => {
    await page.goto(t.editPostUrl(await fx.posts("hello_world")));
    await waitForEditor(page);

    await findEditor(page).setValue('<ol start="2"><li>Second item</li><li>Third item</li></ol>');

    await page.getByRole("button", { name: "Update Post" }).click();

    await assertSelector(page.locator("article.post"), "ol[start='2'] li", {
      text: "Second item",
    });

    await page.getByText("Edit this post").click();
    await waitForEditor(page);

    await assertEditorHtml(
      page,
      '<ol start="2"><li value="2">Second item</li><li value="3">Third item</li></ol>',
    );
  }, 60_000);
});
