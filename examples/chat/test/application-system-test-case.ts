import { File, include } from "@blazetrails/ruby-compat";
import { TestHelper as ActiveJobTestHelper } from "@blazetrails/activejob/test-helper";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { vite } from "../../../packages/actionpack/dist/action-dispatch/system-testing/server.js";
import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { loadFixtures } from "./test-helper.ts";

vite.config.root = File.expandPath("..", import.meta.dirname);
await SystemTestCase.startApplication(
  await import("vitest"),
  await import("vite"),
  await import("playwright"),
);

/** Chat's `ApplicationSystemTestCase`, with `SystemTestHelper` and `RichTextEditorHelper`. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ApplicationSystemTestCase extends SystemTestCase {
  private namedSessions = new Map<string, Page>();

  test(): void {}

  url(path: string): string {
    return new URL(path, vite.url).href;
  }

  async setup(): Promise<void> {
    await loadFixtures();
    await (this as unknown as { beforeSetup(): Promise<unknown> }).beforeSetup();
  }

  async teardown(): Promise<void> {
    for (const page of this.namedSessions.values()) await page.context().close();
    this.namedSessions.clear();
    await this._context?.close();
    await (this as unknown as { afterTeardown(): Promise<unknown> }).afterTeardown();
  }

  /** Capybara's `using_session(name)`: a second browser, with its own cookies. */
  async usingSession<T>(name: string, block: (page: Page) => Promise<T>): Promise<T> {
    let page = this.namedSessions.get(name);
    if (!page) {
      const context = await (
        await this.page()
      )
        .context()
        .browser()!
        .newContext({
          viewport: { width: 1400, height: 1400 },
        });
      page = await context.newPage();
      this.namedSessions.set(name, page);
    }
    return await block(page);
  }

  /** Capybara's `click_on`: a link or button by id, name, value, title or text. */
  async clickOn(scope: Page | Locator, locator: string): Promise<void> {
    const q = JSON.stringify(locator);
    await scope
      .locator(
        `:is(a, button, input[type=submit], input[type=button]):is([id=${q}], [name=${q}], [value=${q}], [title=${q}])`,
      )
      .or(scope.getByRole("button", { name: locator, exact: true }))
      .or(scope.getByRole("link", { name: locator, exact: true }))
      .filter({ visible: true })
      .first()
      .click();
  }

  async signIn(page: Page, emailAddress: string, password = "secret123456"): Promise<void> {
    await page.goto(this.url("/"));

    await page.fill("[name=email_address]", emailAddress);
    await page.fill("[name=password]", password);

    await this.clickOn(page, "log_in");
    await expect.element(page.locator("a.btn", { hasText: "Designers" })).toBeInTheDocument();
  }

  async waitForCableConnection(page: Page): Promise<void> {
    await expect
      .poll(() => page.locator("turbo-cable-stream-source[connected]").count(), { timeout: 10_000 })
      .toBe(3);
  }

  async joinRoom(page: Page, room: { id: unknown }): Promise<void> {
    await page.goto(this.url(`/rooms/${room.id}`));
    await this.waitForCableConnection(page);
    await this.dismissPwaInstallPrompt(page);
  }

  async sendMessage(page: Page, message: string): Promise<void> {
    await this.fillInRichTextArea(page, "message_body", message);
    await this.clickOn(page, "send");
  }

  withinMessage(page: Page, message: { id: unknown }): Locator {
    return page.locator(`#message_${message.id}`);
  }

  async assertMessageText(
    page: Page,
    text: string | RegExp,
    { count }: { count?: number } = {},
  ): Promise<void> {
    const bodies = page.locator(".message__body", { hasText: text });
    if (count === undefined) {
      await expect.element(bodies).toBeInTheDocument();
    } else {
      await expect.poll(() => bodies.count()).toBe(count);
    }
  }

  async assertRoomRead(page: Page, room: { name: string | null }): Promise<void> {
    await expect
      .poll(() => page.locator(".rooms a:not(.unread)", { hasText: room.name! }).count(), {
        timeout: 5_000,
      })
      .toBeGreaterThan(0);
  }

  async assertRoomUnread(page: Page, room: { name: string | null }): Promise<void> {
    await expect
      .poll(() => page.locator(".rooms a.unread", { hasText: room.name! }).count(), {
        timeout: 5_000,
      })
      .toBeGreaterThan(0);
  }

  async revealMessageActions(scope: Locator): Promise<void> {
    const button = scope.locator(".message__options-btn");
    const found = await button
      .filter({ visible: true })
      .waitFor({ timeout: 2_000 })
      .then(
        () => true,
        () => false,
      );
    if (found) {
      await button.click();
    } else {
      await button.hover({ force: true });
      await button.click({ force: true });
    }
    await expect.element(scope.locator(".message__boost-btn")).toBeVisible();
  }

  async dismissPwaInstallPrompt(page: Page): Promise<void> {
    const dialog = page.locator("[data-pwa-install-target~='dialog']");
    try {
      await dialog.waitFor({ state: "visible", timeout: 5_000 });
    } catch {
      return;
    }
    await this.clickOn(page, "Close");
  }

  async fillInRichTextArea(scope: Page | Locator, id: string, value: string): Promise<void> {
    await scope.locator(`lexxy-editor#${id}`).evaluate((el, v) => {
      (el as unknown as { value: string }).value = v;
    }, value);
  }

  composerEditor(page: Page): Locator {
    return page.locator("#composer lexxy-editor .lexxy-editor__content");
  }

  async typeInComposer(page: Page, text: string): Promise<void> {
    await this.composerEditor(page).click();
    await this.composerEditor(page).pressSequentially(text);
  }

  async pressInComposer(page: Page, ...keys: string[]): Promise<void> {
    for (const key of keys) await this.composerEditor(page).press(key);
  }

  async toggleRichTextToolbar(page: Page): Promise<void> {
    await page.evaluate("document.querySelector('#composer .composer__rich-text-btn').click()");
  }

  async pickMention(page: Page, name: string): Promise<void> {
    await expect
      .element(
        page
          .locator(".lexxy-prompt-menu__item", { hasText: new RegExp(RegExp.escape(name)) })
          .filter({ visible: true })
          .first(),
      )
      .toBeVisible();
    await this.composerEditor(page).press("Tab");
  }

  async pasteInComposer(page: Page, text: string, html: string | null = null): Promise<void> {
    await this.composerEditor(page).click();
    await page.evaluate(
      ([text, html]) => {
        const browser = globalThis as unknown as {
          document: { querySelector(s: string): { dispatchEvent(e: unknown): void } };
          ClipboardEvent: new (
            type: string,
            init: object,
          ) => {
            clipboardData: { setData(type: string, value: string): void } | null;
          };
          DataTransfer: new () => unknown;
        };
        const content = browser.document.querySelector(
          "#composer lexxy-editor .lexxy-editor__content",
        );
        const event = new browser.ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: new browser.DataTransfer(),
        });
        event.clipboardData!.setData("text/plain", text);
        if (html) event.clipboardData!.setData("text/html", html);
        content.dispatchEvent(event);
      },
      [text, html] as const,
    );
  }

  async assertComposerText(page: Page, text: string): Promise<void> {
    await expect.element(this.composerEditor(page)).toHaveTextContent(text);
  }

  async assertComposerEmpty(page: Page): Promise<void> {
    await expect
      .poll(async () => ((await this.composerEditor(page).textContent()) ?? "").trim())
      .toBe("");
  }

  async assertEditEditorText(page: Page, text: string): Promise<void> {
    await expect
      .element(page.locator(".message__body-content--editing lexxy-editor", { hasText: text }))
      .toBeInTheDocument();
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface ApplicationSystemTestCase extends InstanceType<typeof ActiveJobTestHelper> {}
include(ApplicationSystemTestCase, ActiveJobTestHelper);
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium", screenSize: [1400, 1400] });
