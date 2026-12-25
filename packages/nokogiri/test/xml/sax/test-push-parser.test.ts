import { beforeEach, describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat";
import { SAX, XML } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

describe("Nokogiri::XML::SAX::PushParser", () => {
  let parser: InstanceType<typeof SAX.PushParser> & { document: Doc };

  let e: InstanceType<typeof XML.SyntaxError>;
  const reraise = (parse: () => unknown) => () => {
    try {
      parse();
    } catch (error) {
      throw (e = error as typeof e);
    }
  };

  beforeEach(() => {
    parser = new SAX.PushParser(new Doc()) as typeof parser;
  });

  it("exception", () => {
    expect(() => parser.write("<foo /><foo />")).toThrow(XML.SyntaxError);

    expect(() => parser.write(null)).toThrow(XML.SyntaxError);
  });

  it("early_finish", () => {
    parser.write("<foo>");
    expect(() => parser.finish()).toThrow(XML.SyntaxError);
  });

  it("write_last_chunk", () => {
    parser.write("<foo>");
    parser.write("</foo>", true);
    expect(parser.document.startElements).toEqual([["foo", []]]);
    expect(parser.document.endElements).toEqual([["foo"]]);
  });

  it("empty_doc", () => {
    parser.options |= XML.ParseOptions.RECOVER;
    parser.finish();

    expect(parser.document.startElements).toBeNull();
    expect(parser.document.endElements).toBeNull();
    expect(parser.document.errors[0]).toMatch(/Document is empty/);
    expect(parser.document.endDocumentCalled).toBeTruthy();
  });

  it("empty_doc_without_recovery", () => {
    expect(reraise(() => parser.finish())).toThrow(XML.SyntaxError);
    expect(e.message).toMatch(/Document is empty/);
  });

  it("finish_should_rethrow_last_error", () => {
    expect(reraise(() => parser.write("</foo>"))).toThrow(XML.SyntaxError);
    const expected = e;
    expect(reraise(() => parser.finish())).toThrow(XML.SyntaxError);
    const actual = e;
    expect(expected.message).toBe(actual.message);
  });

  it("should_throw_error_returned_by_document", () => {
    const doc = new Doc();
    doc.error = () => {
      throw new RuntimeError("parse error");
    };
    const parser = new SAX.PushParser(doc);

    expect(reraise(() => parser.write("</foo>"))).toThrow(RuntimeError);
    const exception = e;
    expect(exception.message).toBe("parse error");
  });

  it("writing_nil", () => {
    expect(parser.write(null)).toBe(parser);
  });

  it("end_document_called", () => {
    parser.write('<p id="asdfasdf">\n  <!-- This is a comment -->\n  Paragraph 1\n</p>\n');
    expect(parser.document.endDocumentCalled).toBeFalsy();
    parser.finish();
    expect(parser.document.endDocumentCalled).toBeTruthy();
  });

  it("start_element", () => {
    parser.write('<p id="asdfasdf">\n');

    expect(parser.document.startElements).toEqual([["p", [["id", "asdfasdf"]]]]);

    parser.write("  <!-- This is a comment -->\n  Paragraph 1\n</p>\n");
    expect(parser.document.comments).toEqual([" This is a comment "]);
    parser.finish();
  });

  it("start_element_with_namespaces", () => {
    parser.write('<p xmlns:foo="http://foo.example.com/">\n');

    expect(parser.document.startElements).toEqual([
      ["p", [["xmlns:foo", "http://foo.example.com/"]]],
    ]);

    parser.write("  <!-- This is a comment -->\n  Paragraph 1\n</p>\n");
    expect(parser.document.comments).toEqual([" This is a comment "]);
    parser.finish();
  });

  it("start_element_ns", () => {
    parser.write(
      "<stream:stream xmlns='jabber:client' xmlns:stream='http://etherx.jabber.org/streams' version='1.0' size='large'></stream:stream>\n",
    );

    expect(parser.document.startElementsNamespace!.length).toBe(1);
    const el = parser.document.startElementsNamespace![0];

    expect(el[0]).toBe("stream");
    expect(el[1]!.length).toBe(2);
    expect(el[1]!.map((x) => [x.localname, x.value])).toEqual([
      ["version", "1.0"],
      ["size", "large"],
    ]);

    expect(el[2]).toBe("stream");
    expect(el[3]).toBe("http://etherx.jabber.org/streams");
    parser.finish();
  });

  it("end_element_ns", () => {
    parser.write(
      "<stream:stream xmlns='jabber:client' xmlns:stream='http://etherx.jabber.org/streams' version='1.0'></stream:stream>\n",
    );

    expect(parser.document.endElementsNamespace).toEqual([
      ["stream", "stream", "http://etherx.jabber.org/streams"],
    ]);
    parser.finish();
  });

  it("chevron_partial_xml", () => {
    parser.write('<p id="asdfasdf">\n');

    parser.write("  <!-- This is a comment -->\n  Paragraph 1\n</p>\n");
    expect(parser.document.comments).toEqual([" This is a comment "]);
    parser.finish();
  });

  it("chevron", () => {
    parser.write('<p id="asdfasdf">\n  <!-- This is a comment -->\n  Paragraph 1\n</p>\n');
    parser.finish();
    expect(parser.document.comments).toEqual([" This is a comment "]);
  });

  it("default_options", () => {
    expect(parser.options).toBe(0);
  });

  it("recover", () => {
    parser.options |= XML.ParseOptions.RECOVER;
    parser.write("<p>\n  Foo\n  <bar>\n  Bar\n</p>\n");
    parser.finish();
    expect(parser.document.errors.length).toBeGreaterThanOrEqual(1);
    expect(parser.document.startElements).toEqual([
      ["p", []],
      ["bar", []],
    ]);
    expect(parser.document.data!.map((x) => x.replace(/\s/g, "")).join("")).toBe("FooBar");
  });

  it("broken_encoding", () => {
    parser.options |= XML.ParseOptions.RECOVER;
    parser.write(
      Uint8Array.from("<?xml version='1.0' encoding='UTF-8'?><r>Gau\xdf</r>", (c) =>
        c.charCodeAt(0),
      ),
    );
    parser.finish();

    expect(parser.document.errors.length).toBeGreaterThanOrEqual(1);

    expect(parser.document.data!.join("").startsWith("Gau")).toBeTruthy();

    expect(parser.document.endElements).toEqual([["r"]]);
  });

  it("replace_entities_attribute_behavior", () => {
    expect(parser.replaceEntities).toBeFalsy();

    parser.replaceEntities = true;
    expect(parser.replaceEntities).toBeTruthy();

    parser.replaceEntities = false;
    expect(parser.replaceEntities).toBeFalsy();
  });

  it("untouched_entities", () => {
    parser.write(
      '<p id="asdf&amp;asdf">\n  <!-- This is a comment -->\n  Paragraph 1 &amp; 2\n</p>\n',
    );
    parser.finish();
    expect(parser.document.startElements).toEqual([["p", [["id", "asdf&#38;asdf"]]]]);
    expect(parser.document.data!.join("").trim()).toBe("Paragraph 1 & 2");
  });

  it("replaced_entities", () => {
    parser.replaceEntities = true;
    parser.write(
      '<p id="asdf&amp;asdf">\n  <!-- This is a comment -->\n  Paragraph 1 &amp; 2\n</p>\n',
    );
    parser.finish();
    expect(parser.document.startElements).toEqual([["p", [["id", "asdf&asdf"]]]]);
    expect(parser.document.data!.join("").trim()).toBe("Paragraph 1 & 2");
  });
});
