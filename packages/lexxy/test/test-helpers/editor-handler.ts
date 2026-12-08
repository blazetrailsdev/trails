import type { Locator, Page } from "playwright";

const KEYS: Record<string, string> = {
  ":enter": "Enter",
  ":backspace": "Backspace",
  ":tab": "Tab",
  ":arrow_left": "ArrowLeft",
  ":arrow_right": "ArrowRight",
  ":arrow_up": "ArrowUp",
  ":arrow_down": "ArrowDown",
  ":left": "ArrowLeft",
  ":right": "ArrowRight",
  ":up": "ArrowUp",
  ":down": "ArrowDown",
  ":end": "End",
  ":home": "Home",
  ":delete": "Delete",
  ":escape": "Escape",
  ":space": "Space",
};

export class EditorHandler {
  readonly page: Page;
  readonly selector: string;
  /** @internal */
  private firstInteractionSimulated = false;

  constructor(page: Page, selector: string) {
    this.page = page;
    this.selector = selector;
  }

  value(): Promise<string> {
    return this.editorElement().evaluate((el) => (el as unknown as { value: string }).value);
  }

  async setValue(value: string): Promise<void> {
    await this.editorElement().evaluate((el, v) => {
      (el as unknown as { value: string }).value = v;
    }, value);
  }

  plainTextValue(): Promise<string> {
    return this.editorElement().evaluate((el) => el.toString());
  }

  async isEmpty(): Promise<boolean> {
    return await this.editorElement().evaluate(
      (el) => (el as unknown as { isEmpty: boolean }).isEmpty,
    );
  }

  async isBlank(): Promise<boolean> {
    return await this.editorElement().evaluate(
      (el) => (el as unknown as { isBlank: boolean }).isBlank,
    );
  }

  hasNodeSelection(): Promise<boolean> {
    return this.editorElement().evaluate(
      (el) =>
        (el as unknown as { selection: { hasNodeSelection: boolean } }).selection.hasNodeSelection,
    );
  }

  isOpenPrompt(): Promise<boolean> {
    return this.editorElement().evaluate(
      (el) => (el as unknown as { hasOpenPrompt: boolean }).hasOpenPrompt,
    );
  }

  async click(): Promise<void> {
    await this.contentElement().click();
  }

  async send(...keys: string[]): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.contentElement().evaluate((el) => {
      if (document.activeElement === el) return;
      (el as HTMLElement).focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    });
    for (const key of keys) {
      if (Object.hasOwn(KEYS, key)) await this.contentElement().press(KEYS[key]);
      else await this.contentElement().pressSequentially(key);
    }
  }

  async sendKey(key: string, { ctrl = false }: { ctrl?: boolean } = {}): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.contentElement().evaluate(
      (el, [key, ctrl]) => {
        el.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key, ctrlKey: ctrl }),
        );
      },
      [key, ctrl] as [string, boolean],
    );
  }

  async sendTab({ shift = false }: { shift?: boolean } = {}): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.contentElement().evaluate((el, shiftKey) => {
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key: "Tab",
          code: "Tab",
          keyCode: 9,
          shiftKey,
        }),
      );
    }, shift);
  }

  async select(text: string): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.editorElement().evaluate((editable, text) => {
      const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const idx = node.nodeValue!.indexOf(text);
        if (idx !== -1) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + text.length);
          const sel = window.getSelection()!;
          sel.removeAllRanges();
          sel.addRange(range);
          break;
        }
      }
    }, text);
  }

  async placeCursorAtEnd(): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.page.evaluate(() => {
      const lexxy = document.querySelector("lexxy-editor") as unknown as {
        selection: { placeCursorAtTheEnd(): void };
      };
      lexxy.selection.placeCursorAtTheEnd();
    });
    await this.flushLexicalUpdates();
  }

  async flushLexicalUpdates(): Promise<void> {
    await this.page.evaluate(
      () =>
        new Promise<void>((done) => {
          const editor = (
            document.querySelector("lexxy-editor") as unknown as {
              editor: { update(fn: () => null, opts: { onUpdate: () => void }): void };
            }
          ).editor;
          editor.update(() => null, { onUpdate: () => requestAnimationFrame(() => done()) });
        }),
    );
  }

  async selectAll(): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.contentElement().evaluate((editable) => {
      const range = document.createRange();
      range.selectNodeContents(editable);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    });
  }

  async focus(): Promise<void> {
    await this.editorElement().evaluate((el) => (el as HTMLElement).focus());
  }

  async paste(text: string, { html = null }: { html?: string | null } = {}): Promise<void> {
    await this.simulateFirstInteractionIfNeeded();
    await this.contentElement().evaluate(
      (el, [text, html]) => {
        const pasteEvent = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: new DataTransfer(),
        });
        pasteEvent.clipboardData!.setData("text/plain", text);
        if (html != null) pasteEvent.clipboardData!.setData("text/html", html);
        el.dispatchEvent(pasteEvent);
      },
      [text, html] as [string, string | null],
    );
  }

  async withinContents(block: (contents: Locator) => Promise<void>): Promise<void> {
    await block(this.contentElement());
  }

  async toggleCommand(command: string, toolbarSelector = "lexxy-toolbar"): Promise<void> {
    const button = this.page.locator(`${toolbarSelector} [data-command="${command}"]`);
    await button.waitFor({ state: "attached" });
    if (await button.evaluate((el) => el.matches(".lexxy-editor__toolbar-overflow-menu *"))) {
      await this.page
        .locator(`${toolbarSelector} .lexxy-editor__toolbar-overflow [data-dropdown-trigger]`)
        .click();
    }
    await button.click();
  }

  innerHtml(): Promise<string> {
    return this.contentElement().innerHTML();
  }

  contentElement(): Locator {
    return this.editorElement().locator(".lexxy-editor__content");
  }

  /** @internal */
  private editorElement(): Locator {
    return this.page.locator(this.selector);
  }

  /** @internal */
  private async simulateFirstInteractionIfNeeded(): Promise<void> {
    if (!(this.firstInteractionSimulated || (await this.isContentElementActive()))) {
      await this.contentElement().click();
      this.firstInteractionSimulated = true;
    }
  }

  /** @internal */
  private async isContentElementActive(): Promise<boolean> {
    const activeElement = await this.activeElement();
    return this.contentElement().evaluate((el, active) => el === active, activeElement);
  }

  /** @internal */
  private activeElement() {
    return this.page.evaluateHandle(() => document.activeElement);
  }
}
