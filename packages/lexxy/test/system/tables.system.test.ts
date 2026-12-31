import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import {
  findEditor,
  assertTableStructure,
  waitForEditor,
  DEFAULT_MAX_WAIT_TIME,
} from "../test-helpers/editor-helper.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("TableTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
    await page.goto(t.editPostUrl(await fx.posts("empty")));
    await waitForEditor(page);
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("tables render with action text", async () => {
    await findEditor(page).toggleCommand("insertTable");
    await findEditor(page).send("Hello");
    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("lexxy-editor").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBe(0);
    await assertTableStructure(page, 3, 3);
  }, 60_000);
});
