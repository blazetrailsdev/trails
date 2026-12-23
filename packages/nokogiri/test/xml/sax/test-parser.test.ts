import { describe, it, expect } from "vitest";
import { StringIO } from "@blazetrails/ruby-compat";
import { Document } from "../../../lib/xml/sax/document.js";
import { Parser } from "../../../lib/xml/sax/parser.js";

describe("Nokogiri::XML::SAX::Parser", () => {
  it("emits start and end document callbacks", () => {
    const events: string[] = [];
    class Handler extends Document {
      override startDocument() {
        events.push("startDocument");
      }
      override endDocument() {
        events.push("endDocument");
      }
    }
    new Parser(new Handler()).parse("<root/>");
    expect(events).toEqual(["startDocument", "endDocument"]);
  });

  it("emits startElement with attribute tuples", () => {
    const captured: [string, [string, string][]][] = [];
    class Handler extends Document {
      override startElement(name: string, attrs: ReadonlyArray<[string, string]>) {
        captured.push([name, [...attrs]]);
      }
    }
    new Parser(new Handler()).parse('<root lang="en"><child/></root>');
    expect(captured[0][0]).toBe("root");
    expect(captured[0][1]).toEqual([["lang", "en"]]);
    expect(captured[1][0]).toBe("child");
  });

  it("emits characters for text nodes", () => {
    const texts: string[] = [];
    class Handler extends Document {
      override characters(text: string) {
        texts.push(text);
      }
    }
    new Parser(new Handler()).parse("<root>hello world</root>");
    expect(texts).toContain("hello world");
    new Parser(new Handler()).parse(new StringIO("<r>\u00e9</r>"));
    expect(texts).toContain("\u00e9");
  });

  it("emits cdataBlock for CDATA sections", () => {
    const blocks: string[] = [];
    class Handler extends Document {
      override cdataBlock(text: string) {
        blocks.push(text);
      }
    }
    new Parser(new Handler()).parse("<root><![CDATA[raw & data]]></root>");
    expect(blocks).toContain("raw & data");
  });

  it("produces same content as DOM traversal", () => {
    const xml = '<items><item type="a">one</item><item type="b">two</item></items>';
    const saxResult: string[] = [];
    class Handler extends Document {
      override startElement(name: string, attrs: ReadonlyArray<[string, string]>) {
        saxResult.push(`<${name}${attrs.map(([k, v]) => ` ${k}="${v}"`).join("")}>`);
      }
      override characters(text: string) {
        saxResult.push(text);
      }
      override endElement(name: string) {
        saxResult.push(`</${name}>`);
      }
    }
    new Parser(new Handler()).parse(xml);
    expect(saxResult.join("")).toBe(
      '<items><item type="a">one</item><item type="b">two</item></items>',
    );
  });

  it("decodes entities in text content", () => {
    const texts: string[] = [];
    class Handler extends Document {
      override characters(text: string) {
        texts.push(text);
      }
    }
    new Parser(new Handler()).parse("<root>&amp;&lt;&gt;</root>");
    expect(texts.join("")).toBe("&<>");
  });

  it("emits error callback on malformed xml", () => {
    const errors: string[] = [];
    class Handler extends Document {
      override error(message: string) {
        errors.push(message);
      }
    }
    new Parser(new Handler()).parse("<unclosed");
    expect(errors.length).toBeGreaterThan(0);
  });
});
