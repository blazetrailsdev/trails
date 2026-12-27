import { describe, expect, it } from "vitest";
import { HTML5, Nokogiri } from "../../lib/index.js";

await Nokogiri.loadPath["nokogiri/extension"]();

const { Document, DocumentFragment } = HTML5;

describe("HTML5 tree", () => {
  it("answers previous_sibling and adds after a last child, inside a template too", () => {
    const template = DocumentFragment.parse("<template><p></p><b></b></template>").child!;
    const [p, b] = template.children.toA();
    expect([b.previousSibling, p.previousSibling, p.parent]).toEqual([p, null, template]);
    b.addNextSibling("<i></i>");
    expect(template.toHtml()).toBe("<template><p></p><b></b><i></i></template>");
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
    expect([dtd.name, dtd.externalId, dtd.systemId]).toEqual(["foo", "x", "y"]);
    expect([dtd.elements, dtd.entities, dtd.keys()]).toEqual([null, null, []]);
    expect(() => doc.createInternalSubset("html", null, null)).toThrow(/already has/);

    dtd.unlink();
    expect(doc.createInternalSubset("html", null, null)!.externalId).toBeNull();
    expect(doc.toHtml()).toMatch(/^<!DOCTYPE html><!--c--><html>/);
  });
});
