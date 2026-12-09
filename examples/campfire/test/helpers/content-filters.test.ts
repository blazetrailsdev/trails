import { describe, expect, it } from "vitest";
import { Content } from "@blazetrails/actiontext";
import { ContentHelper } from "@blazetrails/actiontext/app/helpers/action-text/content-helper";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import {
  CampfireViewTestCase,
  fixture,
  mentionAttachmentFor,
  useTestCase,
} from "../test-helper.ts";
import { ContentFilters } from "../../app/helpers/content-filters.ts";
import { MessagesHelper } from "../../app/helpers/messages-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

class ContentFiltersTest extends CampfireViewTestCase {
  static {
    (this as unknown as { tests(helper: unknown): void }).tests(MessagesHelper);
  }
}
type View = { messagePresentation(message: Message): Promise<unknown> };
type T = ContentFiltersTest & {
  assertDomEqual(expected: unknown, actual: unknown): void;
};

async function createMessage(body: string, clientMessageId: string | null = "0015") {
  return (await Message.createBang({
    room: await rooms("pets"),
    body,
    ...(clientMessageId == null ? {} : { client_message_id: clientMessageId }),
    creator: await users("jason"),
  })) as Message;
}

const bodyOf = async (message: Message): Promise<Content> =>
  (await message.body).body as unknown as Content;
const filter = async (message: Message): Promise<Content> =>
  await ContentFilters.TextMessagePresentationFilters.apply(await bodyOf(message));
const html = (content: Content): string => String(content.toHtml());

function unfurledMessageBodyForBasecamp(text: string): string {
  return `<div>${text}${unfurledLinkTrixAttachmentForBasecamp()}</div>`;
}

function unfurledLinkTrixAttachmentForBasecamp(): string {
  return `<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://basecamp.com/assets/general/opengraph.png" href="https://basecamp.com/" filename="Project management software, online collaboration" caption="Trusted by millions, Basecamp puts everything you need to get work done in one place. It’s the calm, organized way to manage projects, work with clients, and communicate company-wide." content="<actiontext-opengraph-embed>
      <div class=&quot;og-embed&quot;>
        <div class=&quot;og-embed__content&quot;>
          <div class=&quot;og-embed__title&quot;>Project management software, online collaboration</div>
          <div class=&quot;og-embed__description&quot;>Trusted by millions, Basecamp puts everything you need to get work done in one place. It’s the calm, organized way to manage projects, work with clients, and communicate company-wide.</div>
        </div>
        <div class=&quot;og-embed__image&quot;>
          <img src=&quot;https://basecamp.com/assets/general/opengraph.png&quot; class=&quot;image&quot; alt=&quot;&quot; />
        </div>
      </div>
    </actiontext-opengraph-embed>"></action-text-attachment>
`;
}

function unfurledMessageBodyForTwitter(text: string): string {
  return `<div>${text}${unfurledLinkTrixAttachmentForTwitter()}</div>`;
}

