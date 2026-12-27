import { XmlMarkup } from "@blazetrails/builder";
import { Time } from "@blazetrails/date";
import { describe, expect, it } from "vitest";
import { AtomFeedBuilder, type AtomFeedHelperHost } from "../../lib/helpers/atom-feed-helper.js";

describe("AtomFeedBuilder", () => {
  const entry = (block: (entry: XmlMarkup) => unknown): string => {
    const xml = new XmlMarkup();
    const view = { request: { host: "www.nextangle.com" } } as AtomFeedHelperHost;
    const feed = new AtomFeedBuilder(xml, view, { schemaDate: "2008" });
    feed.entry({ id: 1, createdAt: Time.utc(2007, 12, 12) }, { url: false }, (e) =>
      block(e as unknown as XmlMarkup),
    );
    return xml.targetBang() as string;
  };

  it("an entry title that starts with a colon is text", () => {
    expect(entry((e) => e.title(":hi there"))).toContain("<title>:hi there</title>");
    expect(entry((e) => e.title(":x><script>alert(1)</script><y"))).toContain(
      "<title>:x&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;y</title>",
    );
  });

  it("an xhtml type given as a Symbol wraps the block in a div", () => {
    expect(
      entry((e) => e.summary({ type: Symbol.for("xhtml") }, (x: XmlMarkup) => x.p("hi"))),
    ).toContain(
      '<summary type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>hi</p></div></summary>',
    );
  });
});
