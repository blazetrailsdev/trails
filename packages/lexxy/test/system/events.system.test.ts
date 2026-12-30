import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  assertImageFigureAttachment,
  assertNoAttachment,
  attachFile,
  DEFAULT_MAX_WAIT_TIME,
} from "../test-helpers/editor-helper.js";
import { fixturesAll } from "../test-helper.js";

describe("EventsTest", () => {
  const fx = fixturesAll() as Record<string, (name: string) => Promise<{ id: unknown }>>;

  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.beforeSetup();
    page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("use lexxy:file-accept to allow valid attachments", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty"), { attachment_type: "image/png" }));

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });
  }, 60_000);

  it("dispatch lexxy:upload-start and lexxy:upload-end on successful upload", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty")));

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });
    await assertDispatchedEvent("lexxy:upload-start");
    await assertDispatchedEvent("lexxy:upload-progress");
    await assertDispatchedEvent("lexxy:upload-end");
  }, 60_000);

  it("use lexxy:file-accept to block invalid attachments", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty"), { attachment_type: "image/png" }));

    await attachFile(page, new FixtureSet().fileFixture("note.txt").toString(), () =>
      page.getByRole("button", { name: "Upload file" }).click(),
    );

    await assertNoAttachment(page, { contentType: "text/plain" });
  }, 60_000);

  async function assertDispatchedEvent(type: string): Promise<void> {
    await expect
      .poll(() => page.locator(`[data-event='${type}']`).filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
  }
});
