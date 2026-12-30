import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import {
  assertImageFigureAttachment,
  attachFile,
  waitForEditor,
} from "../test-helpers/editor-helper.js";
import { activeElement } from "../test-helpers/focus-helper.js";
import { fixturesAll } from "../test-helper.js";

type DeferredXhr = XMLHttpRequest & {
  __url?: string;
  __deferredBody?: Parameters<XMLHttpRequest["send"]>[0];
};

describe("UploadFocusTest", () => {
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

  it("upload completion does not steal focus from title field", async () => {
    await page.evaluate(() => {
      const w = window as unknown as {
        __xhrQueue: DeferredXhr[];
        __flushXhrQueue(): void;
      };
      w.__xhrQueue = [];
      const OrigXHR = window.XMLHttpRequest;
      const origOpen = OrigXHR.prototype.open;
      const origSend = OrigXHR.prototype.send;

      OrigXHR.prototype.open = function (
        this: DeferredXhr,
        method: string,
        url: string,
        ...rest: [boolean, string?, string?]
      ) {
        this.__url = url;
        return origOpen.call(this, method, url, ...rest);
      } as typeof origOpen;

      OrigXHR.prototype.send = function (this: DeferredXhr, body) {
        if (this.__url && this.__url.includes("direct_uploads")) {
          this.__deferredBody = body;
          w.__xhrQueue.push(this);
          return;
        }
        return origSend.call(this, body);
      };

      w.__flushXhrQueue = function () {
        const queue = w.__xhrQueue;
        w.__xhrQueue = [];
        OrigXHR.prototype.send = origSend;
        OrigXHR.prototype.open = origOpen;
        queue.forEach((xhr) => origSend.call(xhr, xhr.__deferredBody));
      };
    });

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    const titleField = page.locator("input[aria-label='Post title']");
    await titleField.fill("Hello");
    expect(
      await titleField.evaluate((el, active) => el === active, await activeElement(page)),
      "Title should have focus before upload completes",
    ).toBe(true);

    await page.evaluate(() => (window as unknown as { __flushXhrQueue(): void }).__flushXhrQueue());

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });

    expect(
      await titleField.evaluate((el, active) => el === active, await activeElement(page)),
      "Expected title field to retain focus after upload completes",
    ).toBe(true);
  }, 60_000);

  it("typing in title field is uninterrupted by upload completion", async () => {
    await page.evaluate(() => {
      const w = window as unknown as {
        __xhrQueue: DeferredXhr[];
        __flushXhrQueue(): void;
      };
      w.__xhrQueue = [];
      const OrigXHR = window.XMLHttpRequest;
      const origOpen = OrigXHR.prototype.open;
      const origSend = OrigXHR.prototype.send;

      OrigXHR.prototype.open = function (
        this: DeferredXhr,
        method: string,
        url: string,
        ...rest: [boolean, string?, string?]
      ) {
        this.__url = url;
        return origOpen.call(this, method, url, ...rest);
      } as typeof origOpen;

      OrigXHR.prototype.send = function (this: DeferredXhr, body) {
        if (this.__url && this.__url.includes("direct_uploads")) {
          this.__deferredBody = body;
          w.__xhrQueue.push(this);
          return;
        }
        return origSend.call(this, body);
      };

      w.__flushXhrQueue = function () {
        const queue = w.__xhrQueue;
        w.__xhrQueue = [];
        OrigXHR.prototype.send = origSend;
        OrigXHR.prototype.open = origOpen;
        queue.forEach((xhr) => origSend.call(xhr, xhr.__deferredBody));
      };
    });

    await attachFile(page, new FixtureSet().fileFixture("example.png").toString(), () =>
      page.getByRole("button", { name: "Upload files" }).click(),
    );

    const titleField = page.locator("input[aria-label='Post title']");
    await titleField.fill("Hello");

    await page.evaluate(() => (window as unknown as { __flushXhrQueue(): void }).__flushXhrQueue());

    await assertImageFigureAttachment(page, { contentType: "image/png", caption: "example.png" });

    await titleField.pressSequentially(" world");

    expect(
      await titleField.inputValue(),
      "Expected to continue typing in title after upload completes",
    ).toBe("Hello world");
  }, 60_000);
});
