import { expect } from "vitest";
import type { Page } from "playwright";
import { EditorHandler } from "./editor-handler.js";
import { normalizeHtml } from "./html-helper.js";

const DEFAULT_MAX_WAIT_TIME = 2_000;

const handlersBySelector = new WeakMap<Page, Record<string, EditorHandler>>();

export function findEditor(page: Page, selector = "lexxy-editor"): EditorHandler {
  let handlers = handlersBySelector.get(page);
  if (!handlers) handlersBySelector.set(page, (handlers = {}));
  return (handlers[selector] ??= new EditorHandler(page, selector));
}

export async function assertEditorPlainText(page: Page, value: string): Promise<void> {
  if (await waitUntil(page, async () => (await findEditor(page).plainTextValue()) === value))
    return;
  expect(await findEditor(page).plainTextValue()).toBe(value);
}

export async function assertEditorHtml(page: Page, expected: string): Promise<void> {
  if (
    await waitUntil(
      page,
      async () => normalizeHtml(await findEditor(page).value()) === normalizeHtml(expected),
    )
  )
    return;
  expect(normalizeHtml(await findEditor(page).value())).toBe(normalizeHtml(expected));
}

export async function waitUntil(
  page: Page,
  block: () => Promise<boolean>,
  { timeout = DEFAULT_MAX_WAIT_TIME }: { timeout?: number } = {},
): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await block()) return true;
    await findEditor(page).flushLexicalUpdates();
  }
  return false;
}

export async function assertImageFigureAttachment(
  page: Page,
  { contentType = "image/png", caption }: { contentType?: string; caption: string },
): Promise<void> {
  const figure = page.locator(`figure.attachment[data-content-type='${contentType}']`);
  await expect.element(figure.locator("img[src*='/trails/active_storage']")).toBeVisible();
  await expect
    .element(figure.locator(`figcaption textarea[placeholder='${caption}']`))
    .toBeVisible();
}

export async function assertMentionAttachment(
  page: Page,
  user: { name: string | null },
): Promise<void> {
  await expect
    .element(
      page.locator("action-text-attachment[content-type='application/vnd.actiontext.mention']", {
        hasText: user.name!,
      }),
    )
    .toBeVisible();
}

export async function clickOnPrompt(page: Page, name: string): Promise<void> {
  await page.locator(".lexxy-prompt-menu__item", { hasText: name }).click();
}

export async function waitForEditor(page: Page): Promise<void> {
  await page.locator("lexxy-editor[connected]").waitFor();
  if ((await page.locator("lexxy-toolbar").count()) > 0) {
    await page.locator("lexxy-toolbar[connected]").waitFor();
  }
}

export async function assertCurrentPath(page: Page, path: string): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
}

export async function attachFile(
  page: Page,
  path: string,
  block: () => Promise<void>,
): Promise<void> {
  const [fileChooser] = await Promise.all([page.waitForEvent("filechooser"), block()]);
  await fileChooser.setFiles(path);
}
