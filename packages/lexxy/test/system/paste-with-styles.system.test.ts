import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { findEditor } from "../test-helpers/editor-helper.js";
import { assertEqualHtml } from "../test-helpers/html-helper.js";
import type { Post } from "../dummy/app/models/post.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("PastesWithStylesTest", () => {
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

  it("preserves non-canonical styles loaded from database", async () => {
    const post = (await fx.posts("empty")) as Post;
    const existingStyledHtml = '<p>some <mark style="color: purple;">existing text</mark></p>';
    await post.updateBang({ body: existingStyledHtml });

    await page.goto(t.editPostUrl(post));

    assertEqualHtml(existingStyledHtml, await findEditor(page).value());
  }, 60_000);
});
