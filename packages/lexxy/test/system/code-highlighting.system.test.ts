import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { assertSelector } from "../test-helpers/capybara-helper.js";
import { findEditor } from "../test-helpers/editor-helper.js";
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

  afterEach(async () => {
    try {
      await t.runCallbacks("teardown");
    } finally {
      await t._context?.close();
    }
  });

  it("ruby code is highlighted in editor and after saving", async () => {
    await findEditor(page).send("def hello_world");
    await findEditor(page).select("dev");
    await page.getByRole("button", { name: "Code" }).click();
    expect(await page.locator("select[name=lexxy-code-language]").inputValue()).toBe("plain");

    await page.locator("select[name=lexxy-code-language]").selectOption({ label: "Ruby" });
    await assertSelector(page, "span.code-token__attr", { text: "def" });

    await page.getByRole("button", { name: "Update Post" }).click();

    await assertSelector(page, "pre[data-language='ruby']");
    await assertSelector(page, "pre span.token.keyword", { text: "def" });
  }, 60_000);

  it("color highlights inside code blocks are preserved in rendered view", async () => {
    await findEditor(page).send("def hello_world");
    await findEditor(page).select("dev");
    await page.getByRole("button", { name: "Code" }).click();
    await page.locator("select[name=lexxy-code-language]").selectOption({ label: "Ruby" });

    await findEditor(page).select("hello");
    await applyHighlightOption(page, "background-color", 1);

    await page.getByRole("button", { name: "Update Post" }).click();

    await assertSelector(page, "pre[data-language='ruby']");
    await assertSelector(page, "pre mark[style*='background-color']", { text: "hello" });
  }, 60_000);

  it("color highlights survive editing the code block and saving", async () => {
    await findEditor(page).send("def hello_world");
    await findEditor(page).select("dev");
    await page.getByRole("button", { name: "Code" }).click();
    await page.locator("select[name=lexxy-code-language]").selectOption({ label: "Ruby" });

    await findEditor(page).select("hello");
    await applyHighlightOption(page, "background-color", 1);
    await assertSelector(page, "code mark[style*='background-color']", { text: "hello" });

    await findEditor(page).placeCursorAtEnd();
    await findEditor(page).send("s");
    await assertSelector(page, "code", { text: "def hello_worlds" });

    await page.getByRole("button", { name: "Update Post" }).click();

    await assertSelector(page, "pre[data-language='ruby']");
    await assertSelector(page, "pre mark[style*='background-color']", { text: "hello" });
  }, 60_000);
});
