import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError, File, RuntimeError, StringIO, TypeError } from "@blazetrails/ruby-compat";

import { HTML5 } from "../../lib/namespaces.js";
import "../../lib/index.js";
import { Document } from "../../lib/html5/document.js";
import { DocumentFragment } from "../../lib/html5/document-fragment.js";
import { NodeSet } from "../../lib/xml/node-set.js";
import { Text } from "../../lib/xml/text.js";

const HTML_FILE = "vendor/nokogiri/v1.19.7/test/files/tlm.html";

describe("TestHtml5API", () => {
  it("parse convenience methods", () => {
    const html = "<!DOCTYPE html><p>hi";
    const base = Document.parse(html);
    const html5Parse = HTML5.parse(html);
    const html5 = HTML5.parse(html);
    const str = base.toHtml();
    expect(html5Parse.toHtml()).toEqual(str);
    expect(html5.toHtml()).toEqual(str);
  });

  it("fragment convenience methods", () => {
    const frag = "<div><p>hi</div>";
    const base = DocumentFragment.parse(frag);
    const html5Fragment = HTML5.fragment(frag);
    expect(html5Fragment.toHtml()).toEqual(base.toHtml());
  });

  // BLOCKED: nokogiri-html5-document-errors
  it.skip("url", () => {
    const html = "<p>hi";
    const url = "http://example.com";
    const errors = (doc: Document) => (doc as unknown as { errors: { file: string }[] }).errors;

    let doc = Document.parse(html);
    expect(doc.url).toBeNull();

    doc = Document.parse(html, null);
    expect(doc.url).toBeNull();

    doc = Document.parse(html, url);
    expect(doc.url).toEqual(url);

    doc = Document.parse(html, url, null, { maxErrors: 1 });
    expect(errors(doc)[0].file).toEqual(url);

    doc = HTML5.parse(html, url, null, { maxErrors: 1 });
    expect(errors(doc)[0].file).toEqual(url);

    doc = HTML5.parse(html, url, null, { maxErrors: 1 });
    expect(errors(doc)[0].file).toEqual(url);

    doc = Document.parse(html, null, null, { url: null });
    expect(doc.url).toBeNull();

    doc = Document.parse(html, null, null, { url });
    expect(doc.url).toEqual(url);

    doc = Document.parse(html, null, null, { url, maxErrors: 1 });
    expect(errors(doc)[0].file).toEqual(url);

    doc = HTML5.parse(html, null, null, { url, maxErrors: 1 });
    expect(errors(doc)[0].file).toEqual(url);

    doc = HTML5.parse(html, null, null, { url, maxErrors: 1 });
    expect(errors(doc)[0].file).toEqual(url);
  });

  // PERMANENT-SKIP: CLAUDE.md, "A String has no encoding tag either"
  it.skip("parse encoding", () => {});

  // PERMANENT-SKIP: CLAUDE.md, "A String has no encoding tag either"
  it.skip("fragment encoding", () => {});

  // BLOCKED: nokogiri-html5-serialize-encoding
  it.skip("fragment serialization encoding", () => {
    let frag = HTML5.fragment("<span>아는 길도 물어가라</span>");
    const html = frag.serialize({ encoding: "US-ASCII" });
    expect(html).toEqual(
      "<span>&#xc544;&#xb294; &#xae38;&#xb3c4; &#xbb3c;&#xc5b4;&#xac00;&#xb77c;</span>",
    );
    frag = HTML5.fragment(html);
    expect(frag.serialize()).toEqual("<span>아는 길도 물어가라</span>");
  });

  // BLOCKED: nokogiri-html5-serialize-encoding
  it.skip("serialization encoding", () => {
    const html = "<!DOCUMENT html><span>ฉันไม่พูดภาษาไทย</span>";
    const doc = HTML5.parse(html);
    const span = doc.at("/html/body/span")!;
    const serialized = span.innerHtml({ encoding: "US-ASCII" } as never);
    expect(serialized).toMatch(/^(?:&#(?:\d+|x[0-9a-fA-F]+);)*$/);
    expect(
      [...serialized.matchAll(/&#(\d+|x[0-9a-fA-F]+);/g)].map(([, s]) =>
        s.startsWith("x") ? parseInt(s.slice(1), 16) : parseInt(s, 10),
      ),
    ).toEqual([..."ฉันไม่พูดภาษาไทย"].map((c) => c.codePointAt(0)));

    const doc2 = HTML5.parse(doc.serialize({ encoding: "Big5" }));
    const html2 = doc2.serialize({ encoding: "UTF-8" });
    expect(html2).toMatch("ฉันไม่พูดภาษาไทย");
  });

  // BLOCKED: nokogiri-html5-document-errors
  it.skip("parse noscript as elements in head", () => {
    const html = "<!DOCTYPE html><head><noscript><img src=!></noscript></head>";
    const doc = HTML5.parse(html, null, null, {
      parseNoscriptContentAsText: false,
      maxErrors: 100,
    });
    const noscript = doc.at("/html/head/noscript")!;
    expect((doc as unknown as { errors: unknown[] }).errors.length).toEqual(3);
    expect(noscript.children).toHaveLength(0);
    const img = doc.at("/html/body/img");
    expect(img ?? null).not.toBeNull();
  });

  // BLOCKED: nokogiri-html5-document-errors
  it.skip("parse noscript as text in head", () => {
    const html = "<!DOCTYPE html><head><noscript><img src=!></noscript></head>";
    const doc = HTML5.parse(html, null, null, { parseNoscriptContentAsText: true, maxErrors: 100 });
    const noscript = doc.at("/html/head/noscript")!;
    expect((doc as unknown as { errors: unknown[] }).errors).toHaveLength(0);
    expect(noscript.children.length).toEqual(1);
    expect(noscript.children.first()).toBeInstanceOf(Text);
  });

  // BLOCKED: nokogiri-html5-document-errors
  it.skip("parse noscript as elements in body", () => {
    const html = "<!DOCTYPE html><body><noscript><img src=!></noscript></body>";
    const doc = HTML5.parse(html, null, null, {
      parseNoscriptContentAsText: false,
      maxErrors: 100,
    });
    expect((doc as unknown as { errors: unknown[] }).errors).toHaveLength(0);
    const img = doc.at("/html/body/noscript/img");
    expect(img ?? null).not.toBeNull();
  });

  // BLOCKED: nokogiri-html5-document-errors
  it.skip("parse noscript as text in body", () => {
    const html = "<!DOCTYPE html><body><noscript><img src=!></noscript></body>";
    const doc = HTML5.parse(html, null, null, { parseNoscriptContentAsText: true, maxErrors: 100 });
    const noscript = doc.at("/html/body/noscript")!;
    expect((doc as unknown as { errors: unknown[] }).errors).toHaveLength(0);
    expect(noscript.children.length).toEqual(1);
    expect(noscript.children.first()).toBeInstanceOf(Text);
  });

  // BLOCKED: nokogiri-gumbo-fragment-noscript-context-and-name-check
  it.skip("parse noscript fragment as elements", () => {
    const html = "<meta charset='UTF-8'><link rel=stylesheet href=!>";
    const frag = new DocumentFragment(new Document(), html, "noscript", {
      parseNoscriptContentAsText: false,
      maxErrors: 100,
    });
    expect(frag.errors).toHaveLength(0);
    expect(frag.children.length).toEqual(2);
  });

  // BLOCKED: nokogiri-gumbo-fragment-noscript-context-and-name-check
  it.skip("parse noscript fragment as text", () => {
    const html = "<meta charset='UTF-8'><link rel=stylesheet href=!>";
    const frag = new DocumentFragment(new Document(), html, "noscript", {
      parseNoscriptContentAsText: true,
      maxErrors: 100,
    });
    expect(frag.errors).toHaveLength(0);
    expect(frag.children.length).toEqual(1);
    expect(frag.children.first()).toBeInstanceOf(Text);
  });

  // BLOCKED: nokogiri-html5-document-errors
  it.skip("parse noscript content default", () => {
    const html = "<!DOCTYPE html><body><noscript><img src=!></noscript></body>";
    const doc = HTML5.parse(html, null, null, { maxErrors: 100 });
    expect((doc as unknown as { errors: unknown[] }).errors).toHaveLength(0);
    const img = doc.at("/html/body/noscript/img");
    expect(img ?? null).not.toBeNull();
  });

  for (const tag of ["pre", "listing", "textarea"]) {
    it(`serialize preserve newline ${tag}`, () => {
      const doc = HTML5.parse(`<!DOCTYPE html><${tag}>\n\nContent</${tag}>`);
      const html = doc.at(`/html/body/${tag}`)!.serialize({ preserveNewline: true });
      expect(html).toEqual(`<${tag}>\n\nContent</${tag}>`);
    });

    it(`inner html preserve newline ${tag}`, () => {
      const doc = HTML5.parse(`<!DOCTYPE html><${tag}>\n\nContent</${tag}>`);
      const html = doc.at(`/html/body/${tag}`)!.innerHtml({ preserveNewline: true });
      expect(html).toEqual("\n\nContent");
    });
  }

  // BLOCKED: nokogiri-html5-document-read-io-read-memory
  it.skip("document io", () => {
    const html = new StringIO("<!DOCTYPE html><span>test</span>");
    const doc = (Document as unknown as { readIo(io: unknown): Document }).readIo(html);
    expect(doc.atXpath("/html/body/span") ?? null).not.toBeNull();
  });

  // BLOCKED: nokogiri-html5-document-read-io-read-memory
  it.skip("document memory", () => {
    const html = "<!DOCTYPE html><span>test</span>";
    const doc = (Document as unknown as { readMemory(s: unknown): Document }).readMemory(html);
    expect(doc).not.toBeNull();
    expect(doc.atXpath("/html/body/span") ?? null).not.toBeNull();
  });

  // BLOCKED: nokogiri-html5-document-read-io-read-memory
  it.skip("document io failure", () => {
    const html = "<!DOCTYPE html><span>test</span>";
    expect(() => (Document as unknown as { readIo(io: unknown): Document }).readIo(html)).toThrow(
      ArgumentError,
    );
  });

  // BLOCKED: nokogiri-html5-document-read-io-read-memory
  it.skip("document memory failure", () => {
    const html = new StringIO("<!DOCTYPE html><span>test</span>");
    expect(() =>
      (Document as unknown as { readMemory(s: unknown): Document }).readMemory(html),
    ).toThrow(ArgumentError);
  });

  it("document parse failure", () => {
    const html = ["Neither a string, nor I/O"];
    expect(() => Document.parse(html as never)).toThrow(ArgumentError);
  });

  // PERMANENT-SKIP: CLAUDE.md, "A String has no encoding tag either"
  it.skip("ownership", () => {});

  it("fragment from node", () => {
    const doc = HTML5.parse("<!DOCTYPE html><form><span></span></form>");
    const span = doc.atXpath("/html/body/form/span")!;
    expect(span ?? null).not.toBeNull();
    const frag = span.fragment("<form>Nested forms should be ignored</form>");
    expect(frag).toBeInstanceOf(DocumentFragment);
    expect(frag.children.length).toEqual(1);
    const nestedForm = frag.atXpath("form");
    expect(nestedForm ?? null).toBeNull();
    expect(frag.children.toA()[0].isText()).toBeTruthy();
  });

  it("fragment from node no form", () => {
    const doc = HTML5.parse("<!DOCTYPE html><span></span></form>");
    const span = doc.atXpath("/html/body/span")!;
    expect(span ?? null).not.toBeNull();
    const frag = span.fragment("<form><span>Form should not be ignored</span></form>");
    expect(frag).toBeInstanceOf(DocumentFragment);
    expect(frag.children.length).toEqual(1);
    const form = frag.atXpath("form");
    expect(form ?? null).not.toBeNull();
  });

  it("empty fragment", () => {
    const doc = HTML5.parse("<!DOCTYPE html><body>");
    const frag = doc.fragment();
    expect(frag).toBeInstanceOf(DocumentFragment);
    expect(frag.children).toHaveLength(0);
  });

  // BLOCKED: nokogiri-gumbo-fragment-context-form-walk-and-encoding
  it.skip("fragment with annotation xml context", () => {
    let doc = HTML5.parse(
      "<!DOCTYPE html><math><annotation-xml encoding='MathML-Presentation' /></math>",
    );
    let aXml = doc.xpath("//math:annotation-xml").toA()[0];
    let frag = aXml.fragment("<mi>x</mi>");
    let mi = frag.children.toA()[0];
    expect(mi.name).toEqual("mi");
    expect(mi.namespace).not.toBeNull();
    expect(mi.namespace!.prefix).toEqual("math");

    doc = HTML5.parse("<!DOCTYPE html><math><annotation-xml encoding='text/html' /></math>");
    aXml = doc.xpath("//math:annotation-xml").toA()[0];
    frag = aXml.fragment("<mi>x</mi>");
    mi = frag.children.toA()[0];
    expect(mi.name).toEqual("mi");
    expect(mi.namespace).toBeNull();
  });

  // BLOCKED: nokogiri-gumbo-fragment-noscript-context-and-name-check
  it.skip("fragment context ancestor with non string name raises type error", () => {
    const ancestor = {
      isElement: () => true,
      name: 12345,
      parent: null,
    };

    const context = {
      parent: ancestor,
      isElement: () => false,
      name: "div",
      namespace: null,
    };

    expect(
      () => new DocumentFragment(new Document(), "<p>hi</p>", null, { context: context }),
    ).toThrow(TypeError);
  });

  it("html eh", () => {
    const doc = HTML5.parse("<html><body><div></div></body></html>");
    expect(doc.isHtml()).toBeTruthy();
    expect(doc.isXml()).toBeFalsy();
  });

  it("node wrap", () => {
    const doc = HTML5.parse("<html><body><div></div></body></html>");
    const div = doc.atCss("div")!;
    div.wrap("<section></section>");

    expect(div.parent!.name).toEqual("section");
    expect(div.parent!.parent!.name).toEqual("body");
  });

  it("node wrap uses parent node as parsing context node", () => {
    const doc = HTML5.parse("<html><body><select><option></option></select></body></html>");
    const el = doc.atCss("option")!;

    expect(() => el.wrap("<div></div>")).toThrow(RuntimeError);
    let exception: Error | undefined;
    try {
      el.wrap("<div></div>");
    } catch (e) {
      exception = e as Error;
    }
    expect(exception!.message).toMatch(/Failed to parse .* in the context of a 'select' element/);

    el.wrap("<optgroup></optgroup>");
    expect(el.parent!.name).toEqual("optgroup");
    expect(el.parent!.parent!.name).toEqual("select");
  });

  // BLOCKED: nokogiri-xml-node-parse-in-context
  it.skip("parse in context of foreign namespace", () => {
    const doc = Document.parse("<html><body><math>");
    const math = doc.atCss("math")!;

    const nodes = (math as unknown as { parse(s: string): NodeSet }).parse("mrow");

    expect(nodes).toBeInstanceOf(NodeSet);
    expect(nodes.length).toEqual(1);
  });

  describe("Nokogiri::HTML5::Document", () => {
    describe("#fragment", () => {
      it("parses text nodes in a `body` context", () => {
        const doc = HTML5.parse("x");
        const frag = doc.fragment("z");
        expect(frag.toString()).toEqual("z");
      });

      it("drops tags that are not appropriate in a `body` context", () => {
        const doc = HTML5.parse("x");
        const frag = doc.fragment("<head></head>");
        expect(frag.children).toHaveLength(0);
      });
    });

    describe("subclassing", () => {
      class Klass extends Document {
        initializedWith: unknown[];
        initializedCount: number;

        constructor(...args: ConstructorParameters<typeof Document>) {
          super(...args);
          this.initializedWith = args;
          this.initializedCount ??= 0;
          this.initializedCount += 1;
        }
      }
      const klass = Klass;

      describe(".new", () => {
        it("returns an instance of the expected class", () => {
          const doc = new klass();
          expect(doc).toBeExactInstanceOf(klass);
        });

        it("calls #initialize exactly once", () => {
          const doc = new klass();
          expect(doc.initializedCount).toEqual(1);
        });

        // BLOCKED: nokogiri-html5-document-new-uri-external-id
        it.skip("passes arguments to #initialize", () => {
          const doc = new (klass as unknown as new (...a: string[]) => Klass)(
            "http://www.w3.org/TR/REC-html40/loose.dtd",
            "-//W3C//DTD HTML 4.0 Transitional//EN",
          );
          expect(doc.initializedWith).toEqual([
            "http://www.w3.org/TR/REC-html40/loose.dtd",
            "-//W3C//DTD HTML 4.0 Transitional//EN",
          ]);
        });
      });

      it("#dup returns the expected class", () => {
        const doc = new klass().dup();
        expect(doc).toBeExactInstanceOf(klass);
      });

      // BLOCKED: nokogiri-test-files-assets
      describe.skip(".parse", () => {
        const html = () => HTML5.parse(File.read(HTML_FILE));

        it("returns an instance of the expected class", () => {
          const doc = klass.parse(File.read(HTML_FILE));
          expect(doc).toBeExactInstanceOf(klass);
        });

        it("calls #initialize exactly once", () => {
          const doc = klass.parse(File.read(HTML_FILE)) as Klass;
          expect(doc.initializedCount).toEqual(1);
        });

        it("parses the doc", () => {
          const doc = klass.parse(File.read(HTML_FILE));
          expect(doc.root!.toString()).toEqual(html().root!.toString());
        });
      });
    });
  });

  describe("Nokogiri::HTML5::DocumentFragment", () => {
    describe("passing in context node", () => {
      it("to DocumentFragment.new", () => {
        const fragment = new DocumentFragment(
          new Document(),
          "<body><div>foo</div></body>",
          "html",
        );
        expect(fragment.toString()).toMatch(/<body>/);
        expect(fragment.toString()).toMatch(/<head>/);
      });

      describe("to DocumentFragment.parse", () => {
        it("as an options hash", () => {
          const fragment = DocumentFragment.parse("<body><div>foo</div></body>", null, {
            context: "html",
          });
          expect(fragment.toString()).toMatch(/<body>/);
          expect(fragment.toString()).toMatch(/<head>/);
        });

        it("as keyword argument", () => {
          const fragment = DocumentFragment.parse("<body><div>foo</div></body>", null, {
            context: "html",
          });
          expect(fragment.toString()).toMatch(/<body>/);
          expect(fragment.toString()).toMatch(/<head>/);
        });
      });

      it("to HTML5.fragment", () => {
        const fragment = HTML5.fragment("<body><div>foo</div></body>", null, { context: "html" });
        expect(fragment.toString()).toMatch(/<body>/);
        expect(fragment.toString()).toMatch(/<head>/);
      });
    });

    // BLOCKED: nokogiri-test-files-assets
    describe.skip("subclassing", () => {
      class Klass extends DocumentFragment {
        initializedWith: unknown[];
        initializedCount: number;

        constructor(...args: ConstructorParameters<typeof DocumentFragment>) {
          super(...args);
          this.initializedWith = args;
          this.initializedCount ??= 0;
          this.initializedCount += 1;
        }
      }
      const klass = Klass;
      const html = () => HTML5.parse(File.read(HTML_FILE), HTML_FILE);

      describe(".new", () => {
        it("returns an instance of the right class", () => {
          const fragment = new klass(html(), "<div>a</div>");
          expect(fragment).toBeExactInstanceOf(klass);
        });

        it("calls #initialize exactly once", () => {
          const fragment = new klass(html(), "<div>a</div>");
          expect(fragment.initializedCount).toEqual(1);
        });

        it("passes args to #initialize", () => {
          const doc = html();
          const fragment = new klass(doc, "<div>a</div>", null, { maxErrors: 1 });
          expect(fragment.initializedWith).toEqual([doc, "<div>a</div>", null, { maxErrors: 1 }]);
        });
      });

      it("#dup returns the expected class", () => {
        const doc = new klass(html(), "<div>a</div>").dup();
        expect(doc).toBeExactInstanceOf(klass);
      });

      describe(".parse", () => {
        it("returns an instance of the right class", () => {
          const fragment = klass.parse("<div>a</div>");
          expect(fragment).toBeExactInstanceOf(klass);
        });

        it("calls #initialize exactly once", () => {
          const fragment = klass.parse("<div>a</div>") as Klass;
          expect(fragment.initializedCount).toEqual(1);
        });

        it("passes the fragment", () => {
          const fragment = klass.parse("<div>a</div>");
          expect(fragment.toString()).toEqual(DocumentFragment.parse("<div>a</div>").toString());
        });
      });
    });
  });
});
