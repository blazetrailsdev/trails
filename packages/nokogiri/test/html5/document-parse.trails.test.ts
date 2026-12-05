import { describe, expect, it } from "vitest";

import { Document } from "../../lib/html5/document.js";

describe("Nokogiri::HTML5::Document.parse (trails)", () => {
  it("parse treats nil input as an empty document", () => {
    const doc = Document.parse();
    expect(doc.root?.name).toBe("html");
  });

  it("parse reads an IO and takes its path as the url", () => {
    const io = { path: "/tmp/page.html", read: () => "<p>hi</p>" };
    const doc = Document.parse(io);
    expect(doc.url).toBe("/tmp/page.html");
    expect(doc.root?.text()).toBe("hi");
  });

  it("parse prefers the url keyword over the positional url", () => {
    expect(Document.parse("", "a").url).toBe("a");
    expect(Document.parse("", "a", null, { url: "b" }).url).toBe("b");
  });

  it("parse yields the options to the block", () => {
    let yielded: Record<string, unknown> | null = null;
    Document.parse("", null, null, { maxErrors: 10 }, (options) => (yielded = options));
    expect(yielded).toEqual({ maxErrors: 10 });
  });
});

describe("Nokogiri::HTML5::Document#meta_encoding (trails)", () => {
  it("reads meta charset, then a Content-Type meta's charset", () => {
    expect(Document.parse('<meta charset="ISO-8859-1"><p>x').metaEncoding).toBe("ISO-8859-1");
    expect(
      Document.parse('<meta http-equiv="content-type" content="text/html; charset=Shift_JIS"><p>x')
        .metaEncoding,
    ).toBe("Shift_JIS");
    expect(Document.parse("<p>x").metaEncoding).toBeNull();
  });
});
