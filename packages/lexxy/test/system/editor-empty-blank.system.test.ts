import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { Timeout } from "@blazetrails/ruby-compat";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  findEditor,
  clickOnPrompt,
  assertMentionAttachment,
  waitUntil,
  attachFile,
} from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("EditorValueMethodsTest", () => {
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

  it("An editor with an attachment is neither empty nor blank", async () => {
    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );

    await waitUntil(
      page,
      async () => !(await findEditor(page).isEmpty()) && !(await findEditor(page).isBlank()),
    ).catch(async (error: unknown) => {
      if (!(error instanceof Timeout.Error)) throw error;
      // eslint-disable-next-line vitest/no-conditional-expect
      expect(await findEditor(page).isEmpty()).toBeFalsy();
      // eslint-disable-next-line vitest/no-conditional-expect
      expect(await findEditor(page).isBlank()).toBeFalsy();
    });
  }, 60_000);

  it("An editor with prompt content is neither empty nor blank", async () => {
    await findEditor(page).send("1");
    await clickOnPrompt(page, "Peter Johnson");
    await assertMentionAttachment(page, await fx.people("peter"));

    expect(await findEditor(page).isEmpty()).toBeFalsy();
    expect(await findEditor(page).isBlank()).toBeFalsy();
  }, 60_000);
});
