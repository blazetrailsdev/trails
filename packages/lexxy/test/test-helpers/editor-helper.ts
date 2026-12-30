import { expect } from "vitest";
import type { Locator, Page } from "playwright";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Timeout } from "@blazetrails/ruby-compat";
import { EditorHandler } from "./editor-handler.js";
import { normalizeHtml } from "./html-helper.js";

export const DEFAULT_MAX_WAIT_TIME = 2;

const handlersBySelector = new WeakMap<Page, Record<string, EditorHandler>>();

export function findEditor(page: Page, selector = "lexxy-editor"): EditorHandler {
  let handlers = handlersBySelector.get(page);
  if (!handlers) handlersBySelector.set(page, (handlers = {}));
  return (handlers[selector] ??= new EditorHandler(page, selector));
}

export async function assertEditorPlainText(page: Page, value: string): Promise<void> {
  try {
    await waitUntil(page, async () => (await findEditor(page).plainTextValue()) === value);
  } catch (error) {
    if (!(error instanceof Timeout.Error)) throw error;
  }
  expect(await findEditor(page).plainTextValue()).toBe(value);
}

export type EditorHtml = ReturnType<typeof Nokogiri.HTML5.fragment>;

export async function assertEditorHtml(
  page: Page,
  expected: string | null | ((html: EditorHtml) => unknown) = null,
  block?: (html: EditorHtml) => unknown,
): Promise<void> {
  if (typeof expected === "function") [expected, block] = [null, expected];
  try {
    if (block) {
      await block(Nokogiri.HTML5.fragment(await findEditor(page).value()));
      return;
    } else {
      await waitUntil(
        page,
        async () => normalizeHtml(await findEditor(page).value()) === normalizeHtml(expected!),
      );
    }
  } catch (error) {
    if (!(error instanceof Timeout.Error)) throw error;
  }
  expect(normalizeHtml(await findEditor(page).value())).toBe(normalizeHtml(expected!));
}

export async function waitUntil(
  page: Page,
  block: () => Promise<boolean>,
  { timeout = DEFAULT_MAX_WAIT_TIME }: { timeout?: number } = {},
): Promise<void> {
  let expired = false;
  try {
    await Timeout.timeout(timeout, null, null, async () => {
      while (!expired && !(await block())) await findEditor(page).flushLexicalUpdates();
    });
  } finally {
    expired = true;
  }
}

export async function assertFigureAttachment(
  page: Page,
  { contentType }: { contentType: string },
  block?: (figure: Locator) => Promise<void>,
): Promise<void> {
  const figure = page.locator(`figure.attachment[data-content-type='${contentType}']`);
  await figure.waitFor();
  if (block) await block(figure);
}

export async function assertImageFigureAttachment(
  page: Page,
  { contentType = "image/png", caption }: { contentType?: string; caption: string },
): Promise<void> {
  await assertFigureAttachment(page, { contentType }, async (figure) => {
    await expect
      .poll(
        () =>
          figure.locator("img[src*='/trails/active_storage']").filter({ visible: true }).count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          figure
            .locator(`figcaption textarea[placeholder='${caption}']`)
            .filter({ visible: true })
            .count(),
        { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
      )
      .toBeGreaterThan(0);
  });
}

export async function assertNoAttachment(
  page: Page,
  { contentType }: { contentType: string },
): Promise<void> {
  await expect
    .poll(
      () =>
        page
          .locator(`figure.attachment[data-content-type='${contentType}']`)
          .filter({ visible: true })
          .count(),
      { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
    )
    .toBe(0);
}

export async function assertMentionAttachment(
  page: Page,
  user: { name: string | null },
): Promise<void> {
  await expect
    .poll(
      () =>
        page
          .locator("action-text-attachment[content-type='application/vnd.actiontext.mention']")
          .filter({ visible: true })
          .first()
          .innerText({ timeout: DEFAULT_MAX_WAIT_TIME * 1000 }),
      { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
    )
    .toContain(user.name!);
}

export async function assertNoMentionAttachments(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page
          .locator("action-text-attachment[content-type='application/vnd.actiontext.mention']")
          .filter({ visible: true })
          .count(),
      { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
    )
    .toBe(0);
}

export async function clickOnPrompt(page: Page, name: string): Promise<void> {
  await page.locator(".lexxy-prompt-menu__item", { hasText: name }).click();
}

export async function waitForEditor(page: Page): Promise<void> {
  await expect(page.locator("lexxy-editor[connected]").waitFor()).resolves.toBeUndefined();
  if (await hasCss(page, "lexxy-toolbar")) await page.locator("lexxy-toolbar[connected]").waitFor();
}

export async function assertTableStructure(
  page: Page | Locator,
  cols: number,
  rows: number,
): Promise<void> {
  await expect
    .poll(() => page.locator("tr").filter({ visible: true }).count(), {
      timeout: DEFAULT_MAX_WAIT_TIME * 1000,
    })
    .toBe(rows);
  await expect
    .poll(
      () =>
        page
          .locator("tr")
          .filter({ visible: true })
          .first()
          .locator("td, th")
          .filter({ visible: true })
          .count(),
      { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
    )
    .toBe(cols);
}

export async function assertCurrentPath(page: Page, path: string): Promise<void> {
  await expect
    .poll(
      () => {
        const url = new URL(page.url());
        return url.pathname + url.search;
      },
      { timeout: DEFAULT_MAX_WAIT_TIME * 1000 },
    )
    .toBe(path);
}

async function hasCss(page: Page, selector: string): Promise<boolean> {
  try {
    await page
      .locator(selector)
      .first()
      .waitFor({ state: "visible", timeout: DEFAULT_MAX_WAIT_TIME * 1000 });
    return true;
  } catch {
    return false;
  }
}

export async function attachFile(
  page: Page,
  path: string | string[],
  block: () => Promise<void>,
): Promise<void> {
  const [fileChooser] = await Promise.all([page.waitForEvent("filechooser"), block()]);
  await fileChooser.setFiles(path);
}
