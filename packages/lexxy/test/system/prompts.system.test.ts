import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import type {} from "@blazetrails/vitest-matchers";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  findEditor,
  assertEditorHtml,
  assertMentionAttachment,
  assertNoMentionAttachments,
  clickOnPrompt,
  waitUntil,
  DEFAULT_MAX_WAIT_TIME,
} from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("ActionTextLoadTest", () => {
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
    await page.goto(t.editPostUrl(await fx.posts("empty")));
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("inline prompt", async () => {
    await findEditor(page).send("1");
    await clickOnPrompt(page, "Peter Johnson");
    await assertMentionAttachment(page, await fx.people("peter"));
  }, 60_000);

  it("clicking a prompt option preserves bold formatting around the inserted mention", async () => {
    await startBoldPromptInsertion();

    await clickOnPrompt(page, "Peter Johnson");
    await findEditor(page).send(" there");

    await assertBoldMentionSurroundedByBoldText();
  }, 60_000);

  it("deferred prompt", async () => {
    await findEditor(page).send("2");
    await clickOnPrompt(page, "Peter Johnson");
    await assertMentionAttachment(page, await fx.people("peter"));
  }, 60_000);

  it("pressing enter to insert a prompt option preserves bold formatting around the inserted mention", async () => {
    await startBoldPromptInsertion();

    await findEditor(page).send(":enter");
    await findEditor(page).send(" there");

    await assertBoldMentionSurroundedByBoldText();
  }, 60_000);

  it("remote filtering prompt with editable-text insertion", async () => {
    await findEditor(page).send("3");
    await clickOnPrompt(page, "Peter Johnson");

    const peter = await fx.people("peter");
    await findEditor(page).withinContents(async (contents) => {
      await expect
        .poll(
          () =>
            contents
              .filter({ visible: true })
              .first()
              .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toContain(peter.name!);
    });
  }, 60_000);

  it("space selects by default", async () => {
    await findEditor(page).send("1");
    await findEditor(page).send("peter ");
    await assertMentionAttachment(page, await fx.people("peter"));
  }, 60_000);

  it("comma selects the focused option and preserves the comma", async () => {
    await findEditor(page).send("1");
    await findEditor(page).send("peter,");
    await assertMentionAttachment(page, await fx.people("peter"));

    await findEditor(page).withinContents(async (contents) => {
      await expect
        .poll(
          () =>
            contents
              .filter({ visible: true })
              .first()
              .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toContain(",");
    });
  }, 60_000);

  it("hasOpenPrompt reports correct status", async () => {
    expect(await findEditor(page).isOpenPrompt()).toBeFalsy();

    await findEditor(page).send("1");

    await waitUntil(page, () => findEditor(page).isOpenPrompt());

    await findEditor(page).send("peter ");

    await waitUntil(page, async () => !(await findEditor(page).isOpenPrompt()));
  }, 60_000);

  it("configure space support in searches", async () => {
    await findEditor(page).send("3");
    await findEditor(page).send("peter johnson");

    await withinPopover(async (popover) => {
      await expect
        .poll(
          () =>
            popover
              .filter({ visible: true })
              .first()
              .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toContain("Peter Johnson");
    });

    await assertNoMentionAttachments(page);
  }, 60_000);

  it("prompt with multiple attachables", async () => {
    await findEditor(page).send("group:");

    await clickOnPrompt(page, "Group 0");

    await findEditor(page).withinContents(async (contents) => {
      await expect
        .poll(
          () =>
            contents
              .locator(
                'action-text-attachment[content-type="application/vnd.actiontext.group_mention"]',
              )
              .filter({ visible: true })
              .count(),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toBe(5);
    });

    await page
      .locator("action-text-attachment")
      .evaluateAll((els) => new Set(els.map((el) => el.getAttribute("sgid"))).size === 5);
  }, 60_000);

  it("multichar prompt preceded by space", async () => {
    await findEditor(page).send("hello group:");

    await withinPopover(async (popover) => {
      await expect
        .poll(
          () =>
            popover
              .filter({ visible: true })
              .first()
              .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toContain("Group 0");
    });
  }, 60_000);

  it("multichar prompt not triggered without space", async () => {
    await findEditor(page).send("hellogroup:");

    await expect
      .poll(() => page.locator(".lexxy-prompt-menu--visible").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBe(0);
  }, 60_000);

  it("prompt does not trigger inside code block", async () => {
    await findEditor(page).toggleCommand("insertCodeBlock");
    await findEditor(page).send("1");

    await expect
      .poll(() => page.locator(".lexxy-prompt-menu--visible").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBe(0);
  }, 60_000);

  it("space support in multichar triggers", async () => {
    await findEditor(page).send("person:");
    await findEditor(page).send("peter johnson");

    await withinPopover(async (popover) => {
      await expect
        .poll(
          () =>
            popover
              .filter({ visible: true })
              .first()
              .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toContain("Peter Johnson");
    });

    await assertNoMentionAttachments(page);
  }, 60_000);

  it("prompt arrow key navigation works inside a table cell", async () => {
    await findEditor(page).toggleCommand("insertTable");

    await findEditor(page).send("1");

    await waitUntil(page, () => findEditor(page).isOpenPrompt());

    let promptItems = page.locator(".lexxy-prompt-menu__item");
    expect(
      (await promptItems.count()) >= 2,
      "Should have at least 2 prompt items to test navigation",
    ).toBeTruthy();

    expect(
      await promptItems.nth(0).getAttribute("aria-selected"),
      "First item should be selected initially",
    ).toBeRubyTruthy();
    expect(
      await promptItems.nth(1).getAttribute("aria-selected"),
      "Second item should not be selected initially",
    ).toBeRubyFalsy();

    await findEditor(page).send(":arrow_down");

    expect(
      await findEditor(page).isOpenPrompt(),
      "Prompt closed after pressing arrow down. The table plugin intercepted the key event because prompt handlers are not using COMMAND_PRIORITY_CRITICAL.",
    ).toBeTruthy();

    promptItems = page.locator(".lexxy-prompt-menu__item");
    expect(
      await promptItems.nth(0).getAttribute("aria-selected"),
      "First item should not be selected after arrow down",
    ).toBeRubyFalsy();
    expect(
      await promptItems.nth(1).getAttribute("aria-selected"),
      "Second item should be selected after arrow down - prompt handled the arrow key",
    ).toBeRubyTruthy();

    await findEditor(page).send(":arrow_up");

    expect(
      await findEditor(page).isOpenPrompt(),
      "Prompt should remain open after arrow up",
    ).toBeTruthy();

    promptItems = page.locator(".lexxy-prompt-menu__item");
    expect(
      await promptItems.nth(0).getAttribute("aria-selected"),
      "First item should be selected after arrow up",
    ).toBeRubyTruthy();
    expect(
      await promptItems.nth(1).getAttribute("aria-selected"),
      "Second item should not be selected after arrow up",
    ).toBeRubyFalsy();
  }, 60_000);

  it("global custom content-type of mentions", async () => {
    await page.goto(
      t.editPostUrl(await fx.posts("empty"), { attachment_content_type_namespace: "myapp" }),
    );

    await findEditor(page).send("1");
    await clickOnPrompt(page, "Peter Johnson");

    await expect
      .poll(
        () =>
          page
            .locator('action-text-attachment[content-type="application/vnd.myapp.mention"]')
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .locator('action-text-attachment[content-type="application/vnd.actiontext.mention"]')
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBe(0);
  }, 60_000);

  async function startBoldPromptInsertion(): Promise<void> {
    await findEditor(page).toggleCommand("bold");
    await findEditor(page).send("Hello 1");

    await waitUntil(page, () => findEditor(page).isOpenPrompt());
  }

  async function assertBoldMentionSurroundedByBoldText(): Promise<void> {
    await assertEditorHtml(page, async (html) => {
      expect(
        html
          .css("p > strong")
          .toA()
          .filter((node) => node.text()!.includes("Hello ")).length,
      ).toBeGreaterThan(0);
      expect(
        html
          .css('p > action-text-attachment[content-type="application/vnd.actiontext.mention"]')
          .toA().length,
      ).toBeGreaterThan(0);
      expect(
        html
          .css("p > strong")
          .toA()
          .filter((node) => node.text()!.includes(" there")).length,
      ).toBeGreaterThan(0);
    });
  }

  async function withinPopover(block: (popover: Locator) => Promise<void>): Promise<void> {
    await block(page.locator(".lexxy-prompt-menu"));
  }
});
