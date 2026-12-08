import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { ApplicationSystemTestCase } from "../../application-system-test-case.js";
import { assertSelector, assertText } from "../../test-helpers/vitest-helper.js";
import { findEditor, assertEditorHtml } from "../../test-helpers/editor-helper.js";
import { fillTrixEditor, uploadTrixFile } from "../../test-helpers/trix-helper.js";
import { Post } from "../../dummy/app/models/post.js";
import { fixturesAll } from "../../test-helper.js";

describe("Trix::FromTrixToLexxyTest", () => {
  fixturesAll();

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
    t.allowConsoleMessages();
  });

  afterEach(async () => {
    try {
      await t.runCallbacks("teardown");
    } finally {
      await t._context?.close();
    }
  });

  it("rich text", async () => {
    await page.goto(t.newTrixPostUrl());

    await page.getByLabel("Post title").fill("Trix to Lexxy");
    await fillTrixEditor(page, { with: "Hello from Trix" });
    await page.getByRole("button", { name: "Create Post" }).click();

    await assertText(page, "Post was successfully created.");
    await assertText(page, "Hello from Trix");

    await page.goto(t.editPostUrl((await Post.last())!));

    await assertEditorHtml(page, "<p>Hello from Trix</p>");

    await findEditor(page).send(":end");
    await findEditor(page).send(" and Lexxy");
    await page.getByRole("button", { name: "Update Post" }).click();

    await assertText(page, "Hello from Trix and Lexxy");
  }, 60_000);

  it("attachment", async () => {
    await page.goto(t.newTrixPostUrl());

    await page.getByLabel("Post title").fill("Trix attachment");
    await uploadTrixFile(page, new FixtureSet().fileFixture("example.png").toString());
    await fillTrixEditor(page, { with: "Hello from Trix" });

    const trixEditor = page.locator("trix-editor");
    await assertText(trixEditor, "Hello from Trix");
    await assertSelector(trixEditor, "figure.attachment", { wait: 5 });

    await page.getByRole("button", { name: "Create Post" }).click();

    await assertText(page, "Post was successfully created.");
    await assertSelector(page, "action-text-attachment[content-type='image/png']");

    await page.goto(t.editPostUrl((await Post.last())!));

    await assertEditorHtml(page, async (html) => {
      await assertText(html, "Hello from Trix");
      await assertSelector(html, "action-text-attachment[content-type='image/png']");
    });
  }, 60_000);

  it("gallery", async () => {
    await page.goto(t.newTrixPostUrl());

    await page.getByLabel("Post title").fill("Trix gallery");
    await fillTrixEditor(page, { with: "Hello from Trix" });
    await uploadTrixFile(page, new FixtureSet().fileFixture("example.png").toString());
    await uploadTrixFile(page, new FixtureSet().fileFixture("example2.png").toString());

    const trixEditor = page.locator("trix-editor");
    await assertText(trixEditor, "Hello from Trix");
    await assertSelector(trixEditor, "figure.attachment", { count: 2, wait: 5 });

    await page.getByRole("button", { name: "Create Post" }).click();

    await assertText(page, "Post was successfully created.");
    await assertSelector(page, "action-text-attachment[content-type='image/png']", { count: 2 });

    await page.goto(t.editPostUrl((await Post.last())!));

    await assertEditorHtml(page, async (html) => {
      await assertText(html, "Hello from Trix");
      await assertSelector(html, "action-text-attachment[content-type='image/png']", { count: 2 });
    });
  }, 60_000);
});
