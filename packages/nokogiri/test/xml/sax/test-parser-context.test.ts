import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError, Encoding, StringIO, Tempfile, TypeError } from "@blazetrails/ruby-compat";
import { rbWarningSAref, rbWarningSAset } from "@blazetrails/ruby-compat/kernel-warn";
import { SAX } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";
const { Parser, ParserContext } = SAX;

type DocParser = InstanceType<typeof Parser> & { document: Doc };

const newParser = () => new Parser(new Doc()) as DocParser;

class TestCounter extends SAX.Document {
  context: InstanceType<typeof ParserContext> | null = null;
  lines: [string, number | null][] = [];
  columns: [string, number | null][] = [];

  override startElement(name: string): void {
    this.lines.push([name, this.context!.line]);
    this.columns.push([name, this.context!.column]);
  }
}

describe("Nokogiri::XML::SAX::ParserContext", () => {
  const xml = "<hello>\n\nworld\n<inter>\n    <net>\n    </net>\n</inter>\n\n</hello>\n";

  describe("constructors", () => {
    describe(".new", () => {
      it("handles IO", () => {
        const ctx = new ParserContext(new StringIO("fo"), "UTF-8");
        expect(ctx).toBeTruthy();
      });

      it("handles String", () => {
        expect(new ParserContext("blah blah")).toBeTruthy();
      });
    });

    it(".file", async () => {
      const ctx = await ParserContext.file(XML_FILE);
      const parser = newParser();
      expect(ctx.parseWith(parser)).toBeNull();
    });

    it("graceful_handling_of_invalid_types", () => {
      const invalid = 0xcafecafe as never;
      expect(() => new ParserContext(invalid)).toThrow(TypeError);
      expect(() => ParserContext.memory(invalid)).toThrow(TypeError);
      expect(() => ParserContext.io(invalid)).toThrow(TypeError);
      expect(() => ParserContext.io(invalid)).toThrow(TypeError);
    });

    describe("encoding", () => {
      const xmlEncodingBroken2 = Uint8Array.from(
        "<?xml version='1.0' encoding='UTF-8'?>\n<content>B\xF6hnhardt</content>",
        (c) => c.charCodeAt(0),
      );
      const ISO_8859_1 = Encoding.find("ISO-8859-1");

      it("gracefully handles nonsense encodings", async () => {
        expect(() => ParserContext.io(new StringIO("asdf"), "not-an-encoding")).toThrow(
          ArgumentError,
        );
        expect(() => ParserContext.memory("asdf", "not-an-encoding")).toThrow(ArgumentError);
        await expect(ParserContext.file(XML_FILE, "not-an-encoding")).rejects.toThrow(
          ArgumentError,
        );
      });

      describe(".io", () => {
        const deprecated = rbWarningSAref(":deprecated");
        beforeAll(() => void rbWarningSAset(":deprecated", true));
        afterAll(() => void rbWarningSAset(":deprecated", deprecated));

        it("supports passing encoding name", () => {
          const pc = ParserContext.io(new StringIO(xmlEncodingBroken2), "ISO-8859-1");
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });

        it("supports passing Encoding", () => {
          const pc = ParserContext.io(new StringIO(xmlEncodingBroken2), ISO_8859_1);
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });

        it("supports passing libxml2 encoding id", async () => {
          let enc!: number;
          await expect(() => {
            enc = Parser.ENCODINGS["ISO-8859-1"];
          }).toOutput(/deprecated/, "stderr");
          let pc!: InstanceType<typeof ParserContext>;
          await expect(() => {
            pc = ParserContext.io(new StringIO(xmlEncodingBroken2), enc);
          }).toOutput(/deprecated/, "stderr");
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });
      });

      describe(".memory", () => {
        it("supports passing encoding name", () => {
          const pc = ParserContext.memory(xmlEncodingBroken2, "ISO-8859-1");
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });

        it("supports passing Encoding", () => {
          const pc = ParserContext.memory(xmlEncodingBroken2, ISO_8859_1);
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });
      });

      describe(".file", () => {
        const file = () => {
          const f = Tempfile.new();
          f.write(xmlEncodingBroken2);
          f.close();
          return f;
        };

        it("supports passing encoding name", async () => {
          const pc = await ParserContext.file(file().path()!, "ISO-8859-1");
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });

        it("supports passing Encoding", async () => {
          const pc = await ParserContext.file(file().path()!, ISO_8859_1);
          const parser = newParser();
          pc.parseWith(parser);
          expect(parser.document.data!.join("")).toBe("Böhnhardt");
        });
      });
    });
  });

  describe("#parse_with", () => {
    it("raises when passed nil", () => {
      const ctx = new ParserContext("blah");
      expect(() => ctx.parseWith(null!)).toThrow(ArgumentError);
    });

    it("parses when passed a sax parser", () => {
      const ctx = new ParserContext("<root />");
      const parser = newParser();
      expect(ctx.parseWith(parser)).toBeNull();
      expect(parser.document.startDocumentCalled).toBeTruthy();
      expect(parser.document.endDocumentCalled).toBeTruthy();
    });
  });

  it("line_numbers", () => {
    const saxHandler = new TestCounter();
    new Parser(saxHandler).parse(xml, (ctx) => void (saxHandler.context = ctx));
    expect(saxHandler.lines).toEqual([
      ["hello", 1],
      ["inter", 4],
      ["net", 5],
    ]);
  });

  it("column_numbers", () => {
    const saxHandler = new TestCounter();
    new Parser(saxHandler).parse(xml, (ctx) => void (saxHandler.context = ctx));
    expect(saxHandler.columns).toEqual([
      ["hello", 7],
      ["inter", 7],
      ["net", 9],
    ]);
  });

  describe("attributes", () => {
    it("#replace_entities", () => {
      const pc = new ParserContext(new StringIO("<root />"), "UTF-8");
      pc.replaceEntities = false;
      expect(pc.replaceEntities).toBeFalsy();
      pc.replaceEntities = true;
      expect(pc.replaceEntities).toBeTruthy();
    });

    it("#recovery", () => {
      const pc = new ParserContext(new StringIO("<root />"), "UTF-8");
      pc.recovery = false;
      expect(pc.recovery).toBeFalsy();
      pc.recovery = true;
      expect(pc.recovery).toBeTruthy();
    });
  });
});
