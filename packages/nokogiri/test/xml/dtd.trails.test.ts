import { describe, expect, it } from "vitest";
import "../../lib/index.js";
import { XmlDocument } from "../../lib/xml/document.js";

describe("Nokogiri::XML::DTD#html5_dtd? (trails)", () => {
  it("answers true for an html doctype with no external id and no or the legacy-compat system id", () => {
    expect(XmlDocument.parse("<!DOCTYPE html><html/>").internalSubset!.isHtml5Dtd()).toBe(true);
    expect(
      XmlDocument.parse(
        '<!DOCTYPE HTML SYSTEM "about:legacy-compat"><HTML/>',
      ).internalSubset!.isHtml5Dtd(),
    ).toBe(true);
  });

  it("answers false for an html doctype with an external id or another system id", () => {
    expect(
      XmlDocument.parse(
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html/>',
      ).internalSubset!.isHtml5Dtd(),
    ).toBe(false);
    expect(
      XmlDocument.parse(
        '<!DOCTYPE math SYSTEM "about:legacy-compat"><math/>',
      ).internalSubset!.isHtml5Dtd(),
    ).toBe(false);
  });
});
