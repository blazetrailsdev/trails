import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../../application-system-test-case.js";
import {
  findEditor,
  assertEditorHtml,
  DEFAULT_MAX_WAIT_TIME,
} from "../../test-helpers/editor-helper.js";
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

  afterEach((context) => teardownSystemTest(t, context));

  it("rich text", async () => {
    await page.goto(t.newTrixPostUrl());

    await page.getByLabel("Post title").fill("Trix to Lexxy");
    await fillTrixEditor(page, { with: "Hello from Trix" });
    await page.getByRole("button", { name: "Create Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully created.");
    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Hello from Trix");

    await page.goto(t.editPostUrl((await Post.last())!));

    await assertEditorHtml(page, "<p>Hello from Trix</p>");

    await findEditor(page).send(":end");
    await findEditor(page).send(" and Lexxy");
    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Hello from Trix and Lexxy");
  }, 60_000);

  it("attachment", async () => {
    await page.goto(t.newTrixPostUrl());

    await page.getByLabel("Post title").fill("Trix attachment");
    await uploadTrixFile(page, new FixtureSet().fileFixture("example.png").toString());
    await fillTrixEditor(page, { with: "Hello from Trix" });

    const trixEditor = page.locator("trix-editor");
    await expect
      .poll(
        () =>
          trixEditor
            .filter({ visible: true })
            .first()
            .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toContain("Hello from Trix");
    await expect
      .poll(() => trixEditor.locator("figure.attachment").filter({ visible: true }).count(), {
        timeout: 5000,
      })
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "Create Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully created.");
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

    await page.goto(t.editPostUrl((await Post.last())!));

    await assertEditorHtml(page, async (html) => {
      expect(html.text()).toContain("Hello from Trix");
      expect(
        html.css("action-text-attachment[content-type='image/png']").toA().length,
      ).toBeGreaterThan(0);
    });
  }, 60_000);

  it("gallery", async () => {
    await page.goto(t.newTrixPostUrl());

    await page.getByLabel("Post title").fill("Trix gallery");
    await fillTrixEditor(page, { with: "Hello from Trix" });
    await uploadTrixFile(page, new FixtureSet().fileFixture("example.png").toString());
    await uploadTrixFile(page, new FixtureSet().fileFixture("example2.png").toString());

    const trixEditor = page.locator("trix-editor");
    await expect
      .poll(
        () =>
          trixEditor
            .filter({ visible: true })
            .first()
            .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toContain("Hello from Trix");
    await expect
      .poll(() => trixEditor.locator("figure.attachment").filter({ visible: true }).count(), {
        timeout: 5000,
      })
      .toBe(2);

    await page.getByRole("button", { name: "Create Post" }).click();

    await expect
      .poll(() => page.locator("body").innerText(), { timeout: DEFAULT_MAX_WAIT_TIME * 1000 })
      .toContain("Post was successfully created.");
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

    await page.goto(t.editPostUrl((await Post.last())!));

    await assertEditorHtml(page, async (html) => {
      expect(html.text()).toContain("Hello from Trix");
      expect(html.css("action-text-attachment[content-type='image/png']").toA().length).toBe(2);
    });
  }, 60_000);
});
