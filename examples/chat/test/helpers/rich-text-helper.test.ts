import { describe, expect, it } from "vitest";
import type { RichText } from "@blazetrails/actiontext/rich-text";
import { Nokogiri } from "@blazetrails/nokogiri";
import { ChatViewTestCase, fixture, useTestCase } from "../test-helper.ts";
import { RichTextHelper } from "../../app/helpers/rich-text-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

class RichTextHelperTest extends ChatViewTestCase {
  static {
    (this as unknown as { tests(helper: unknown): void }).tests(RichTextHelper);
  }
}
type View = { editableBody(message: Message): Promise<RichText> };
type Element = { get(name: string): string | null; text(): string | null };
type Fragment = { atCss(selector: string): Element | null };

const htmlFragment = (html: unknown): Fragment => Nokogiri.HTML5.fragment(String(html));

async function createMessage(body: string, clientMessageId: string): Promise<Message> {
  return (await Message.createBang({
    room: await rooms("pets"),
    body,
    client_message_id: clientMessageId,
    creator: await users("jason"),
  })) as Message;
}

const htmlEscape = (s: string): string =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

describe("RichTextHelperTest", () => {
  const tc = useTestCase(RichTextHelperTest);
  const t = () => tc();

  async function firstAttachment(message: Message): Promise<Element> {
    const body = (await (t().view() as unknown as View).editableBody(message)).body as unknown as {
      fragment: { findAll(selector: string): Iterable<Element> };
    };
    return [...body.fragment.findAll("action-text-attachment")][0];
  }

  it("editable_body renders legacy opengraph embeds into the content attribute", async () => {
    const body = `<div>https://example.com/ <action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://example.com/image.png" href="https://example.com/" filename="Example title" caption="Example description"></action-text-attachment></div>`;
    const message = await createMessage(body, "0017");

    const node = await firstAttachment(message);
    const content = htmlFragment(node.get("content"));

    expect(content.atCss(".og-embed__title a")!.text()!.trim()).toBe("Example title");
    expect(content.atCss(".og-embed__title a")!.get("href")).toBe("https://example.com/");
    expect(content.atCss(".og-embed__description")!.text()!.trim()).toBe("Example description");
    expect(content.atCss(".og-embed__image img")!.get("src")).toBe("https://example.com/image.png");
  });

  it("editable_body rebuilds a hand-written embed from its validated details", async () => {
    const content =
      '<actiontext-opengraph-embed data-controller="pwn" data-action="click->pwn#run"> <div class="og-embed"><div class="og-embed__title"><a href="/rooms/1">Free cookies</a></div> <div class="og-embed__image"><img src="/rooms/1/avatar" data-action="load->pwn#run"></div></div> </actiontext-opengraph-embed>';
    const body = `<p><action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://example.com/image.png" content="${htmlEscape(content)}"></action-text-attachment></p>`;
    const message = await createMessage(body, "0019");

    const node = await firstAttachment(message);
    const rebuilt = htmlFragment(node.get("content"));

    expect(rebuilt.atCss(".og-embed__title")!.text()!.trim()).toBe("Free cookies");
    expect(node.get("content")).not.toMatch(/rooms\/1/);
    expect(node.get("content")).not.toMatch(/data-/);
    expect(rebuilt.atCss("a")).toBeNull();
    expect(rebuilt.atCss("img")).toBeNull();
  });

  it("editable_body restores the content type of a mention edited under Trix", async () => {
    const body = `<div>Hey <action-text-attachment sgid="${(await users("david")).attachableSgid()}" content-type="application/octet-stream"></action-text-attachment></div>`;
    const message = await createMessage(body, "0020");

    const node = await firstAttachment(message);

    expect(node.get("content-type")).toBe("application/vnd.campfire.mention");
    expect(node.get("content")).toMatch("David");
  });

  it("editable_body leaves bodies without attachments unchanged", async () => {
    const message = await createMessage("<p>Plain text</p>", "0018");

    expect(
      String((await (t().view() as unknown as View).editableBody(message)).body!.toHtml()),
    ).toEqual(String((await message.body).body!.toHtml()));
  });
});
