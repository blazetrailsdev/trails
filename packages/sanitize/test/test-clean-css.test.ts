import { beforeEach, describe, expect, it } from "vitest";
import { HTML5, Nokogiri, XML } from "@blazetrails/nokogiri";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize::Transformers::CSS::CleanAttribute", () => {
  let s: Sanitize;
  beforeEach(() => {
    s = new Sanitize(Sanitize.Config.RELAXED);
  });

  it("should sanitize CSS properties in style attributes", () => {
    expect(
      s.fragment(
        `
      <div style="color: #fff; width: expression(alert(1)); /* <-- evil! */"></div>
    `.trim(),
      ),
    ).toBe(
      `
      <div style="color: #fff;  /* &lt;-- evil! */"></div>
    `.trim(),
    );
  });

  it("should remove the style attribute if the sanitized CSS is empty", () => {
    expect(s.fragment('<div style="width: expression(alert(1))"></div>')).toBe("<div></div>");
  });
});

describe("Sanitize::Transformers::CSS::CleanElement", () => {
  let s: Sanitize;
  beforeEach(() => {
    s = new Sanitize(Sanitize.Config.RELAXED);
  });

  it("should sanitize CSS stylesheets in <style> elements", () => {
    const html = `
      <style>@import url(evil.css);
      /* Yay CSS! */
      .foo { color: #fff; }
      #bar { background: url(yay.jpg); bogus: wtf; }
      .evil { width: expression(xss()); }

      @media screen (max-width:480px) {
        .foo { width: 400px; }
        #bar:not(.baz) { height: 100px; }
      }
      </style>
    `.trim();

    expect(s.fragment(html)).toBe(
      `
      <style>
      /* Yay CSS! */
      .foo { color: #fff; }
      #bar { background: url(yay.jpg);  }
      .evil {  }

      @media screen (max-width:480px) {
        .foo { width: 400px; }
        #bar:not(.baz) { height: 100px; }
      }
      </style>
    `.trim(),
    );
  });

  it("should remove the <style> element if the sanitized CSS is empty", () => {
    expect(s.fragment("<style></style>")).toBe("");
  });

  it("should serialize the CSS in an HTML <style> element with an uppercase name without escaping it", () => {
    const frag = HTML5.fragment("<div></div>");
    const style = frag.document.createElement("STYLE");
    style.append(new XML.Text("p { font-family: a <position:fixed }", frag.document));
    frag.atCss("div")!.append(style);
    s.nodeBang(frag);

    expect(frag.toHtml()).toBe("<div><style>p { font-family: a <position:fixed }</style></div>");
  });

  it("should serialize the CSS in a <style> element in an unsupported namespace without escaping it", () => {
    for (const namespace of ["http://www.w3.org/1999/xhtml", "urn:x"]) {
      const style = new HTML5.Document().createElement("style");
      style.addNamespaceDefinition(null, namespace);
      style.append(new XML.Text("p { font-family: a <position:fixed }", style.document));
      s.nodeBang(style);

      expect(style.toHtml()).toBe("<style>p { font-family: a <position:fixed }</style>");
    }
  });

  it("should serialize the CSS in a MathML or SVG <style> element without a parent without escaping it", () => {
    for (const root of ["math", "svg"]) {
      const frag = HTML5.fragment(
        `<${root}><style>p { font-family: a &lt;position:fixed }</style></${root}>`,
      );
      const style = frag.atCss("style")!.unlink();
      s.nodeBang(style);

      expect(style.toHtml()).toBe("<style>p { font-family: a <position:fixed }</style>");
    }
  });
});
