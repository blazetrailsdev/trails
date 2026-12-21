import { beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat";
import "../../lib/index.js";
import { Document } from "../../lib/xml/document.js";
import { Node } from "../../lib/xml/node.js";
import { ProcessingInstruction } from "../../lib/xml/processing-instruction.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

describe("TestProcessingInstruction", () => {
  let xml: Document;

  beforeEach(() => {
    xml = Document.parse(File.read(XML_FILE), XML_FILE);
  });

  it("type", () => {
    expect(xml.children.first()!.type).toBe(Node.PI_NODE);
  });

  it("name", () => {
    expect(xml.children.first()!.name).toBe("TEST-STYLE");
  });

  it("new", () => {
    const ref = new ProcessingInstruction(xml, "name", "content");
    expect(ref).toBeTruthy();
    expect(ref.constructor).toBe(ProcessingInstruction);
  });

  it("rooting_pi", () => {
    expect(() => {
      xml.root!.addChild(new ProcessingInstruction(xml, "foo", "bar"));
    }).not.toThrow();
  });
});
