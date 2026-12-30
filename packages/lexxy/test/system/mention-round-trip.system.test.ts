import { regexpEscape } from "@blazetrails/ruby-compat";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { isPresent } from "@blazetrails/activesupport";
import { CGI } from "@blazetrails/ruby-compat";
import { Nokogiri } from "@blazetrails/nokogiri";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { findEditor, waitForEditor, DEFAULT_MAX_WAIT_TIME } from "../test-helpers/editor-helper.js";
import type { Person } from "../dummy/app/models/person.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("MentionRoundTripTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("mention attachment round-trips through edit, save, show, and re-edit", async () => {
    const post = await fx.posts("hello_james");
    const person = (await fx.people("james")) as Person;

    await page.goto(t.editPostUrl(post));
    await waitForEditor(page);

    await assertEditorValueHasMentionFor(person);

    await page.getByRole("button", { name: "Update Post" }).click();

    await expect
      .poll(
        () =>
          page
            .locator("article.post")
            .locator(
              `action-text-attachment[sgid][content-type="application/vnd.actiontext.mention"] bc-mention[gid="${person.toGid()}"]`,
              { hasText: new RegExp(regexpEscape(person.name!)) },
            )
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);

    await page.getByText("Edit this post").click();
    await waitForEditor(page);

    await assertEditorValueHasMentionFor(person);
  }, 60_000);

  async function assertEditorValueHasMentionFor(person: Person): Promise<void> {
    const value = Nokogiri.HTML5.fragment(await findEditor(page).value());
    const attachment = value.at(
      'action-text-attachment[content-type="application/vnd.actiontext.mention"]',
    )!;
    expect(isPresent(attachment.get("sgid"))).toBe(true);

    const mentionMarkup = CGI.unescapeHTML(attachment.get("content")!);
    const mentionFragment = Nokogiri.HTML5.fragment(mentionMarkup);
    expect(
      mentionFragment
        .css(`bc-mention[gid="${person.toGid()}"]`)
        .toA()
        .filter((node) => node.text()!.includes(person.name!)).length,
    ).toBeGreaterThan(0);
  }
});
