import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError, Errno, Exception, File } from "@blazetrails/ruby-compat";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { HTML4 } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

const ASSETS_DIR = "vendor/nokogiri/v1.19.7/test/files";
const HTML_FILE = File.join(ASSETS_DIR, "tlm.html");

type DocParser = InstanceType<typeof HTML4.SAX.Parser> & { document: Doc };

const newParser = (doc = new Doc(), encoding: string | null = null) =>
  new HTML4.SAX.Parser(doc, encoding) as DocParser;

describe("TestCase", () => {
  describe("Nokogiri::HTML4::SAX::Parser", () => {
    let parser: DocParser;

    beforeEach(() => {
      parser = newParser();
    });

    it("raises an error on empty content", () => {
      let e!: Error;
      expect(() => {
        try {
          parser.parse("");
        } catch (error) {
          throw (e = error as Error);
        }
      }).toThrow(RuntimeError);
      expect(e.message).toBe("input string cannot be empty");
    });

    it("parse_empty_file", async () => {
      const emptyFileName = File.join(ASSETS_DIR, "bogus.xml");

      await expect(parser.parseFile(emptyFileName)).resolves.not.toThrow();
    });

    it("parse_file", async () => {
      await parser.parseFile(HTML_FILE);

      expect(parser.document.endElements!.length).toBe(1111);
    });

    it("parse_file_nil_argument", async () => {
      await expect(parser.parseFile(null!)).rejects.toThrow(ArgumentError);
    });

    it("parse_file_non_existent", async () => {
      await expect(parser.parseFile("there_is_no_reasonable_way_this_file_exists")).rejects.toThrow(
        Errno.ENOENT,
      );
    });

    it("parse_file_with_dir", async () => {
      await expect(parser.parseFile(File.dirname(import.meta.filename))).rejects.toThrow(
        Errno.EISDIR,
      );
    });

    it("parse_memory_nil", () => {
      expect(() => parser.parseMemory(null!)).toThrow(TypeError);
    });

    describe("encoding", () => {
      const latin1 = (string: string) => Uint8Array.from(string, (c) => c.charCodeAt(0));
      const htmlEncodingIso8859 = latin1(
        '<html><meta charset="ISO-8859-1">\n<body>B\xF6hnhardt</body>\n',
      );
      const htmlEncodingBroken = '<html><meta charset="ISO-8859-1">\n<body>Böhnhardt</body>\n';
      const htmlEncodingBroken2 = latin1(
        '<html><meta charset="UTF-8">\n<body>B\xF6hnhardt</body>\n',
      );

      it("is nil by default to indicate encoding should be autodetected", () => {
        const parser = newParser();
        expect(parser.encoding).toBeNull();
      });

      it("can be set in the initializer", () => {
        expect(newParser(new Doc(), "UTF-8").encoding).toBe("UTF-8");
        expect(newParser(new Doc(), "ISO-2022-JP").encoding).toBe("ISO-2022-JP");
      });

      it("raises when given an invalid encoding name", () => {
        expect(() =>
          newParser(new Doc(), "not an encoding").parseIo(new StringIO("<root/>")),
        ).toThrow(ArgumentError);
        expect(() => newParser(new Doc(), "not an encoding").parseMemory("<root/>")).toThrow(
          ArgumentError,
        );
        expect(() => parser.parseIo(new StringIO("<root/>"), "not an encoding")).toThrow(
          ArgumentError,
        );
        expect(() => parser.parseMemory("<root/>", "not an encoding")).toThrow(ArgumentError);
      });

      it("autodetects the encoding if not overridden", () => {
        const parser = newParser();
        parser.parse(htmlEncodingIso8859);

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
      });

      it("overrides the ISO-8859-1 document's encoding when set via initializer", () => {
        let parser = newParser();
        parser.parseMemory(htmlEncodingBroken);

        expect(parser.document.data!.join("").trim()).toBe("BÃ¶hnhardt");

        parser = newParser(new Doc(), "UTF-8");
        parser.parseMemory(htmlEncodingBroken);

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
      });

      it("overrides the UTF-8 document's encoding when set via initializer", () => {
        let parser = newParser();
        parser.parseMemory(htmlEncodingBroken2);

        expect(parser.document.errors.some((e) => /Invalid byte/.test(e))).toBeTruthy();

        parser = newParser();
        parser.parseMemory(htmlEncodingBroken2, "ISO-8859-1");

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
        expect(parser.document.errors.some((e) => /Invalid byte/.test(e))).toBeFalsy();
      });

      it("can be set via parse_io", () => {
        let parser = newParser();
        parser.parseIo(new StringIO(htmlEncodingBroken), "UTF-8");

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");

        parser = newParser();
        parser.parseIo(new StringIO(htmlEncodingBroken2), "ISO-8859-1");

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
      });

      it("can be set via parse_memory", () => {
        let parser = newParser();
        parser.parseMemory(htmlEncodingBroken, "UTF-8");

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");

        parser = newParser();
        parser.parseMemory(htmlEncodingBroken2, "ISO-8859-1");

        expect(parser.document.data!.join("").trim()).toBe("Böhnhardt");
      });
    });

    it("parse_document", () => {
      parser.parseMemory("<p>Paragraph 1</p>\n<p>Paragraph 2</p>\n");

      expect(parser.document.startElements).toEqual([
        ["html", []],
        ["body", []],
        ["p", []],
        ["p", []],
      ]);
    });

    it("parser_attributes", () => {
      const html =
        '<html>\n  <head>\n    <title>hello</title>\n  </head>\n<body>\n  <img src="face.jpg" title="daddy &amp; me">\n  <hr noshade size="2">\n</body>\n</html>\n';

      let blockCalled = false;
      parser.parse(html, (ctx) => {
        blockCalled = true;
        ctx.replaceEntities = true;
      });

      expect(blockCalled).toBeTruthy();

      const noshadeValue = ["noshade", null];

      expect(parser.document.startElements).toEqual([
        ["html", []],
        ["head", []],
        ["title", []],
        ["body", []],
        [
          "img",
          [
            ["src", "face.jpg"],
            ["title", "daddy & me"],
          ],
        ],
        ["hr", [noshadeValue, ["size", "2"]]],
      ]);
    });

    const htmlWithBrTag =
      "<html>\n  <head></head>\n  <body>\n    <div>\n      hello\n      <br>\n    </div>\n\n    <div>\n      hello again\n    </div>\n  </body>\n</html>\n";

    it("parsing_dom_error_from_string", () => {
      parser.parse(htmlWithBrTag);
      expect(parser.document.startElements!.length).toBe(6);
    });

    it("parsing_dom_error_from_io", () => {
      parser.parse(new StringIO(htmlWithBrTag));
      expect(parser.document.startElements!.length).toBe(6);
    });

    it("empty_processing_instruction", () => {
      expect(() => parser.parseMemory("<strong>this will segfault<?strong>")).not.toThrow();
    });

    it("handles invalid types gracefully", () => {
      expect(() => new HTML4.SAX.Parser().parse(0xcafecafe as never)).toThrow(TypeError);
      expect(() => new HTML4.SAX.Parser().parseMemory(0xcafecafe as never)).toThrow(TypeError);
      expect(() => new HTML4.SAX.Parser().parseIo(0xcafecafe as never)).toThrow(TypeError);
    });

    it("raises a non-standard error from the IO's read", () => {
      class Interrupt extends Exception {}
      const interruptingIo = (data: string) => ({
        read(len: number) {
          if (data === "") throw new Interrupt();
          const chunk = data.slice(0, len);
          data = data.slice(len);
          return chunk;
        },
      });

      expect(() => parser.parseIo(interruptingIo(""))).toThrow(Interrupt);
      expect(() => parser.parseIo(interruptingIo("<root>"))).toThrow(Interrupt);
    });
  });
});
