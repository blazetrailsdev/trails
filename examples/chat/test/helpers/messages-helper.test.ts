import { describe, expect, it } from "vitest";
import { Blob } from "@blazetrails/activestorage";
import { htmlSafe } from "@blazetrails/activesupport";
import { assertNoQueriesMatch } from "@blazetrails/activerecord/testing/query-assertions";
import { Nokogiri } from "@blazetrails/nokogiri";
import { StringIO } from "@blazetrails/ruby-compat";
import {
  ChatViewTestCase,
  fileFixture,
  fixture,
  fixtureFileUpload,
  useTestCase,
} from "../test-helper.ts";
import { MessagesHelper } from "../../app/helpers/messages-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

class MessagesHelperTest extends ChatViewTestCase {
  static {
    (this as unknown as { tests(helper: unknown): void }).tests(MessagesHelper);
  }
}
type View = {
  messagePresentation(message: Message): Promise<unknown>;
  messageTag(message: Message, block: () => unknown): Promise<unknown>;
};
type Element = { get(name: string): string | null; text(): string | null };
type Fragment = {
  css(selector: string): { toA(): Element[] };
  atCss(selector: string): Element | null;
};

const fragment = (html: unknown): Fragment => Nokogiri.HTML5.fragment(String(html));

type Previewable = {
  preview(transformations: unknown): {
    processed(): Promise<unknown>;
    isProcessed(): Promise<boolean>;
  };
};

