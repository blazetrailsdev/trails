import { beforeEach, describe, expect, it } from "vitest";
import { File, NoMethodError, rbFSend } from "@blazetrails/ruby-compat";
import { Nokogiri } from "../../lib/index.js";
import { Document } from "../../lib/xml/document.js";
import { DTD } from "../../lib/xml/dtd.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

describe("TestDTD", () => {
  let dtd: DTD;

  beforeEach(() => {
    const xml = Document.parse(File.read(XML_FILE));
    expect((dtd = xml.internalSubset!)).toBeTruthy();
  });

  it("system_id", () => {
    expect(dtd.systemId).toBe("staff.dtd");
  });

  it("external_id", () => {
    const xml = Document.parse('<!DOCTYPE foo PUBLIC "bar" ""><foo />');
    const dtd = xml.internalSubset;
    expect(dtd).toBeTruthy();
    expect(dtd!.externalId).toBe("bar");
  });

  it("html_dtd", () => {
    const table: [string, string, boolean, boolean][] = [
      [
        "MathML 2.0",
        '<!DOCTYPE math PUBLIC "-//W3C//DTD MathML 2.0//EN" "http://www.w3.org/Math/DTD/mathml2/mathml2.dtd">',
        false,
        false,
      ],
      ["HTML 2.0", '<!DOCTYPE html PUBLIC "-//IETF//DTD HTML 2.0//EN">', true, false],
      ["HTML 3.2", '<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 3.2 Final//EN">', true, false],
      [
        "XHTML Basic 1.0",
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML Basic 1.0//EN" "http://www.w3.org/TR/xhtml-basic/xhtml-basic10.dtd">',
        true,
        false,
      ],
      [
        "XHTML 1.0 Strict",
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">',
        true,
        false,
      ],
      [
        "XHTML + MathML + SVG Profile (XHTML as the host language)",
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1 plus MathML 2.0 plus SVG 1.1//EN" "http://www.w3.org/2002/04/xhtml-math-svg/xhtml-math-svg.dtd">',
        true,
        false,
      ],
      [
        "XHTML + MathML + SVG Profile (Using SVG as the host)",
        '<!DOCTYPE svg:svg PUBLIC "-//W3C//DTD XHTML 1.1 plus MathML 2.0 plus SVG 1.1//EN" "http://www.w3.org/2002/04/xhtml-math-svg/xhtml-math-svg.dtd">',
        false,
        false,
      ],
      ["CHTML 1.0", '<!DOCTYPE HTML PUBLIC "-//W3C//DTD Compact HTML 1.0 Draft//EN">', true, false],
      [
        "HTML 4.01 Strict",
        '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dtd">',
        true,
        false,
      ],
      [
        "HTML 4.01 Transitional",
        '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN" "http://www.w3.org/TR/html4/loose.dtd">',
        true,
        false,
      ],
      [
        "HTML 4.01 Frameset",
        '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Frameset//EN" "http://www.w3.org/TR/html4/frameset.dtd">',
        true,
        false,
      ],
      ["HTML 5", "<!DOCTYPE html>", true, true],
      ["HTML 5 legacy compatible", '<!DOCTYPE HTML SYSTEM "about:legacy-compat">', true, true],
    ];
    for (const [name, dtdStr, htmlP, html5P] of table) {
      const doc = Nokogiri.parse(dtdStr);
      const dtd = doc.internalSubset;
      expect(dtd, name).toBeInstanceOf(DTD);
      expect(dtd!.isHtmlDtd(), name).toBe(htmlP);
      expect(dtd!.isHtml5Dtd(), name).toBe(html5P);
    }
  });

  it("attributes", () => {
    expect(Object.keys(dtd.attributes)).toEqual(["width"]);
    expect(dtd.attributes["width"].default).toBe("0");
  });

  it("keys", () => {
    expect(dtd.keys()).toEqual(["width"]);
  });

  it("each", () => {
    const hash: Record<string, unknown> = {};
    dtd.each(([key, value]) => {
      hash[key] = value;
    });
    expect(hash).toEqual(dtd.attributes);
  });

  it("entities", () => {
    const entities = dtd.entities!;
    expect(entities).toBeTruthy();
    expect(Object.keys(entities).sort()).toEqual(["ent1", "ent2", "ent3", "ent4", "ent5"]);
  });

  it("elements", () => {
    const elements = dtd.elements!;
    expect(elements).toBeTruthy();
    expect(Object.keys(elements)).toEqual(["br"]);
    expect(elements["br"].name).toBe("br");
  });

  it("line", () => {
    expect(() => rbFSend(dtd, "line")).toThrow(NoMethodError);
  });

  it("line=", () => {
    expect(() => rbFSend(dtd, "line=", 1)).toThrow(NoMethodError);
  });
});
