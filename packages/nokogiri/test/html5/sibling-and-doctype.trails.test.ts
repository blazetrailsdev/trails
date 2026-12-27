import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { HTML5, Nokogiri, XML } from "../../lib/index.js";

await Nokogiri.loadPath["nokogiri/extension"]();

const { Document, DocumentFragment } = HTML5;

describe("HTML5 tree", () => {
  it("answers previous_sibling, inside a template too", () => {
    const template = DocumentFragment.parse("<template><p></p><b></b></template>").child!;
    const [p, b] = template.children.toA();
    expect([b.previousSibling, p.previousSibling, p.parent]).toEqual([p, null, template]);
  });

  it("adds after a last child, not before it", () => {
    const fragment = DocumentFragment.parse("<p>a</p>");
    fragment.child!.addNextSibling("<b>c</b>");
    expect(fragment.toHtml()).toBe("<p>a</p><b>c</b>");
  });

  it("gives each copy of a misnested element its own attributes", () => {
    const fragment = DocumentFragment.parse('<i id="a"><p>b</i>c</p>');
    fragment.atCss("i")!.attributeNodes[0].value = "x";
    expect(fragment.toHtml()).toBe('<i id="x"></i><p><i id="a">b</i>c</p>');
  });

  it("does not read an xmlns attribute as the element's namespace", () => {
    const fragment = DocumentFragment.parse('<div xmlns="http://www.w3.org/1999/xhtml">a</div>');
    expect(fragment.child!.namespace).toBeNull();
  });

  it("answers a doctype as a DTD, first in the document", () => {
    const doc = Document.parse('<!--c--><!DOCTYPE foo PUBLIC "x" "y"><p>a');
    const dtd = doc.internalSubset!;
    expect(doc.child).toBe(dtd);
    expect(dtd).toBeInstanceOf(XML.DTD);
    expect([dtd.name, dtd.externalId, dtd.systemId]).toEqual(["foo", "x", "y"]);
    expect([dtd.elements, dtd.entities, dtd.keys()]).toEqual([null, null, []]);
    expect(() => doc.createInternalSubset("html", null, null)).toThrow(RuntimeError);

    dtd.unlink();
    expect(doc.createInternalSubset("html", null, null)!.externalId).toBeNull();
    expect(doc.toHtml()).toMatch(/^<!DOCTYPE html><!--c--><html>/);
  });
});
