import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../../application-system-test-case.js";
import {
  findEditor,
  assertImageFigureAttachment,
  attachFile,
  DEFAULT_MAX_WAIT_TIME,
} from "../../test-helpers/editor-helper.js";
import { fillTrixEditor } from "../../test-helpers/trix-helper.js";
import { Post } from "../../dummy/app/models/post.js";
import { fixturesAll } from "../../test-helper.js";

describe("Trix::FromLexxyToTrixTest", () => {
  fixturesAll();

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
    t.allowConsoleMessages();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("rich text", async () => {
    await page.goto(t.newPostUrl());

    await page.getByLabel("Post title").fill("Rich text test");
    await findEditor(page).send("Hello from Lexxy");
    await page.getByRole("button", { name: "Create Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully created.");

    await page.goto(t.editTrixPostUrl((await Post.last())!));

    await fillTrixEditor(page, { with: " and Trix" });
    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully updated.");
    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Hello from Lexxy and Trix");
  }, 60_000);

  it("attachment", async () => {
    await page.goto(t.newPostUrl());

    await page.getByLabel("Post title").fill("Attachment test");
    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );
    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });

    await findEditor(page).placeCursorAtEnd();
    await findEditor(page).send("With image");
    await page.getByRole("button", { name: "Create Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully created.");
    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("With image");
    await expect
      .poll(
        () =>
          page
            .locator("action-text-attachment[content-type='image/png']")
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);

    await page.goto(t.editTrixPostUrl((await Post.last())!));

    await fillTrixEditor(page, { with: " edited" });
    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully updated.");
    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("With image edited");
    await expect
      .poll(
        () =>
          page
            .locator("action-text-attachment[content-type='image/png']")
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
  }, 60_000);

  it("gallery", async () => {
    await page.goto(t.newPostUrl());

    await page.getByLabel("Post title").fill("Gallery test");
    await attachFile(
      page,
      [
        new FixtureSet().fileFixture("example.png").toString(),
        new FixtureSet().fileFixture("example2.png").toString(),
      ],
      () => page.getByRole("button", { name: "Upload file" }).click(),
    );
    await expect
      .poll(() => page.locator(".attachment-gallery").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
    await findEditor(page).send("With gallery");

    await page.locator("lexxy-editor:valid").waitFor();
    await page.getByRole("button", { name: "Create Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully created.");
    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("With gallery");
    await expect
      .poll(
        () =>
          page
            .locator("action-text-attachment[content-type='image/png']")
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBe(2);

    await page.goto(t.editTrixPostUrl((await Post.last())!));

    await fillTrixEditor(page, { with: " edited" });
    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully updated.");
    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("With gallery edited");
    await expect
      .poll(
        () =>
          page
            .locator("action-text-attachment[content-type='image/png']")
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBe(2);
  }, 60_000);
});
