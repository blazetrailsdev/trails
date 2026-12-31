import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { attachFile, DEFAULT_MAX_WAIT_TIME } from "../test-helpers/editor-helper.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("GalleryTest", () => {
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

  it("uploading multiple images creates a gallery", async () => {
    await attachFile(
      page,
      [
        new FixtureSet().fileFixture("example.png").toString(),
        new FixtureSet().fileFixture("example2.png").toString(),
      ],
      () => page.getByRole("button", { name: "Upload file" }).click(),
    );

    await assertGalleryWithImages({ count: 2 });

    await page.locator("lexxy-editor:valid").waitFor();
    await page.getByRole("button", { name: "Update Post" }).click();
    await page.waitForURL(t.postUrl(await fx.posts("empty")));

    await page.goto(t.postUrl(await fx.posts("empty")));
    await assertGalleryWithImages({ count: 2 });
  }, 60_000);

  async function assertGalleryWithImages({ count }: { count: number }): Promise<void> {
    await expect
      .poll(() => page.locator(".attachment-gallery").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .locator(".attachment-gallery")
            .filter({ visible: true })
            .first()
            .locator("figure.attachment")
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBe(count);
  }
});
