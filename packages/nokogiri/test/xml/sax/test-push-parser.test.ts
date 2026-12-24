import { beforeEach, describe, expect, it } from "vitest";
import { SAX, XML } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

describe("Nokogiri::XML::SAX::PushParser", () => {
  let parser: InstanceType<typeof SAX.PushParser> & { document: Doc };

  beforeEach(() => {
    parser = new SAX.PushParser(new Doc()) as typeof parser;
  });

  it("test_exception", () => {
    expect(() => parser.write("<foo /><foo />")).toThrow(XML.SyntaxError);

    expect(() => parser.write(null)).toThrow(XML.SyntaxError);
  });

  it("test_early_finish", () => {
    parser.write("<foo>");
    expect(() => parser.finish()).toThrow(XML.SyntaxError);
  });

  it("test_write_last_chunk", () => {
    parser.write("<foo>");
    parser.write("</foo>", true);
    expect(parser.document.startElements).toEqual([["foo", []]]);
    expect(parser.document.endElements).toEqual([["foo"]]);
  });

  it("test_empty_doc", () => {
    parser.options |= XML.ParseOptions.RECOVER;
    parser.finish();

    expect(parser.document.startElements).toBeNull();
    expect(parser.document.endElements).toBeNull();
    expect(parser.document.errors[0]).toMatch(/Document is empty/);
    expect(parser.document.endDocumentCalled).toBeTruthy();
  });

  it("test_writing_nil", () => {
    expect(parser.write(null)).toBe(parser);
  });

  it("test_default_options", () => {
    expect(parser.options).toBe(0);
  });

  it("test_replace_entities_attribute_behavior", () => {
    expect(parser.replaceEntities).toBeFalsy();

    parser.replaceEntities = true;
    expect(parser.replaceEntities).toBeTruthy();

    parser.replaceEntities = false;
    expect(parser.replaceEntities).toBeFalsy();
  });
});
