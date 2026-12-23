import { beforeEach, describe, expect, it } from "vitest";
import { HTML4 } from "../../../lib/index.js";
import type { PushParser } from "../../../lib/html4/sax/push-parser.js";
import { Doc } from "../../support/doc.js";

describe("Nokogiri::HTML4::SAX::PushParser", () => {
  let parser: PushParser;
  let document: Doc;

  beforeEach(() => {
    document = new Doc();
    parser = new HTML4.SAX.PushParser(document);
  });

  it("end_document_called", () => {
    parser.write('<p id="asdfasdf">\n  <!-- This is a comment -->\n  Paragraph 1\n</p>\n');
    expect(document.endDocumentCalled).toBe(false);
    parser.finish();
    expect(document.endDocumentCalled).toBe(true);
  });

  it("start_element", () => {
    parser.write(
      '<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN" "http://www.w3.org/TR/REC-html40/loose.dtd">\n<html><head><body><p id="asdfasdf">\n',
    );

    expect(document.startElements).toEqual([
      ["html", []],
      ["head", []],
      ["body", []],
      ["p", [["id", "asdfasdf"]]],
    ]);

    parser.write("<!-- This is a comment -->\nParagraph 1\n</p></body></html>\n");
    expect(document.comments).toEqual([" This is a comment "]);
    parser.finish();
  });

  it("chevron_partial_html", () => {
    parser.write('<p id="asdfasdf">\n');

    parser.write("    <!-- This is a comment -->\n    Paragraph 1\n  </p>\n");
    expect(document.comments).toEqual([" This is a comment "]);
    parser.finish();
  });

  it("chevron", () => {
    parser.write('<p id="asdfasdf">\n  <!-- This is a comment -->\n  Paragraph 1\n</p>\n');
    parser.finish();
    expect(document.comments).toEqual([" This is a comment "]);
  });

  // BLOCKED: nokogiri-html4-sax-parser-context-and-xml-push-parser
  it.skip("default_options", () => {
    expect((parser as unknown as { options: number }).options).toBe(0);
  });
});
