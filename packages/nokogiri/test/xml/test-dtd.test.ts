import { beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat";
import "../../lib/index.js";
import { XmlDocument } from "../../lib/xml/document.js";
import type { DTD } from "../../lib/xml/dtd.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

describe("TestDTD", () => {
  let dtd: DTD;

  beforeEach(() => {
    const xml = XmlDocument.parse(File.read(XML_FILE));
    expect((dtd = xml.internalSubset!)).toBeTruthy();
  });

  it("system_id", () => {
    expect(dtd.systemId).toBe("staff.dtd");
  });

  it("external_id", () => {
    const xml = XmlDocument.parse('<!DOCTYPE foo PUBLIC "bar" ""><foo />');
    const dtd = xml.internalSubset;
    expect(dtd).toBeTruthy();
    expect(dtd!.externalId).toBe("bar");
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
});
