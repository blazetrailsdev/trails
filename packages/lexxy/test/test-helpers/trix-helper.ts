import type { Page } from "playwright";
import { attachFile } from "./editor-helper.js";

export async function fillTrixEditor(page: Page, { with: with_ }: { with: string }): Promise<void> {
  await page.locator("trix-editor").waitFor();
  await page.evaluate((text) => {
    const editor = (
      document.querySelector("trix-editor") as unknown as {
        editor: {
          getDocument(): { toString(): string };
          setSelectedRange(range: [number, number]): void;
          insertString(text: string): void;
        };
      }
    ).editor;
    const position = editor.getDocument().toString().trimEnd().length;
    editor.setSelectedRange([position, position]);
    editor.insertString(text);
  }, with_);
}

export async function uploadTrixFile(page: Page, path: string): Promise<void> {
  await page.locator("trix-editor").waitFor();
  await attachFile(page, path, () =>
    page.locator("button[data-trix-action='attachFiles']").click(),
  );
  await page.waitForFunction(() =>
    (
      document.querySelector("trix-editor") as unknown as {
        editor: { getDocument(): { getAttachments(): { isPending(): boolean }[] } };
      }
    ).editor
      .getDocument()
      .getAttachments()
      .every((attachment) => !attachment.isPending()),
  );
}
