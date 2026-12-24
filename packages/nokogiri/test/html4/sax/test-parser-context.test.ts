import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError, Encoding, Tempfile } from "@blazetrails/ruby-compat";
import { rbWarningSAref, rbWarningSAset } from "@blazetrails/ruby-compat/kernel-warn";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { HTML4 } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

const HTML_FILE = "vendor/nokogiri/v1.19.7/test/files/tlm.html";
const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

const { Parser, ParserContext } = HTML4.SAX;

type DocParser = InstanceType<typeof Parser> & { document: Doc };

const newParser = () => new Parser(new Doc()) as DocParser;

describe("Nokogiri::HTML4::SAX::ParserContext", () => {
  describe("constructor", () => {
    describe(".new", () => {
      it("handles IO", () => {
        const ctx = new ParserContext(new StringIO("fo"), "UTF-8");
        expect(ctx).toBeTruthy();
      });

      it("handles String", () => {
        const ctx = new ParserContext("blah blah");
        expect(ctx).toBeTruthy();
      });
    });

    it(".file", async () => {
      const ctx = await ParserContext.file(HTML_FILE, "UTF-8");
      const parser = newParser();
      ctx.parseWith(parser);

      expect(parser.document.startDocumentCalled).toBeTruthy();
      expect(parser.document.endDocumentCalled).toBeTruthy();
    });

    it("gracefully handles invalid types", async () => {
      expect(() => new ParserContext(0xcafecafe as never)).toThrow(TypeError);
      expect(() => ParserContext.memory(0xcafecafe as never)).toThrow(TypeError);
      expect(() => ParserContext.io(0xcafecafe as never)).toThrow(TypeError);
      await expect(ParserContext.file(0xcafecafe as never)).rejects.toThrow(TypeError);
    });

    describe("encoding", () => {
      const htmlEncodingBroken2 = Uint8Array.from(
        '<html><meta charset="UTF-8">\n<body>B\xF6hnhardt</body>\n',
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
          const pc = ParserContext.io(new StringIO(htmlEncodingBroken2), "ISO-8859-1");
          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        });

        it("supports passing Encoding", () => {
          const pc = ParserContext.io(new StringIO(htmlEncodingBroken2), ISO_8859_1);
          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        });

        it("supports passing libxml2 encoding id", async () => {
          let enc!: number;
          await expect(() => {
            enc = Parser.ENCODINGS["ISO-8859-1"];
          }).toOutput(/deprecated/, "stderr");

          let pc!: InstanceType<typeof ParserContext>;
          await expect(() => {
            pc = ParserContext.io(new StringIO(htmlEncodingBroken2), enc);
          }).toOutput(/deprecated/, "stderr");

          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        });
      });

      describe(".memory", () => {
        it("supports passing encoding name", () => {
          const pc = ParserContext.memory(htmlEncodingBroken2, "ISO-8859-1");
          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        });

        it("supports passing Encoding", () => {
          const pc = ParserContext.memory(htmlEncodingBroken2, ISO_8859_1);
          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        });
      });

      describe(".file", () => {
        let file: Tempfile;

        beforeEach(() => {
          file = Tempfile.new();
          file.write(htmlEncodingBroken2);
          file.close();
        });

        it("supports passing encoding name", async () => {
          const pc = await ParserContext.file(file.path()!, "ISO-8859-1");
          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        });

        it("supports passing Encoding", async () => {
          const pc = await ParserContext.file(file.path()!, ISO_8859_1);
          const parser = newParser();
          pc.parseWith(parser);

          expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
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
      const ctx = new ParserContext("<root/>");
      const parser = newParser();

      expect(ctx.parseWith(parser)).toBeNull();
      expect(parser.document.startDocumentCalled).toBeTruthy();
      expect(parser.document.endDocumentCalled).toBeTruthy();
    });
  });
});
