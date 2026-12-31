import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  findEditor,
  assertEditorHtml,
  waitForEditor,
  assertCurrentPath,
} from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("FormTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("can create new records", async () => {
    await page.goto(t.postsUrl());
    await page.getByText("New post").click();

    await findEditor(page).send("Hello");
    await findEditor(page).send(":enter");
    await findEditor(page).send("there");

    await page.getByRole("button", { name: "Create Post" }).click();
    await page.getByText("Edit this post").click();
    await waitForEditor(page);

    await assertEditorHtml(page, "<p>Hello</p><p>there</p>");
  }, 60_000);

  it("edit existing records", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty")));

    await findEditor(page).send("Hello");
    await findEditor(page).send(":enter");
    await findEditor(page).send("there");

    await page.getByRole("button", { name: "Update Post" }).click();
    await page.getByText("Edit this post").click();
    await waitForEditor(page);

    await assertEditorHtml(page, "<p>Hello</p><p>there</p>");
  }, 60_000);

  it("resets editor to initial state when empty", async () => {
    await page.goto(t.postsUrl());
    await page.getByText("New post").click();

    await findEditor(page).send("This");
    await page.getByRole("button", { name: "Reset" }).click();
    await findEditor(page).send("That");

    await page.getByRole("button", { name: "Create Post" }).click();
    await page.getByText("Edit this post").click();
    await waitForEditor(page);

    await assertEditorHtml(page, "<p>That</p>");
  }, 60_000);

  it("resets editor to initial state when form is reset", async () => {
    await page.goto(t.editPostUrl(await fx.posts("hello_world")));

    await findEditor(page).send(" Changed!");

    await page.getByRole("button", { name: "Reset" }).click();

    await assertEditorHtml(page, "<p>Hello everyone</p>");
  }, 60_000);

  it("supports required field", async () => {
    await page.goto(t.postsUrl());
    await page.getByText("New post").click();

    await page.getByRole("button", { name: "Create Post" }).click();

    await expect.element(page.locator("lexxy-editor:invalid")).toBeVisible();
    await assertCurrentPath(page, t.newPostPath());
  }, 60_000);

  it("Clearing value of editor keeps an empty paragraph", async () => {
    await page.goto(t.editPostUrl(await fx.posts("hello_world")));

    await findEditor(page).setValue("");

    await assertEditorHtml(page, "<p><br></p>");
  }, 60_000);
});
