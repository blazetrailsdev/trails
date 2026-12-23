import { describe, expect, it, vi } from "vitest";
import { Encoding, Exception, StringIO } from "@blazetrails/ruby-compat";
import { SAX } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";
const { Parser, ParserContext } = SAX;
const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const broken = latin1("<?xml version='1.0' encoding='UTF-8'?>\n<content>B\xF6hnhardt</content>");

describe("XML::SAX::ParserContext", () => {
  it("constructs from an IO or a String", () => {
    expect(new ParserContext(new StringIO("fo"), "UTF-8")).toBeInstanceOf(ParserContext);
    expect(new ParserContext("blah blah")).toBeInstanceOf(ParserContext);
  });

  it("rejects invalid input, encodings and parsers", async () => {
    const bad = 0xcafecafe as never;
    expect(() => new ParserContext(bad)).toThrow("wrong argument type Integer");
    expect(() => ParserContext.io(bad)).toThrow("argument expected to respond to :read");
    expect(() => ParserContext.memory("")).toThrow("input string cannot be empty");
    expect(() => ParserContext.memory("a", "not-an-encoding")).toThrow("unknown encoding name");
    await expect(ParserContext.file(XML_FILE, "not-an-encoding")).rejects.toThrow(
      "unknown encoding name",
    );
    expect(() => ParserContext.memory("a", 99)).toThrow("Invalid libxml2 encoding id ");
    expect(() => new ParserContext("blah").parseWith(null!)).toThrow(
      "argument must be a Nokogiri::XML::SAX::Parser",
    );
  });

  it.each(["ISO-8859-1", Encoding.find("ISO-8859-1"), 10])(
    "decodes with the passed encoding",
    (enc) => {
      for (const ctx of [
        ParserContext.memory(broken, enc),
        ParserContext.io(new StringIO(broken), enc),
      ]) {
        const document = new Doc();
        expect(ctx.parseWith(new Parser(document))).toBeNull();
        expect(document.data.join("").trim()).toBe("Böhnhardt");
      }
    },
  );

  it("parses a file", async () => {
    const document = new Doc();
    await new Parser(document).parseFile(XML_FILE);
    expect(document.startDocumentCalled).toBe(true);
    expect(document.endDocumentCalled).toBe(true);
    await expect(new Parser().parseFile("no/such/file")).rejects.toThrow("No such file");
    await expect(new Parser().parseFile("vendor")).rejects.toThrow("Is a directory");
  });

  it("stops at an exception raised by a handler or the IO", () => {
    class Raiser extends Doc {
      override startElement(...args: Parameters<Doc["startElement"]>): void {
        super.startElement(...args);
        throw new Error("boom");
      }
    }
    const document = new Raiser();
    for (let i = 0; i < 50; i++) {
      expect(() => new Parser(document).parse("<a><b/><c/></a>")).toThrow("boom");
    }
    expect(document.startElements).toHaveLength(50);
    expect(document.endDocumentCalled).toBe(false);
    const io = {
      read: () => {
        throw new Exception("io");
      },
      close: () => {},
    };
    expect(() => new Parser(document).parse(io)).toThrow("io");
    const after = new Doc();
    new Parser(after).parse("<a><b/></a>");
    expect(after.endDocumentCalled).toBe(true);
  });

  it("reads and writes its options", () => {
    const pc = new ParserContext(new StringIO("<root />"), "UTF-8");
    for (const value of [false, true]) {
      pc.replaceEntities = value;
      expect(pc.replaceEntities).toBe(value);
      pc.recovery = value;
      expect(pc.recovery).toBe(value);
    }
  });
});

describe("XML::SAX::Parser", () => {
  it("reports line and column to the block's context", () => {
    const positions: [string, number | null, number | null][] = [];
    let context: InstanceType<typeof SAX.ParserContext>;
    class Counter extends SAX.Document {
      override startElement(name: string): void {
        positions.push([name, context.line, context.column]);
      }
    }
    new SAX.Parser(new Counter()).parse(
      "<hello>\n\nworld\n<inter>\n    <net>\n    </net>\n</inter>\n\n</hello>\n",
      (ctx) => {
        context = ctx;
      },
    );
    expect(positions).toEqual([
      ["hello", 1, 7],
      ["inter", 4, 7],
      ["net", 5, 9],
    ]);
  });

  it("reports the declaration, namespaces, references, instructions and errors", () => {
    const document = new Doc();
    const namespaced = vi.spyOn(document, "startElementNamespace");
    new SAX.Parser(document).parse(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><!DOCTYPE r [<!ENTITY e "v">]>' +
        '<x:r xmlns:x="u" x:a="1" b=""><?pi do?>&e;&nope;</x:r>',
    );
    expect(document.xmldecls).toEqual(["1.0", "UTF-8", "yes"]);
    expect(namespaced.mock.calls[0][1]!.map((a) => a.toA())).toEqual([
      ["a", "x", "u", "1"],
      ["b", null, null, ""],
    ]);
    expect(document.startElements).toEqual([
      [
        "x:r",
        [
          ["xmlns:x", "u"],
          ["x:a", "1"],
          ["b", ""],
        ],
      ],
    ]);
    expect(document.processingInstructions).toEqual([["pi", "do"]]);
    expect(document.references[0]).toEqual(["e", "v"]);
    expect(document.errors).toEqual(["Entity 'nope' not defined\n"]);
  });
});
