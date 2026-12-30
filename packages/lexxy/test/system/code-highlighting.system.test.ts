import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { findEditor, DEFAULT_MAX_WAIT_TIME } from "../test-helpers/editor-helper.js";
import { applyHighlightOption } from "../test-helpers/toolbar-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("CodeHighlightingTest", () => {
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

  it("ruby code is highlighted in editor and after saving", async () => {
    await findEditor(page).send("def hello_world");
    await findEditor(page).select("dev");
    await page.getByRole("button", { name: "Code" }).click();
    expect(await page.locator("select[name=lexxy-code-language]").inputValue()).toBe("plain");

    await page.locator("select[name=lexxy-code-language]").selectOption({ label: "Ruby" });
    await expect
      .poll(
        () =>
          page
            .locator("span.code-token__attr", { hasText: /def/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("pre[data-language='ruby']").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .locator("pre span.token.keyword", { hasText: /def/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
  }, 60_000);

  it("color highlights inside code blocks are preserved in rendered view", async () => {
    await findEditor(page).send("def hello_world");
    await findEditor(page).select("dev");
    await page.getByRole("button", { name: "Code" }).click();
    await page.locator("select[name=lexxy-code-language]").selectOption({ label: "Ruby" });

    await findEditor(page).select("hello");
    await applyHighlightOption(page, "background-color", 1);

    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("pre[data-language='ruby']").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .locator("pre mark[style*='background-color']", { hasText: /hello/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
  }, 60_000);

  it("color highlights survive editing the code block and saving", async () => {
    await findEditor(page).send("def hello_world");
    await findEditor(page).select("dev");
    await page.getByRole("button", { name: "Code" }).click();
    await page.locator("select[name=lexxy-code-language]").selectOption({ label: "Ruby" });

    await findEditor(page).select("hello");
    await applyHighlightOption(page, "background-color", 1);
    await expect
      .poll(
        () =>
          page
            .locator("code mark[style*='background-color']", { hasText: /hello/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);

    await findEditor(page).placeCursorAtEnd();
    await findEditor(page).send("s");
    await expect
      .poll(
        () =>
          page
            .locator("code", { hasText: /def hello_worlds/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(() => page.locator("pre[data-language='ruby']").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .locator("pre mark[style*='background-color']", { hasText: /hello/ })
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
  }, 60_000);
});