describe("MessagesHelperTest", () => {
  const tc = useTestCase(MessagesHelperTest);
  const t = () => tc();
  const messagePresentation = async (message: Message): Promise<string> =>
    String(await (t().view() as unknown as View).messagePresentation(message));

  async function createMessage(body: string): Promise<Message> {
    return (await Message.createBang({
      room: await rooms("pets"),
      body,
      client_message_id: "0015",
      creator: await users("jason"),
    })) as Message;
  }

  async function attachmentMessage(
    file: string,
    contentType: string,
    { processed }: { processed: boolean },
  ): Promise<Message> {
    const attributes = {
      creator: await users("jason"),
      client_message_id: "0015",
      attachment: fixtureFileUpload(file, contentType),
    };

    if (processed) {
      return await (await rooms("pets")).messages.createWithAttachmentBang(attributes);
    } else {
      return await (await rooms("pets")).messages.createBang(attributes);
    }
  }

  async function messageWithFileInRichText(file: string, contentType: string): Promise<Message> {
    const blob = await Blob.createAndUploadBang({
      io: new StringIO(fileFixture(file)),
      filename: file,
      contentType,
    });
    const body = `<div>Here: <action-text-attachment sgid="${(blob as unknown as { attachableSgid(): string }).attachableSgid()}"></action-text-attachment></div>`;

    return await createMessage(body);
  }

  it("message_tag renders the unrenderable message when its block raises", async () => {
    const message = await createMessage("<div>Hello</div>");

    const html = String(
      await (t().view() as unknown as View).messageTag(message, async () => {
        throw new Error("boom");
      }),
    );

    expect(html).toContain("Failed to load message content");
  });

  it("message_presentation neutralizes unsafe URI schemes in links", async () => {
    const message = await createMessage('<div><a href="javascript:alert(1)">x</a></div>');

    const presentation = await messagePresentation(message);
    expect(presentation).not.toMatch(/javascript:/);
    expect(presentation).toMatch(/<a>x<\/a>/);
  });

  it("message_presentation strips event handler attributes from allowed tags", async () => {
    const message = await createMessage('<div><a href="/x" onmouseover="alert(1)">x</a></div>');

    const presentation = await messagePresentation(message);
    expect(presentation).not.toMatch(/onmouseover/);
    expect(presentation).toMatch(/<a href="\/x">x<\/a>/);
  });

  it("message_presentation preserves safe links and formatting", async () => {
    const message = await createMessage(
      '<div><a href="https://example.com">example</a> <strong>bold</strong></div>',
    );

    const presentation = await messagePresentation(message);
    expect(presentation).toMatch(/<a href="https:\/\/example\.com"[^>]*>example<\/a>/);
    expect(presentation).toMatch(/<strong>bold<\/strong>/);
  });

  it("message_presentation links URLs and email addresses in text", async () => {
    const message = await createMessage(
      "<div>See https://example.com/a?b=1&amp;c=2, or write to me@example.com.</div>",
    );

    const links = fragment(await messagePresentation(message))
      .css("a")
      .toA();
    expect(links.map((it) => it.get("href"))).toEqual([
      "https://example.com/a?b=1&c=2",
      "mailto:me@example.com",
    ]);
    expect(links.map((it) => it.get("target"))).toEqual(["_blank", "_blank"]);
    expect(links.map((it) => it.text())).toEqual([
      "https://example.com/a?b=1&c=2",
      "me@example.com",
    ]);
  });

  it("message_presentation links an email address with an apostrophe whole", async () => {
    const message = await createMessage("<div>Write to o'brien@example.com</div>");

    const links = fragment(await messagePresentation(message))
      .css("a")
      .toA();
    expect(links.map((it) => [it.get("href"), it.text()])).toEqual([
      ["mailto:o%27brien@example.com", "o'brien@example.com"],
    ]);
  });

  it("message_presentation leaves URLs and email addresses in attribute values as they are", async () => {
    for (const attribute of ["class", "title"]) {
      for (const linkable of ["https://example.com", "www.example.com", "me@example.com"]) {
        const value = `a> ${linkable} <em>b</em> `;
        const message = await createMessage(
          `<div><span ${attribute}="${value}">c</span> https://example.org</div>`,
        );

        const presentation = fragment(await messagePresentation(message));
        expect(
          presentation
            .css(`span[${attribute}]`)
            .toA()
            .map((it) => it.get(attribute)),
          `${attribute} with ${linkable}`,
        ).toEqual([value]);
        expect(presentation.css("em").toA(), `${attribute} with ${linkable}`).toHaveLength(0);
        expect(
          presentation
            .css("a")
            .toA()
            .map((it) => it.get("href")),
          `${attribute} with ${linkable}`,
        ).toEqual(["https://example.org"]);
      }
    }
  });

  it("linking text doesn't eat a code block's leading blank line", () => {
    const linked = MessagesHelper.autoLinkText.call(
      t().view() as never,
      htmlSafe("<pre>\n\n\nfirst https://example.com</pre>") as never,
    );

    expect(fragment(linked).atCss("pre")!.text()).toBe("\nfirst https://example.com");
  });

  it("message_presentation leaves an existing link's text alone", async () => {
    const message = await createMessage(
      '<div><a href="https://example.com/">https://example.org/</a></div>',
    );

    const links = fragment(await messagePresentation(message))
      .css("a")
      .toA();
    expect(links.map((it) => [it.get("href"), it.text()])).toEqual([
      ["https://example.com/", "https://example.org/"],
    ]);
  });

  it("message_presentation shows an image's thumbnail made when it was posted", async () => {
    const presentation = await messagePresentation(
      await attachmentMessage("moon.jpg", "image/jpeg", { processed: true }),
    );

    expect(presentation).toMatch(/<img[^>]+src="[^"]*\/representations\/[^"]*moon\.jpg"/);
  });

  it("message_presentation links an image whose thumbnail wasn't made, rather than making it on view", async () => {
    const presentation = await messagePresentation(
      await attachmentMessage("moon.jpg", "image/jpeg", { processed: false }),
    );

    expect(presentation).not.toMatch(/\/representations\//);
    expect(presentation).toMatch(/<span>moon\.jpg<\/span>/);
  });

  it("message_presentation gives a video the poster made when it was posted", async () => {
    const presentation = await messagePresentation(
      await attachmentMessage("alpha-centuri.mov", "video/quicktime", { processed: true }),
    );

    expect(presentation).toMatch(/<video[^>]+poster="[^"]*\/representations\/[^"]*alpha-centuri/);
  });

  it("message_presentation shows a video whose poster wasn't made without one, rather than making it on view", async () => {
    const presentation = await messagePresentation(
      await attachmentMessage("alpha-centuri.mov", "video/quicktime", { processed: false }),
    );

    expect(presentation).toMatch(/<video[^>]+src="[^"]*alpha-centuri\.mov"/);
    expect(presentation).not.toMatch(/poster=|\/representations\//);
  });

  it("message_presentation shows a video whose frame was drawn but whose poster wasn't made without one", async () => {
    const message = await attachmentMessage("alpha-centuri.mov", "video/quicktime", {
      processed: false,
    });
    const attachment = message.attachment as unknown as Previewable;
    await attachment.preview({ format: "jpg" }).processed();
    expect(await attachment.preview("poster").isProcessed()).toBeTruthy();

    await message.reload();
    await message.attachment.load();
    await (message.attachment as unknown as { attachment: { blob: unknown } }).attachment.blob;
    const presentation = await messagePresentation(message);

    expect(presentation).toMatch(/<video[^>]+src="[^"]*alpha-centuri\.mov"/);
    expect(presentation).not.toMatch(/poster=|\/representations\//);
  });

  it("message_presentation shows an image in the rich text as a file, rather than making its preview on view", async () => {
    const message = await (
      Message as unknown as { withAttachmentDetails(): { find(id: unknown): Promise<Message> } }
    )
      .withAttachmentDetails()
      .find((await messageWithFileInRichText("moon.jpg", "image/jpeg")).id);

    let presentation: string | null = null;
    await assertNoQueriesMatch(/active_storage_variant_records/, async () => {
      presentation = await messagePresentation(message);
    });

    expect(presentation).not.toMatch(/\/representations\//);
    expect(presentation).toMatch(/<span class="attachment__name">moon\.jpg<\/span>/);
  });

  it("message_presentation shows an image in the rich text as a file even when its preview was made", async () => {
    const message = await messageWithFileInRichText("moon.jpg", "image/jpeg");
    const body = (await message.body) as unknown as {
      embeds: { first(): Promise<{ blob: unknown }> };
    };
    const blob = (await (
      await body.embeds.first()
    ).blob) as {
      variant(transformations: unknown): { processed(): Promise<unknown> };
    };
    await blob.variant({ resizeToLimit: [1024, 768] }).processed();

    const presentation = await messagePresentation(await message.reload());

    expect(presentation).not.toMatch(/\/representations\//);
    expect(presentation).toMatch(/<span class="attachment__name">moon\.jpg<\/span>/);
  });

  it("message_presentation shows a video in the rich text as a file", async () => {
    const presentation = await messagePresentation(
      await messageWithFileInRichText("alpha-centuri.mov", "video/quicktime"),
    );

    expect(presentation).not.toMatch(/\/representations\//);
    expect(presentation).toMatch(/<span class="attachment__name">alpha-centuri\.mov<\/span>/);
  });
});
