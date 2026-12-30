import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  findEditor,
  assertEditorPlainText,
  clickOnPrompt,
  attachFile,
} from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("EditorValueMethodsTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
    await page.goto(t.editPostUrl(await fx.posts("empty")));
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("Attachments return their placeholder strings", async () => {
    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );

    await assertEditorPlainText(page, "\n\n[example.png]\n\n");

    await page.locator("figcaption textarea").click();
    await page.locator("figcaption textarea").pressSequentially("Example Image");
    await findEditor(page).click();

    await assertEditorPlainText(page, "\n\n[Example Image]\n\n");
  }, 60_000);

  it("toString returns content for custom_action_text_attachment (mention)", async () => {
    await findEditor(page).send("1");
    await clickOnPrompt(page, "Peter Johnson");

    await assertEditorPlainText(page, "Peter Johnson");
  }, 60_000);

  it("toString with mixed content includes all text", async () => {
    await findEditor(page).send("Hello, ");
    await findEditor(page).send("1");
    await clickOnPrompt(page, "Peter Johnson");
    await findEditor(page).send(":backspace");
    await findEditor(page).send(". How are you?");

    await assertEditorPlainText(page, "Hello, Peter Johnson. How are you?");
  }, 60_000);
});
