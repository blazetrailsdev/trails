import { afterEach, beforeEach, expect } from "vitest";
import type { Page } from "playwright";
import { ActionMailer } from "@blazetrails/actionmailer";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { Nokogiri } from "@blazetrails/nokogiri";
import { File } from "@blazetrails/ruby-compat/file";
import { teardownSystemTest } from "../../actionpack/test/support/teardown-system-test.js";
import { vite } from "../../actionpack/lib/action-dispatch/system-testing/server.js";
import "../../activerecord/test/support/test-setup-worker-db.js";
import "../../activerecord/test/support/test-setup-dy.js";
import "../../activerecord/test/cases/helper.js";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";
import "./trails-helper.js";

vite.config.root = File.expandPath("dummy", import.meta.dirname);
vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");
await SystemTestCase.startApplication();

export class ApplicationSystemTestCase extends SystemTestCase {}
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium" });

export type Message = (typeof ActionMailer.Base.deliveries)[number];

export class Session {
  page!: Page;
  statusCode: number | undefined;

  async visit(path: string): Promise<void> {
    const { pathname, search } = new URL(path, vite.url);
    const response = await this.page.goto(new URL(pathname + search, vite.url).href);
    this.statusCode = response?.status();
  }

  async fillIn(label: string, { with: value }: { with: string }): Promise<void> {
    await this.page.getByLabel(label, { exact: true }).fill(value);
  }

  async clickButton(name: string): Promise<void> {
    await Promise.all([
      this.page.waitForEvent("load"),
      this.page.getByRole("button", { name, exact: true }).click(),
    ]);
  }

  get currentPath(): string {
    return new URL(this.page.url()).pathname;
  }

  async body(): Promise<string | null> {
    return await this.page.locator("body").textContent();
  }
}

export async function assertCss(
  { page }: Session,
  selector: string,
  { text }: { text: string },
): Promise<void> {
  await expect.element(page.locator(selector, { hasText: text }).first()).toBeVisible();
}

export async function assertText({ page }: Session, text: string): Promise<void> {
  await expect.element(page.locator("body")).toHaveTextContent(text);
}

export function mailTo(email: string): Message {
  return ActionMailer.Base.deliveries.find((x) => (x.to() as string[]).includes(email))!;
}

export function magicLinkIn(mail: Message): string {
  const html = Nokogiri.HTML5.parse(String(mail.body().decoded()));
  return html.css("a").at(0)!.values()[0];
}

export function systemSession(): Session {
  const session = new Session();
  let t: ApplicationSystemTestCase;

  fixtures({});

  beforeEach(async () => {
    ActionMailer.Base.deliveries.length = 0;
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    session.page = await t.page();
  });

  afterEach((context) => teardownSystemTest(t, context));

  return session;
}
