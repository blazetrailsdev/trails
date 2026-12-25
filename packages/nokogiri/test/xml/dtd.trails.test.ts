import { describe, expect, it } from "vitest";
import "../../lib/index.js";
import { Document } from "../../lib/xml/document.js";

describe("Nokogiri::XML::DTD#html5_dtd? (trails)", () => {
  it("answers true for an html doctype with no external id and no or the legacy-compat system id", () => {
    expect(Document.parse("<!DOCTYPE html><html/>").internalSubset!.isHtml5Dtd()).toBe(true);
    expect(
      Document.parse(
        '<!DOCTYPE HTML SYSTEM "about:legacy-compat"><HTML/>',
      ).internalSubset!.isHtml5Dtd(),
    ).toBe(true);
  });

  it("answers false for an html doctype with an external id or another system id", () => {
    expect(
      Document.parse(
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html/>',
      ).internalSubset!.isHtml5Dtd(),
    ).toBe(false);
    expect(
      Document.parse(
        '<!DOCTYPE math SYSTEM "about:legacy-compat"><math/>',
      ).internalSubset!.isHtml5Dtd(),
    ).toBe(false);
  });
});

it("entities and elements are nil when the DTD declares none", () => {
  const dtd = Document.parse("<!DOCTYPE r><r/>").internalSubset!;
  expect([dtd.entities, dtd.elements]).toEqual([null, null]);
});

it("keys entities, elements and attributes by any name the document declares", () => {
  const names = ["__proto__", "constructor"];
  const declare = (name: string) =>
    `<!ELEMENT ${name} EMPTY><!ENTITY ${name} "x"><!ATTLIST r ${name} CDATA #IMPLIED>`;
  const dtd = Document.parse(`<!DOCTYPE r [${names.map(declare).join("")}]><r/>`).internalSubset!;
  for (const hash of [dtd.entities!, dtd.elements!, dtd.attributes]) {
    expect(Object.keys(hash)).toEqual(expect.arrayContaining(names));
    expect(hash["toString"]).toBeUndefined();
  }
});
