import { describe, expect, it } from "vitest";
import { ActionText } from "@blazetrails/actiontext";
import { Fragment } from "@blazetrails/actiontext/fragment";
import { htmlEscape } from "@blazetrails/activesupport";
import { useTestCase } from "../../test-helper.ts";
import { ApplicationController } from "../../../app/controllers/application-controller.ts";
import { Current } from "../../../app/models/current.ts";
import type { OpengraphEmbed } from "../../../lib/trails-ext/actiontext-opengraph-embeds.ts";

type Details = { href: string; url: string; filename?: string; caption?: string };
type Attachment = { attachable: OpengraphEmbed; toPartialPath(): string };

const esc = (s: string): string => String(htmlEscape(s));

async function attachmentFrom(html: string): Promise<Attachment> {
  const node = [...Fragment.wrap(html).findAll(ActionText.Attachment!.tagName)][0];
  return (await ActionText.Attachment!.fromNode(node)) as unknown as Attachment;
}

function attributeAttachmentFor({
  href,
  url,
  filename = "Title",
  caption = "Description",
}: Details) {
  return attachmentFrom(
    `<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" ` +
      `href="${href}" url="${url}" filename="${filename}" caption="${caption}"></action-text-attachment>`,
  );
}

function contentAttachmentFor({ href, url, filename = "Title", caption = "Description" }: Details) {
  const content = `<actiontext-opengraph-embed><div class="og-embed"> <div class="og-embed__content"> <div class="og-embed__title"><a href="${esc(href)}">${esc(filename)}</a></div> <div class="og-embed__description">${esc(caption)}</div> </div> <div class="og-embed__image"><img src="${esc(url)}"></div> </div></actiontext-opengraph-embed>`;
  return attachmentFrom(
    `<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" ` +
      `content="${esc(content)}"></action-text-attachment>`,
  );
}

const attachmentsFor = async (details: Details): Promise<Attachment[]> => [
  await attributeAttachmentFor(details),
  await contentAttachmentFor(details),
];

const embedsFrom = async (details: Details): Promise<OpengraphEmbed[]> =>
  (await attachmentsFor(details)).map((attachment) => attachment.attachable);

async function renderEmbeds(details: Details): Promise<string[]> {
  const rendered: string[] = [];
  for (const attachment of await attachmentsFor(details)) {
    rendered.push(
      String(
        await (ApplicationController as unknown as { render(o: object): Promise<unknown> }).render({
          partial: attachment.toPartialPath(),
          locals: { opengraph_embed: attachment },
        }),
      ),
    );
  }
  return rendered;
}

async function assertDropped(values: string[]): Promise<void> {
  for (const value of values) {
    for (const embed of await embedsFrom({ href: value, url: value })) {
      expect(embed.href, `expected ${JSON.stringify(value)} to be dropped as a link`).toBeNull();
      expect(embed.url, `expected ${JSON.stringify(value)} to be dropped as an image`).toBeNull();
    }
  }
}

describe("ActionText::Attachment::OpengraphEmbedTest", () => {
  useTestCase();

  it("keeps absolute http and https links and images", async () => {
    for (const embed of await embedsFrom({
      href: "http://example.com/page",
      url: "https://example.com/image.png",
    })) {
      expect(embed.href).toBe("http://example.com/page");
      expect(embed.url).toBe("https://example.com/image.png");
    }
  });

  it("drops a link and an image that aren't web URLs", async () => {
    await assertDropped([
      "javascript:alert(1)",
      "data:text/html,pwned",
      "vbscript:msgbox(1)",
      "//example.com/image.png",
      "/rooms/1",
      "rooms/1",
      "",
      "http://exa mple.com/ ",
      "https:/rooms/1",
      "https:rooms/1",
      "http:/rooms/1",
      "https://",
      "http://:80/rooms/1",
    ]);
  });

  it("drops a link and an image on this Campfire's own host, however it is spelled", async () => {
    await Current.set(
      { request: { host: "once.campfire.test", protocol: "http://" } },
      async () => {
        await assertDropped([
          "https://once.campfire.test/rooms/1",
          "http://once.campfire.test/rooms/1",
          "https://ONCE.Campfire.Test/rooms/1",
          "https://once.campfire.test./rooms/1",
          "https://%6fnce.campfire.test/rooms/1",
          "https://%77ww.example.com/x.png",
        ]);

        for (const embed of await embedsFrom({
          href: "https://example.com/page",
          url: "https://example.com/image.png",
        })) {
          expect(embed.href).toBe("https://example.com/page");
          expect(embed.url).toBe("https://example.com/image.png");
        }
      },
    );
  });

  it("drops a link and an image on a bare address rather than a domain name", async () => {
    await assertDropped([
      "http://127.0.0.1/rooms/1",
      "http://2130706433/rooms/1",
      "http://0177.0.0.1/rooms/1",
      "http://0x7f.0.0.1/rooms/1",
      "http://1.2.3.0xff/rooms/1",
      "http://[::1]/rooms/1",
      "http://localhost/rooms/1",
      "https://203.0.113.10/image.png",
    ]);
  });

  it("keeps an internationalized domain written in punycode", async () => {
    for (const embed of await embedsFrom({
      href: "https://xn--80aswg.xn--p1ai/page",
      url: "https://xn--80aswg.xn--p1ai/image.png",
    })) {
      expect(embed.href).toBe("https://xn--80aswg.xn--p1ai/page");
      expect(embed.url).toBe("https://xn--80aswg.xn--p1ai/image.png");
    }
  });

  it("reads the details out of content markup", async () => {
    const embed = (
      await contentAttachmentFor({
        href: "https://example.com/page",
        url: "https://example.com/image.png",
        filename: "Example title",
        caption: "Example description",
      })
    ).attachable;

    expect(embed.filename).toBe("Example title");
    expect(embed.description).toBe("Example description");
  });

  it("renders the image and the link when both are web URLs", async () => {
    for (const html of await renderEmbeds({
      href: "https://example.com/page",
      url: "https://example.com/image.png",
    })) {
      expect(html).toMatch(
        /<a rel="noreferrer" target="_blank" href="https:\/\/example\.com\/page">Title<\/a>/,
      );
      expect(html).toMatch(/<img src="https:\/\/example\.com\/image\.png"/);
    }
  });

  it("renders no image and no link when neither is a web URL", async () => {
    for (const html of await renderEmbeds({
      href: "javascript:alert(1)",
      url: "data:image/svg+xml;base64,PHN2Zy8+",
    })) {
      expect(html).not.toMatch(/javascript:/);
      expect(html).not.toMatch(/data:/);
      expect(html).not.toMatch(/<img/);
      expect(html).not.toMatch(/<a /);
      expect(html).toContain("Title");
    }
  });

  it("renders the title and the description as text", async () => {
    for (const html of await renderEmbeds({
      href: "https://example.com/page",
      url: "https://example.com/image.png",
      filename: "<b>Title</b>",
      caption: "<img src=x onerror=alert(1)>",
    })) {
      expect(html).not.toMatch(/<b>/);
      expect(html).not.toMatch(/<img src=x/);
      expect(html).toContain("&lt;b&gt;Title&lt;/b&gt;");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    }
  });
});
