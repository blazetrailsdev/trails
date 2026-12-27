import { describe, expect, it } from "vitest";

import { Document } from "../../lib/html5/document.js";
import { DTD } from "../../lib/xml/dtd.js";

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

  it("inserts the meta tag its doctype calls for first in head", () => {
    const html5 = Document.parse("<!DOCTYPE html><title>t</title><p>x");
    html5.metaEncoding = "UTF-8";
    expect(html5.toHtml()).toBe(
      '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>t</title></head><body><p>x</p></body></html>',
    );
    const none = Document.parse("<title>t</title><p>x");
    none.metaEncoding = "UTF-8";
    expect(none.toHtml()).toBe(
      '<html><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title>t</title></head><body><p>x</p></body></html>',
    );
  });
});

describe("Nokogiri::HTML5::Document#internal_subset (trails)", () => {
  it("answers the doctype's DTD, or nil without a doctype", () => {
    const dtd = Document.parse('<!DOCTYPE html PUBLIC "p" "s"><p>x').internalSubset!;
    expect(dtd).toBeInstanceOf(DTD);
    expect([dtd.name, dtd.externalId, dtd.systemId]).toEqual(["html", "p", "s"]);
    expect(Document.parse("<!DOCTYPE><p>x").internalSubset!.name).toBe("");
    expect(Document.parse("<p>x").internalSubset).toBeNull();
  });
});