function unfurledLinkTrixAttachmentForTwitter(): string {
  return `<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://pbs.twimg.com/ext_tw_video_thumb/1752476502791503873/pu/img/WEAqUgarUxWjPNHD.jpg" href="https://twitter.com/dhh/status/1752476663303323939" filename="DHH (@dhh)" caption="We're playing with adding easy extension points to ONCE/Campfire. Here's one experiment for allowing any type of CSS to be easily added." content="&lt;actiontext-opengraph-embed&gt;
      &lt;div class=&quot;og-embed&quot;&gt;
        &lt;div class=&quot;og-embed__content&quot;&gt;
          &lt;div class=&quot;og-embed__title&quot;&gt;DHH (@dhh)&lt;/div&gt;
          &lt;div class=&quot;og-embed__description&quot;&gt;We're playing with adding easy extension points to ONCE/Campfire. Here's one experiment for allowing any type of CSS to be easily added.&lt;/div&gt;
        &lt;/div&gt;
        &lt;div class=&quot;og-embed__image&quot;&gt;
          &lt;img src=&quot;https://pbs.twimg.com/ext_tw_video_thumb/1752476502791503873/pu/img/WEAqUgarUxWjPNHD.jpg&quot; class=&quot;image&quot; alt=&quot;&quot; /&gt;
        &lt;/div&gt;
      &lt;/div&gt;
    &lt;/actiontext-opengraph-embed&gt;"><figure class="attachment attachment--content attachment--og">
  
    <div class="og-embed gap">
      <div class="og-embed__content">
        <div class="og-embed__title">
          <a href="https://twitter.com/dhh/status/1752476663303323939">DHH (@dhh)</a>
        </div>
        <div class="og-embed__description">We're playing with adding easy extension points to ONCE/Campfire. Here's one experiment for allowing any type of CSS to be easily added.</div>
      </div>
        <div class="og-embed__image">
          <img src="https://pbs.twimg.com/ext_tw_video_thumb/1752476502791503873/pu/img/WEAqUgarUxWjPNHD.jpg" class="image center" alt="">
        </div>
    </div>
  
</figure></action-text-attachment>
`;
}

