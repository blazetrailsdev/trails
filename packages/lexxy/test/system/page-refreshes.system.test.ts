import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  findEditor,
  assertMentionAttachment,
  clickOnPrompt,
  waitForEditor,
  waitUntil,
} from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("PageRefreshesTest", () => {
  const fx = fixturesAll() as Record<
    string,
    (name: string) => Promise<{ id: unknown; name: string | null }>
  >;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("prompts work after page refresh", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty"), { refresh: true }));

    await findEditor(page).send("Hello");
    const refreshed = page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          document.addEventListener("turbo:render", () => resolve(), { once: true }),
        ),
    );
    await page.getByRole("button", { name: "Update Post" }).click();
    await refreshed;

    await waitForEditor(page);

    await findEditor(page).send("\n");

    await findEditor(page).send("1");
    await waitUntil(page, () => findEditor(page).isOpenPrompt());
    await clickOnPrompt(page, "Peter Johnson");
    await assertMentionAttachment(page, await fx.people("peter"));
  }, 60_000);
});
