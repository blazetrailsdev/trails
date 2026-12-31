import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  findEditor,
  assertEditorHtml,
  assertFigureAttachment,
  assertImageFigureAttachment,
  attachFile,
  DEFAULT_MAX_WAIT_TIME,
} from "../test-helpers/editor-helper.js";
import type { Person } from "../dummy/app/models/person.js";
import { fixturesAll } from "../test-helper.js";

describe("AttachmentsTest", () => {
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

  it("upload image", async () => {
    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });
  }, 60_000);

  it("upload previewable attachment swaps in the preview", async () => {
    await attachFile(page, new FixtureSet().fileFixture("dummy.pdf").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    await expect
      .poll(
        () =>
          page
            .locator(
              "figure.attachment--preview[data-content-type='application/pdf'] .attachment__container img",
            )
            .filter({ visible: true })
            .count(),
        { timeout: 10000 },
      )
      .toBeGreaterThan(0);
  }, 60_000);

  it("upload image via image button", async () => {
    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Add images and video" }).click(),
    );

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });
  }, 60_000);

  it("upload file via file button", async () => {
    await attachFile(page, new FixtureSet().fileFixture("note.txt").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    await assertFigureAttachment(page, { contentType: "text/plain" }, async (figure) => {
      await expect
        .poll(
          () =>
            figure
              .locator(".attachment__name", { hasText: /note\.txt/ })
              .filter({ visible: true })
              .count(),
          { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
        )
        .toBeGreaterThan(0);
    });
  }, 60_000);

  it("disable attachments", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty")));
    await expect
      .poll(() => page.getByRole("button", { name: "Upload files" }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);

    await page.goto(t.editPostUrl(await fx.posts("empty"), { attachments_disabled: true }));
    await expect
      .poll(() => page.getByRole("button", { name: "Upload files" }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBe(0);
  }, 60_000);

  it("configure attachment tag name", async () => {
    await page.goto(
      t.editPostUrl(await fx.posts("empty"), { attachment_tag_name: "test-attachment" }),
    );
    await findEditor(page).send("1");
    await findEditor(page).send("peter ");
    await expect
      .poll(() => page.locator("test-attachment").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
  }, 60_000);

  it("authenticated uploads use storage subdomain URL", async () => {
    await page.goto(t.editPostUrl(await fx.posts("empty"), { authenticated_storage: true }));

    const uploadUrl = await page.locator("lexxy-editor").getAttribute("data-direct-upload-url");
    expect(uploadUrl).toMatch(/storage\.lexxy\.localhost/);
  }, 60_000);

  it("authenticated upload succeeds with auth cookie", async () => {
    await addAuthCookie();
    await page.goto(
      t.editPostUrl(await fx.posts("empty"), {
        authenticated_storage: true,
        configure_authenticated_uploads: true,
      }),
    );

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });
  }, 60_000);

  it("authenticated upload fails without auth enabled", async () => {
    t.allowConsoleMessages();

    await addAuthCookie();
    await page.goto(
      t.editPostUrl(await fx.posts("empty"), {
        authenticated_storage: true,
        configure_authenticated_uploads: false,
      }),
    );

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    await expect
      .poll(() => page.locator("figure.attachment--error").filter({ visible: true }).count(), {
        timeout: DEFAULT_MAX_WAIT_TIME * 1000,
      })
      .toBeGreaterThan(0);
  }, 60_000);

  it("load attachment with custom tag", async () => {
    await page.goto(t.newPostUrl({ attachment_tag_name: "bc-attachment" }));

    const person = (await fx.people("james")) as Person;

    await findEditor(page).setValue(
      `Hello World <bc-attachment sgid="${person.attachableSgid()}" content-type="${person.contentType}" content="&quot;${person.name}&quot;"></bc-attachment>
`,
    );

    await assertEditorHtml(page, async (html) => {
      expect(html.css("bc-attachment").toA().length).toBeGreaterThan(0);
    });
  }, 60_000);

  async function addAuthCookie(): Promise<void> {
    const domain = ".lexxy.localhost";
    await page.context().addCookies([
      {
        name: "auth_token",
        value: "test",
        sameSite: "Lax",
        domain: domain,
        path: "/",
        secure: false,
        httpOnly: true,
      },
    ]);
  }
});
