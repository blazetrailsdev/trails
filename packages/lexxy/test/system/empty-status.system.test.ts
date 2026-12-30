import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { assertImageFigureAttachment, attachFile } from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

const EMPTY_SELECTOR = "lexxy-editor.lexxy-editor--empty";

describe("EmptyStatusTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("don't flag as empty when there is only attachments", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty")));

    await assertEmptyClass();

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );
    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });

    await assertNoEmptyClass();
  }, 60_000);

  async function assertEmptyClass(): Promise<void> {
    await expect.element(page.locator(EMPTY_SELECTOR)).toBeVisible();
  }

  async function assertNoEmptyClass(): Promise<void> {
    await expect.poll(() => page.locator(EMPTY_SELECTOR).count()).toBe(0);
  }
});
