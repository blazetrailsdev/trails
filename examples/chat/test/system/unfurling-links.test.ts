import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import { PrivateNetworkGuard } from "../../lib/restricted-http/private-network-guard.ts";
import type { Room } from "../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);

/** Serves a page whose og:image URL carries a double quote, so an unescaped preview closes the src attribute early and takes the rest as attributes. */
class Website {
  private server: Server | null = null;

  async start(): Promise<void> {
    this.server = createServer((request, response) => {
      if ((request.url ?? "").startsWith("/image.png")) {
        response.writeHead(200, { "Content-Type": "image/png", Connection: "close" });
        response.end(request.method === "HEAD" ? "" : "not really a PNG");
      } else {
        response.writeHead(200, { "Content-Type": "text/html", Connection: "close" });
        response.end(this.page());
      }
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()) ?? resolve());
  }

  pageUrl(): string {
    return `http://127.0.0.1:${this.port()}/page.html`;
  }

  imageUrl(): string {
    return `http://127.0.0.1:${this.port()}/image.png?from=" style="outline:9px solid red`;
  }

  private port(): number {
    return (this.server!.address() as AddressInfo).port;
  }

  private page(): string {
    return `<html><head>
  <meta property="og:url" content="https://example.com/harmless">
  <meta property="og:title" content="A normal looking link">
  <meta property="og:description" content="Nothing to see here">
  <meta property="og:image" content='${this.imageUrl()}'>
</head><body>Hello</body></html>
`;
  }
}

describe("UnfurlingLinksTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;
  let website: Website;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    website = new Website();
    await website.start();
    vi.spyOn(PrivateNetworkGuard, "resolve").mockResolvedValue("127.0.0.1");

    page = await t.page();
    await t.signIn(page, "jz@37signals.com");
    await t.joinRoom(page, await rooms("designers"));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await website.stop();
    await t.teardown();
  });

  const previewImageAttributes = async (): Promise<Record<string, string>> =>
    (await page.evaluate(
      `Object.fromEntries(Array.from(document.querySelector("#composer lexxy-editor .og-embed__image img").attributes, attribute => [ attribute.name, attribute.value ]))`,
    )) as Record<string, string>;

  it("a quote in the opengraph image URL cannot add attributes to the preview", async () => {
    await t.pasteInComposer(page, website.pageUrl());

    await expect
      .element(
        page.locator("#composer lexxy-editor .og-embed__title", {
          hasText: "A normal looking link",
        }),
      )
      .toBeInTheDocument();

    expect((await previewImageAttributes())["src"]).toBe(website.imageUrl());
    expect(
      Object.keys(await previewImageAttributes()).filter(
        (k) => !["src", "class", "alt"].includes(k),
      ),
    ).toHaveLength(0);
  });
});