describe("ContentFiltersTest", () => {
  const tc = useTestCase(ContentFiltersTest);
  const t = () => tc() as T;
  const messagePresentation = async (message: Message): Promise<string> =>
    String(await (t().view() as unknown as View).messagePresentation(message));

  it("entire message contains an unfurled URL", async () => {
    const text = "https://basecamp.com/";
    const message = await createMessage(unfurledMessageBodyForBasecamp(text));

    const filtered = await filter(message);
    expect(html(filtered)).not.toEqual(html(await bodyOf(message)));
    expect(html(filtered)).toMatch(/<div><action-text-attachment/);
  });

  it("entire message contains an unfurled URL in a lexxy body", async () => {
    const text = "https://basecamp.com/";
    const body = `<p><a href="${text}">${text}</a></p>${unfurledLinkTrixAttachmentForBasecamp()}`;
    const message = await createMessage(body);

    const filtered = await filter(message);
    expect(html(filtered)).not.toMatch(/>\s*https:\/\/basecamp\.com\/\s*<\/a>/);
    expect(html(filtered)).toMatch(/<action-text-attachment/);
  });

  it("message includes additional text besides an unfurled URL", async () => {
    const text = "Hello https://basecamp.com/";
    const message = await createMessage(unfurledMessageBodyForBasecamp(text));

    const filtered = await filter(message);
    expect(html(filtered)).toEqual(html(await bodyOf(message)));
    expect(html(filtered)).toMatch(/<div>Hello https:\/\/basecamp\.com\/<action-text-attachment/);
  });

  it("unfurled tweet with an avatar image gets the twitter avatar treatment", async () => {
    const body = `<div>https://twitter.com/37signals/status/1750290547908952568<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://pbs.twimg.com/profile_images/1671940407633010689/9P5gi6LF_200x200.jpg" href="https://twitter.com/37signals/status/1750290547908952568" filename="37signals (@37signals)" caption="We're back up on all apps, everyone."></action-text-attachment></div>`;
    const message = await createMessage(body);

    expect(await messagePresentation(message)).toMatch(/og-embed--twitter-avatar/);
  });

  it("unfurled tweet with an avatar image in a lexxy body gets the twitter avatar treatment", async () => {
    const content = `<actiontext-opengraph-embed><div class="og-embed gap"><div class="og-embed__content"><div class="og-embed__title"><a href="https://twitter.com/x/status/1">Tweet</a></div><div class="og-embed__description">desc</div></div><div class="og-embed__image"><img src="https://pbs.twimg.com/profile_images/x.jpg" class="image center" alt="" /></div></div></actiontext-opengraph-embed>`;
    const body = `<p><a href="https://twitter.com/x/status/1">https://twitter.com/x/status/1</a></p><action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" content="${CGI.escapeHTML(content)}"></action-text-attachment>`;
    const message = await createMessage(body);

    expect(await messagePresentation(message)).toMatch(/og-embed--twitter-avatar/);
  });

  it("unfurled tweet with a content image is not styled as an avatar", async () => {
    const body = `<div>https://twitter.com/dhh/status/1748445489648050505<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" url="https://pbs.twimg.com/media/GEO5l04bsAA9f6H.jpg" href="https://twitter.com/dhh/status/1748445489648050505" filename="DHH (@dhh)" caption="We pay homage to the glorious MIT License!"></action-text-attachment></div>`;
    const message = await createMessage(body);

    expect(await messagePresentation(message)).not.toMatch(/og-embed--twitter-avatar/);
  });

  it("entire message contains an unfurled URL from x.com but unfurls to twitter.com", async () => {
    const text = "https://x.com/dhh/status/1752476663303323939";
    const message = await createMessage(unfurledMessageBodyForTwitter(text));

    const filtered = await filter(message);
    expect(html(filtered)).not.toEqual(html(await bodyOf(message)));
    expect(html(filtered)).toMatch(/<div><action-text-attachment/);
  });

  it("entire message contains an unfurled URL from x.com with query params", async () => {
    const text = "https://x.com/dhh/status/1752476663303323939?s=20";
    const message = await createMessage(unfurledMessageBodyForTwitter(text));

    const filtered = await filter(message);
    expect(html(filtered)).not.toEqual(html(await bodyOf(message)));
    expect(html(filtered)).toMatch(/<div><action-text-attachment/);
  });

  it("message keeps strikethrough, underline and code block formatting", async () => {
    const body = `<p>Hello <s>struck</s> <u>under</u> <mark>marked</mark></p><pre data-language="ruby">def x<br>end</pre>`;
    const message = await createMessage(body, "0016");

    const presented = await messagePresentation(message);
    expect(presented).toMatch(/<s>struck<\/s>/);
    expect(presented).toMatch(/<u>under<\/u>/);
    expect(presented).toMatch(/<mark>marked<\/mark>/);
    expect(presented).toMatch(/<pre data-language="ruby">/);
  });

  it("message contains a forbidden tag", async () => {
    const exploitImageTag =
      'Hello <img src="https://ssecurityrise.com/tests/billionlaughs-cache.svg">World';
    const message = await createMessage(exploitImageTag);

    expect(html(await filter(message))).toEqual("Hello World");
  });

  it("message with a link using an unsafe URI scheme", async () => {
    const message = await createMessage('<div><a href="javascript:alert(1)">x</a></div>');

    const filtered = html(await filter(message));
    expect(filtered).not.toMatch(/javascript:/);
    expect(filtered).toMatch(/<a>x<\/a>/);
  });

  it("message with an event handler attribute on an allowed tag", async () => {
    const message = await createMessage(
      '<div><a href="/x" onmouseover="alert(1)">x</a> <span onclick="alert(2)">y</span></div>',
    );

    const filtered = html(await filter(message));
    expect(filtered).not.toMatch(/onmouseover/);
    expect(filtered).not.toMatch(/onclick/);
    expect(filtered).toMatch(/<a href="\/x">x<\/a>/);
    expect(filtered).toMatch(/<span>y<\/span>/);
  });

  it("message with a data URI link", async () => {
    const message = await createMessage('<div><a href="data:text/html,pwned">x</a></div>');

    const filtered = html(await filter(message));
    expect(filtered).not.toMatch(/data:/);
    expect(filtered).toMatch(/<a>x<\/a>/);
  });

  it("message with a safe link and formatting is preserved", async () => {
    const body =
      '<div><a href="https://example.com">example</a> <strong>bold</strong> <code>code</code><ul><li>one</li><li>two</li></ul></div>';
    const message = await createMessage(body);

    const filtered = html(await filter(message));
    expect(filtered).toMatch(/<a href="https:\/\/example\.com">example<\/a>/);
    expect(filtered).toMatch(/<strong>bold<\/strong>/);
    expect(filtered).toMatch(/<code>code<\/code>/);
    expect(filtered).toMatch(/<ul>\s*<li>one<\/li>\s*<li>two<\/li>\s*<\/ul>/);
  });

  it("SanitizeAttributes uses an isolated sanitizer rather than the shared ActionText instance", async () => {
    const instance = new ContentFilters.SanitizeAttributes(await Content.new("<div>x</div>"));
    const sanitizer = () => (instance as unknown as { sanitizer(): object }).sanitizer();

    const isolated = sanitizer();
    expect(
      isolated,
      "must not reuse the process-wide ActionText sanitizer, whose permit scrubber is mutated per call",
    ).not.toBe(ContentHelper.sanitizer);
    expect(
      sanitizer(),
      "each call must build a fresh sanitizer so concurrent requests never share scrubber state",
    ).not.toBe(isolated);
    expect(isolated).toBeInstanceOf(
      (ContentHelper.sanitizer as object).constructor as new () => object,
    );
  });

  it("SanitizeAttributes neutralizes unsafe input and preserves benign content on its isolated sanitizer", async () => {
    const body = `<div><a href="javascript:alert(1)" onclick="x()">link</a> <a href="data:text/html,pwned">data</a> <span class="cf-twitter-avatar" onmouseover="y()">avatar</span> <img src="https://evil.example/x.svg"> Hey ${await mentionAttachmentFor("david")}</div>`;
    const message = await createMessage(body);

    const filtered = html(await ContentFilters.SanitizeAttributes.apply(await bodyOf(message)));

    expect(filtered).not.toMatch(/javascript:/);
    expect(filtered).not.toMatch(/data:text\/html/);
    expect(filtered).not.toMatch(/onclick/);
    expect(filtered).not.toMatch(/onmouseover/);
    expect(filtered).not.toMatch(/evil\.example/);
    expect(filtered).toMatch(/<span class="cf-twitter-avatar">avatar<\/span>/);
    expect(filtered).toMatch(/>link</);
    expect(filtered).toContain(
      `<action-text-attachment sgid="${(await users("david")).attachableSgid()}"`,
    );
  });

  it("message with formatting saved under Trix renders unchanged", async () => {
    const body = `<div>Hello <strong>bold</strong> <em>it</em> <del>gone</del> <a href="https://example.com/">link</a><br>second line</div><h1>Heading</h1><blockquote>quoted</blockquote><pre>line 1\nline 2</pre><ul><li>one</li></ul><ol><li>first</li></ol>`;
    const message = await createMessage(body, "0021");

    expect(html(await filter(message))).toEqual(body);
    expect(await messagePresentation(message)).toContain(body);
  });

  it("message with a table keeps the table", async () => {
    const body =
      '<figure class="lexxy-content__table-wrapper"><table><tbody><tr><th><p>Name</p></th></tr><tr><td><p>Jason</p></td></tr></tbody></table></figure>';
    const message = await createMessage(body, "0016");

    const filtered = html(await filter(message));

    t().assertDomEqual(body, filtered);
    expect(await messagePresentation(message)).toMatch(
      /<table>[\s\S]*<th><p>Name<\/p><\/th>[\s\S]*<td><p>Jason<\/p><\/td>/,
    );
  });

  it("message with a mention attachment", async () => {
    const message = await createMessage(
      `<div>Hey ${await mentionAttachmentFor("david")}</div>`,
      null,
    );

    const filtered = await filter(message);
    const sgid = (await users("david")).attachableSgid();
    const expected = new RegExp(
      `<action-text-attachment sgid="${sgid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" content-type="application/vnd\\.campfire\\.mention" content="([\\s\\S]*?)"></action-text-attachment>`,
    );

    expect(html(filtered)).toMatch(expected);
  });
});
