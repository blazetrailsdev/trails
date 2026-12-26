import "./helper.js";
import { describe, expect, test } from "vitest";

import type { NodeSet } from "@blazetrails/nokogiri";

import { Loofah } from "../../lib/loofah.js";

describe("Loofah::Scrubber#append_attribute", () => {
  test("writes the value alone when the attribute is absent", () => {
    const node = Loofah.html5Fragment("<a>x</a>").children.toA()[0];
    new Loofah.Scrubber().appendAttribute(node, "rel", "nofollow");
    expect(node.get("rel")).toBe("nofollow");
  });

  test("appends a new value and keeps an existing one once", () => {
    const node = Loofah.html5Fragment('<a rel="noopener">x</a>').children.toA()[0];
    const scrubber = new Loofah.Scrubber();
    scrubber.appendAttribute(node, "rel", "nofollow");
    scrubber.appendAttribute(node, "rel", "nofollow");
    expect(node.get("rel")).toBe("noopener nofollow");
  });
});

describe("Loofah::ScrubBehavior#scrub!", () => {
  test("traverses a document from its root", () => {
    const document = Loofah.HTML5.Document.parse("<p>x</p>");
    const seen: string[] = [];
    document.scrubBang(
      new Loofah.Scrubber({}, (node) => {
        seen.push(node.name);
      }),
    );
    expect(seen[0]).toBe("html");
  });
});

describe("Loofah::Scrubber.new", () => {
  test("takes a block passed alone", () => {
    const block = () => Loofah.Scrubber.CONTINUE;
    const scrubber = new Loofah.Scrubber(block);
    expect(scrubber.block).toBe(block);
    expect(scrubber.direction).toBe("top_down");
  });
});

describe("Loofah::Scrubbers::MAP", () => {
  test("resolves the kebab-case keys", () => {
    expect(Loofah.Scrubbers.scrubberSymbols()).toContain("newline-block-elements");
    const fragment = Loofah.scrubHtml5Fragment("<div>a</div>b<br>c", "newline-block-elements");
    expect(fragment.toString()).toBe("\na\nb\nc");
    const doc = Loofah.scrubHtml5Fragment("<p>a<br><br>b</p>", "double-breakpoint");
    expect(doc.toString()).toBe("<p>a</p><p>b</p>");
  });
});

describe("Loofah::HTML5 (trails)", () => {
  test("html5_fragment returns a Loofah::HTML5::DocumentFragment on a Loofah::HTML5::Document", () => {
    const fragment = Loofah.html5Fragment("<div>a</div>");

    expect(fragment).toBeInstanceOf(Loofah.HTML5.DocumentFragment);
    expect(fragment.document).toBeInstanceOf(Loofah.HTML5.Document);
    expect(Loofah.HTML5.DocumentFragment.documentKlass()).toBe(Loofah.HTML5.Document);
  });

  test("a node and a node set of a Loofah document answer scrub!", () => {
    const fragment = Loofah.html5Fragment("<div><script>x</script></div><p>ok</p>");
    const children = fragment.children as NodeSet & { scrubBang(scrubber: unknown): NodeSet };

    expect(children.scrubBang("prune")).toBe(children);
    expect(fragment.toString()).toBe("<div></div><p>ok</p>");
  });

  test("Loofah::HTML5::Document.parse removes comments before the html element", () => {
    const doc = Loofah.HTML5.Document.parse("<!-- c --><html><body><p>a</p></body></html>");

    expect(doc.children.toA().some((child) => child.isComment())).toBe(false);
    expect(doc.serializeRoot()!.name).toBe("body");
  });
});

describe("Loofah::HTML4 (trails)", () => {
  test("html4_fragment returns a Loofah::HTML4::DocumentFragment on a Loofah::HTML4::Document", () => {
    const fragment = Loofah.html4Fragment("<div>a</div>");

    expect(fragment).toBeInstanceOf(Loofah.HTML4.DocumentFragment);
    expect(fragment.document).toBeInstanceOf(Loofah.HTML4.Document);
    expect(Loofah.HTML4.DocumentFragment.documentKlass()).toBe(Loofah.HTML4.Document);
  });

  test("html4_document removes comments before the html element", () => {
    const doc = Loofah.html4Document("<!-- c --><html><body><p>a</p></body></html>");

    expect(doc).toBeInstanceOf(Loofah.HTML4.Document);
    expect(doc.toString()).not.toContain("<!-- c -->");
    expect(doc.text()).toBe("a");
  });

  test("the unversioned shortcuts are the HTML4 ones", () => {
    expect(Loofah.HTML).toBe(Loofah.HTML4);
    expect(Loofah.document).toBe(Loofah.html4Document);
    expect(Loofah.fragment).toBe(Loofah.html4Fragment);
    expect(Loofah.scrubDocument).toBe(Loofah.scrubHtml4Document);
    expect(Loofah.scrubFragment).toBe(Loofah.scrubHtml4Fragment);
  });
});

describe("Loofah::XML (trails)", () => {
  test("scrub_xml_document scrubs a Loofah::XML::Document", () => {
    const doc = Loofah.scrubXmlDocument(
      "<root><b>a</b><c>d</c></root>",
      new Loofah.Scrubber((node) => {
        if (node.name === "b") node.remove();
      }),
    );

    expect(doc).toBeInstanceOf(Loofah.XML.Document);
    expect(doc.root!.toString()).toBe("<root>\n  <c>d</c>\n</root>");
  });
});
