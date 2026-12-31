import { SystemTestCase, vite } from "@blazetrails/actionpack/system-testing";
import { expect } from "vitest";
import "./test-helper.ts";

vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");
await SystemTestCase.startApplication();

/** Writebook's `ApplicationSystemTestCase`, with `SystemTestHelper` included. */
export class ApplicationSystemTestCase extends SystemTestCase {
  declare newSessionUrl: () => string;
  declare newBookUrl: () => string;
  declare editBookUrl: (book: unknown) => string;
  declare editBookPageUrl: (book: unknown, page: unknown) => string;

  async teardown(): Promise<void> {
    Object.defineProperty(this, this.name, { value: () => {}, configurable: true });
    this.assertions = expect.getState().assertionCalls;
    await this.afterTeardown();
    if (this.failures.length > 0) throw this.failures[0];
  }

  /** Writebook's `SystemTestHelper#sign_in`. */
  async signIn(emailAddress: string, password = "secret123456"): Promise<void> {
    const page = await this.page();
    await page.goto(this.newSessionUrl());

    await page.locator("[name='email_address']").fill(emailAddress);
    await page.locator("[name='password']").fill(password);

    await page.locator("#log_in").click();
    await expect.element(page.locator("h2", { hasText: "Handbook" })).toBeInTheDocument();
  }

  /** Writebook's `SystemTestHelper#fill_house_editor`. */
  async fillHouseEditor(name: string, content: string): Promise<void> {
    const page = await this.page();
    await page.evaluate(`
      const editor = document.querySelector("[name='${name}']")
      editor.value = ${JSON.stringify(content)}
    `);
  }
}
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium", screenSize: [1400, 1400] });
