import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture, mentionAttachmentFor } from "../test-helper.ts";
import { Message } from "../../app/models/message.ts";
import { Metadata } from "../../app/models/opengraph/metadata.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);
const messages = (label: string) => fixture<Message>("messages", label);

const lastMessageSelector = (inner: string): string =>
  `.message:last-of-type .message__body ${inner}`;

async function mentioneeIds(message: Message): Promise<unknown[]> {
  return (await (await message.mentionees()).toArray()).map((user) => user.id);
}

async function createMessage(attributes: Record<string, unknown>): Promise<Message> {
  return (await Message.createBang({
    room: await rooms("designers"),
    creator: await users("jz"),
    ...attributes,
  })) as Message;
}

describe("ComposerTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    page = await t.page();
    await t.signIn(page, "jz@37signals.com");
    await t.joinRoom(page, await rooms("designers"));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await t.teardown();
  });

  async function clickSendButton(): Promise<void> {
    await page.locator("#composer [data-action='composer#submit']").click();
  }

  async function assertSelector(selector: string, text: string | RegExp): Promise<void> {
    await expect.element(page.locator(selector, { hasText: text })).toBeInTheDocument();
  }

  async function assertNoMessageText(text: string): Promise<void> {
    expect(await page.locator(".message__body", { hasText: text }).count()).toBe(0);
  }

  async function waitForPersistedMessage(since: number = Date.now() - 60_000): Promise<Message> {
    let message: Message | null = null;
    for (let i = 0; i < 20; i++) {
      message = await Message.uncached(
        async () => await (await rooms("designers")).messages.ordered().last(),
      );
      if (Number(message!.created_at) > since) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return message!;
  }

  // A sent message is appended twice, by the cable broadcast and by the form's
  // turbo stream response, in either order. The second append replaces the
  // element, which closes its open menu and discards its open editor.
  async function watchForBothRenders(): Promise<() => Promise<void>> {
    await page.evaluate(`
      window.renderedTwice = new Promise((resolve) => {
        const rendered = new Map();
        new MutationObserver((records) => {
          for (const { addedNodes } of records)
            for (const node of addedNodes) {
              if (!node.dataset?.messageId) continue;
              if (rendered.has(node.id) && rendered.get(node.id) !== node) resolve();
              rendered.set(node.id, node);
            }
        }).observe(document.body, { childList: true, subtree: true });
      });
      undefined;
    `);
    return async () => {
      await page.evaluate("window.renderedTwice");
    };
  }

  async function editAndSave(message: Message, expected: string): Promise<void> {
    const scope = t.withinMessage(page, message);
    await t.revealMessageActions(scope);
    await scope.locator(".message__edit-btn").click();
    await t.assertEditEditorText(page, expected);
    await t.clickOn(scope, "Save changes");
  }

  it("enter sends the message when the toolbar is collapsed", async () => {
    await t.typeInComposer(page, "A quick reply");
    await t.pressInComposer(page, "Enter");

    await t.assertMessageText(page, "A quick reply");
    await t.assertComposerEmpty(page);
  });

  it("enter adds a newline in rich text mode and meta+enter sends", async () => {
    await t.toggleRichTextToolbar(page);

    await t.typeInComposer(page, "line one");
    await t.pressInComposer(page, "Enter");
    await t.typeInComposer(page, "line two");

    await assertNoMessageText("line one");

    await t.pressInComposer(page, "Control+Enter");

    await t.assertMessageText(page, /line one\s*line two/);
    await t.assertComposerEmpty(page);
  });

  it("an unsent message is kept as a draft while hopping between rooms", async () => {
    await t.typeInComposer(page, "Still writing this");

    await t.joinRoom(page, await rooms("hq"));
    await t.assertComposerEmpty(page);

    await t.typeInComposer(page, "And this one too");

    await t.joinRoom(page, await rooms("designers"));
    await t.assertComposerText(page, "Still writing this");

    await t.pressInComposer(page, "Enter");
    await t.assertMessageText(page, "Still writing this");

    await t.joinRoom(page, await rooms("hq"));
    await t.assertComposerText(page, "And this one too");

    await t.joinRoom(page, await rooms("designers"));
    await t.assertComposerEmpty(page);
  });

  it("markdown strikethrough survives sanitization", async () => {
    await t.typeInComposer(page, "Hello ~~Claude~~ World");
    await t.pressInComposer(page, "Enter");

    await assertSelector(lastMessageSelector("s"), "Claude");
    await t.assertMessageText(page, "Hello Claude World");
  });

  it("mentioning a user with @ inserts a mention attachment", async () => {
    await t.typeInComposer(page, "Hey @Jas");
    await t.pickMention(page, "Jason");
    await clickSendButton();

    await assertSelector(lastMessageSelector(".mention"), "Jason");

    const message = await waitForPersistedMessage();
    await (message as unknown as { richTextBody: Promise<unknown> }).richTextBody;
    expect(String((await message.body).body!.toHtml())).toContain(
      "application/vnd.campfire.mention",
    );
    expect(await mentioneeIds(message)).toEqual([(await users("jason")).id]);
  });

  it("editing a message with a mention keeps the mention", async () => {
    await t.typeInComposer(page, "Hey @Jas");
    await t.pickMention(page, "Jason");
    const waitForBothRenders = await watchForBothRenders();
    await clickSendButton();

    await assertSelector(lastMessageSelector(".mention"), "Jason");
    const message = await waitForPersistedMessage();
    await waitForBothRenders();

    await editAndSave(message, "Jason");

    await assertSelector(lastMessageSelector(".mention"), "Jason");
    await Message.uncached(async () => await message.reload());
    expect(await mentioneeIds(message)).toEqual([(await users("jason")).id]);
  });

  it("editing a legacy trix message keeps its mention and embed", async () => {
    const body = `<div>Hey ${await mentionAttachmentFor("jason")} check <action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://example.com/image.png" href="https://example.com/" filename="Example title" caption="Example description"></action-text-attachment></div>`;
    const message = await createMessage({ body, client_message_id: "legacy" });

    await t.joinRoom(page, await rooms("designers"));

    await editAndSave(message, "Jason");

    await assertSelector(lastMessageSelector(".mention"), "Jason");
    await assertSelector(
      lastMessageSelector(`.og-embed__title a[href="https://example.com/"]`),
      "Example title",
    );
    await Message.uncached(async () => await message.reload());
    expect(await mentioneeIds(message)).toEqual([(await users("jason")).id]);
  });

  it("editing a formatted trix message keeps its formatting", async () => {
    const body = `<div>Hello <strong>bold</strong> <em>italic</em> <del>gone</del> <a href="https://example.com/">link</a><br>second line</div><h1>Heading</h1><blockquote>quoted</blockquote><pre>line 1\nline 2</pre><ul><li>one</li><li>two</li></ul><ol><li>first</li></ol>`;
    const message = await createMessage({ body, client_message_id: "trix-formatted" });

    await t.joinRoom(page, await rooms("designers"));

    await editAndSave(message, "Heading");

    await assertSelector(lastMessageSelector("strong"), "bold");
    await assertSelector(lastMessageSelector("em"), "italic");
    await assertSelector(lastMessageSelector("s, del"), "gone");
    await assertSelector(lastMessageSelector(`a[href="https://example.com/"]`), "link");
    await assertSelector(lastMessageSelector("h1"), "Heading");
    await assertSelector(lastMessageSelector("blockquote"), "quoted");
    await assertSelector(lastMessageSelector("pre"), /line 1\s*line 2/);
    await assertSelector(lastMessageSelector("ul li"), "two");
    await assertSelector(lastMessageSelector("ol li"), "first");
    await t.assertMessageText(page, /Hello bold italic gone link\s*second line/);
  });

  it("editing a message whose mention was saved under Trix keeps the mention", async () => {
    const body = `<div>Hey <action-text-attachment sgid="${(await users("jason")).attachableSgid()}" content-type="application/octet-stream"></action-text-attachment></div>`;
    const message = await createMessage({ body, client_message_id: "trix-edited" });

    await t.joinRoom(page, await rooms("designers"));

    await editAndSave(message, "Jason");

    await assertSelector(lastMessageSelector(".mention"), "Jason");
    await Message.uncached(async () => await message.reload());
    expect(await mentioneeIds(message)).toEqual([(await users("jason")).id]);
  });

  it("pasting a table sends it as a table", async () => {
    await t.pasteInComposer(
      page,
      "Name Points\nJason 10",
      "<table><tr><th>Name</th><th>Points</th></tr><tr><td>Jason</td><td>10</td></tr></table>",
    );

    await expect.element(page.locator("#composer lexxy-editor table")).toBeInTheDocument();

    await clickSendButton();

    await assertSelector(lastMessageSelector("table th"), "Name");
    await assertSelector(lastMessageSelector("table td"), "10");
  });

  it("replying quotes the original message with attribution", async () => {
    const scope = t.withinMessage(page, await messages("third"));
    await t.revealMessageActions(scope);
    await scope.locator("[aria-label='Reply']").click();

    await t.assertComposerText(page, "Third time's a charm.");

    await clickSendButton();

    await assertSelector(lastMessageSelector("blockquote"), "Third time's a charm.");
    await assertSelector(lastMessageSelector("cite"), "JZ");
  });

  it("replying quotes a mention's text as text", async () => {
    const message = await (
      await rooms("designers")
    ).messages.createBang({
      creator: await users("kevin"),
      client_message_id: "reply-mention",
      body: `<div><span class="mention">&lt;em&gt;Kevin&lt;/em&gt;</span> says hi</div>`,
    });
    await t.joinRoom(page, await rooms("designers"));

    const scope = t.withinMessage(page, message);
    await t.revealMessageActions(scope);
    await scope.locator("[aria-label='Reply']").click();

    await t.assertComposerText(page, "<em>Kevin</em> says hi");
    await expect.element(page.locator("#composer lexxy-editor em")).not.toBeInTheDocument();
  });

  it("arrow up edits my last message when the composer is empty", async () => {
    await t.composerEditor(page).click();
    await t.pressInComposer(page, "ArrowUp");

    await expect.element(page.locator(".message__body-content--editing")).toBeInTheDocument();
    await t.assertEditEditorText(page, "Third time's a charm.");
  });

  it("pasting a URL unfurls an opengraph preview", async () => {
    const metadata = new Metadata({
      title: "Example Site",
      url: "https://example.com/article",
      description: "An example article",
      image: "",
    });
    vi.spyOn(Metadata, "fromUrl").mockResolvedValue(metadata);

    await t.pasteInComposer(page, "https://example.com/article");

    await expect
      .element(page.locator("#composer .og-embed__title", { hasText: "Example Site" }), {
        timeout: 10_000,
      })
      .toBeInTheDocument();

    await clickSendButton();

    await assertSelector(lastMessageSelector(".og-embed__title"), "Example Site");
  });
});
