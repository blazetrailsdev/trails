import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import type { Browser, Page } from "playwright";
import { chromium } from "playwright";
import { Handler } from "@blazetrails/rackup";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";
import type { AddressInfo } from "node:net";

export class SystemSession {
  page!: Page;
  origin!: string;
  readonly console: string[] = [];

  async visit(path: string): Promise<void> {
    await this.page.goto(new URL(path, this.origin).href);
  }
}

export function systemSession(): SystemSession {
  const session = new SystemSession();
  let browser: Browser;

  beforeAll(async () => {
    const node = (await Handler.get("node")) as typeof Handler.Node;
    const server = await node.start(Trails.application!, { Host: "127.0.0.1", Port: 0 });
    session.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    browser = await chromium.launch({
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
      executablePath: ENV["CHROME_BIN"],
    });
  });

  beforeEach(async () => {
    session.console.length = 0;
    session.page = await browser.newPage();
    session.page.setDefaultNavigationTimeout(120_000);
    session.page.on("console", (entry) => session.console.push(`${entry.type()} ${entry.text()}`));
    session.page.on("pageerror", (error) => session.console.push(`pageerror ${error.message}`));
  });

  afterEach(async () => {
    await session.page.close();
  });

  afterAll(async () => {
    await browser?.close();
    await Handler.Node?.shutdown();
  });

  return session;
}
