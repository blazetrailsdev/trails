import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { Nokogiri } from "@blazetrails/nokogiri";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { assertSelector } from "../test-helpers/capybara-helper.js";
import {
  findEditor,
  assertEditorHtml,
  waitForEditor,
  waitUntil,
} from "../test-helpers/editor-helper.js";
import { assertEqualHtml } from "../test-helpers/html-helper.js";
import { Post } from "../dummy/app/models/post.js";
import { fixturesAll } from "../test-helper.js";

const PREVIEW_DATA_URL = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=";

describe("ActionTextLoadTest", () => {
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

  it("works when no rich text record", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty")));

    assertEqualHtml("<p><br></p>", await findEditor(page).value());
  }, 60_000);

  it("loads mixed previewable gallery attachments", async () => {
    const post = await Post.createBang({
      body: `<div>
  <action-text-attachment content-type="image/webp" url="${PREVIEW_DATA_URL}" filename="first.webp" filesize="2580520" width="3948" height="2674" previewable="true" presentation="gallery"></action-text-attachment>
  <action-text-attachment content-type="image/webp" url="${PREVIEW_DATA_URL}" filename="second.webp" filesize="2600346" width="3948" height="2674" previewable="true" presentation="gallery"></action-text-attachment>
  <action-text-attachment content-type="video/mp4" url="${PREVIEW_DATA_URL}" filename="clip.mp4" filesize="11856764" width="3420.0" height="2214.0" previewable="true" presentation="gallery"></action-text-attachment>
</div>
`,
    });

    await page.goto(t.editPostUrl(post));

    await assertEditorHtml(page, async (html) => {
      await assertSelector(html, "action-text-attachment[content-type='image/webp']", { count: 2 });
      await assertSelector(html, "action-text-attachment[content-type='video/mp4']", { count: 1 });
    });
  }, 60_000);

  it("loads via turbo when content ends with a table", async () => {
    const post = await Post.createBang({
      title: "Ends with table",
      body: `<figure class="lexxy-content__table-wrapper"><table><tbody><tr><th><p>Hello</p></th><td><p>there</p></td></tr></tbody></table></figure>
`,
    });

    await page.goto(t.postUrl(post));
    await page.getByText("Edit this post").click();

    await waitForEditor(page);
    await waitUntil(page, async () => {
      const editorHtml = Nokogiri.HTML5.fragment(await findEditor(page).value());
      return (
        editorHtml.css("table").length > 0 &&
        editorHtml.text().includes("Hello") &&
        editorHtml.text().includes("there")
      );
    });
  }, 60_000);
});
