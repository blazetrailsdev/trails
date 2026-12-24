import { describe, expect, it } from "vitest";
import { File, StringIO, forceEncoding } from "@blazetrails/ruby-compat";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { HTML4, Nokogiri } from "../../lib/index.js";

const ASSETS_DIR = "vendor/nokogiri/v1.19.7/test/files";
const ENCODING_HTML_FILE = `${ASSETS_DIR}/encoding.html`;
const ENCODING_XHTML_FILE = `${ASSETS_DIR}/encoding.xhtml`;
const METACHARSET_FILE = `${ASSETS_DIR}/metacharset.html`;
const NOENCODING_FILE = `${ASSETS_DIR}/noencoding.html`;
const SHIFT_JIS_HTML = `${ASSETS_DIR}/shift_jis.html`;
const SHIFT_JIS_NO_CHARSET = `${ASSETS_DIR}/shift_jis_no_charset.html`;

const BAD_CHARSET = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN"   "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html>
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=charset=UTF-8">
</head>
<body>
  <a href="http://tenderlovemaking.com/">blah!</a>
</body>
</html>
`;

describe("TestNokogiriHtmlDocument", () => {
  describe("Nokogiri::HTML4::Document", () => {
    describe("Encoding", () => {
      it("encoding", () => {
        const doc = Nokogiri.HTML4(File.open(SHIFT_JIS_HTML, "rb"));

        const hello = "こんにちは";

        expect(doc.toHtml()).toMatch(doc.encoding!);
        expect(doc.toHtml()).toMatch(hello);

        expect(doc.toHtml({ encoding: "UTF-8" })).toMatch(hello);
        expect(doc.toHtml({ encoding: "UTF-8" })).toMatch("UTF-8");
        expect(rbObjEncoding(doc.toHtml({ encoding: "UTF-8" })).name).toMatch("UTF-8");
      });

      it("encoding without charset", () => {
        const doc = Nokogiri.HTML4(File.open(SHIFT_JIS_NO_CHARSET, "r:Shift_JIS:Shift_JIS").read());

        const hello = "こんにちは";

        expect(doc.content).toMatch(hello);
        expect(doc.toHtml({ encoding: "UTF-8" })).toMatch(hello);
        expect(rbObjEncoding(doc.toHtml({ encoding: "UTF-8" })).name).toMatch("UTF-8");
      });

      it("default to encoding from string", () => {
        let doc = Nokogiri.HTML4(BAD_CHARSET);
        expect(doc.encoding).toBe("UTF-8");

        doc = Nokogiri.parse(BAD_CHARSET) as typeof doc;
        expect(doc.encoding).toBe("UTF-8");
      });

      it("encoding non utf8", () => {
        const orig = "日本語が上手です";
        for (const [enc, bytes] of [
          ["Shift_JIS", "\x93\xFA\x96{\x8C\xEA\x82\xAA\x8F\xE3\x8E\xE8\x82\xC5\x82\xB7"],
          ["EUC-JP", "\xC6\xFC\xCB\xDC\xB8\xEC\xA4\xAC\xBE\xE5\xBC\xEA\xA4\xC7\xA4\xB9"],
        ]) {
          const html = `<html>\n<meta http-equiv="Content-Type" content="text/html; charset=${enc}">\n<title xml:lang="ja">${bytes}</title></html>\n`;
          const text = HTML4.parse(
            forceEncoding(
              Uint8Array.from(html, (c) => c.charCodeAt(0)),
              enc,
            ),
          )
            .at("title")!
            .innerText();
          expect(text).toEqual(orig);
        }
      });

      it("encoding with a bad name", () => {
        const doc = Nokogiri.HTML4(BAD_CHARSET, null, "askldjfhalsdfjhlkasdfjh");
        expect(doc.css("a").map((a) => a.get("href"))).toEqual(["http://tenderlovemaking.com/"]);
      });

      it("empty doc encoding", () => {
        const encoding = "US-ASCII";
        expect(HTML4.parse(null, null, encoding).encoding).toBe(encoding);
      });

      describe("Detection", () => {
        const binread = (file: string) => File.binread(file);
        const binopen = (file: string) => File.open(file, "rb");

        it("handles both memory and IO", () => {
          const fromStream = Nokogiri.HTML4(binopen(NOENCODING_FILE));
          const fromString = Nokogiri.HTML4(binread(NOENCODING_FILE));

          expect(fromStream.toString().length).toBe(fromString.toString().length);
          expect(fromString.toString().length).toBeGreaterThan(0);
        });

        it("uses meta charset encoding when present", () => {
          const html = Nokogiri.HTML4(binopen(METACHARSET_FILE));
          expect(html.encoding).toBe("iso-2022-jp");
          expect(html.title).toBe("たこ焼き仮面");
        });

        for (const [flavor, file] of Object.entries({
          xhtml: ENCODING_XHTML_FILE,
          html: ENCODING_HTML_FILE,
        })) {
          it(`detects ${flavor} document encoding`, () => {
            const ary = (doc: ReturnType<typeof HTML4.parse>) =>
              doc.xpath("//p/text()").map((node) => node.text());
            const docFromStringEnc = Nokogiri.HTML4(binread(file), null, "Shift_JIS");
            const docFromString = Nokogiri.HTML4(binread(file));
            const docFromFileEnc = Nokogiri.HTML4(binopen(file), null, "Shift_JIS");
            const docFromFile = Nokogiri.HTML4(binopen(file));

            const title = "たこ焼き仮面";

            expect(docFromStringEnc.at("//title/text()")!.text()).toBe(title);
            expect(docFromString.at("//title/text()")!.text()).toBe(title);
            expect(docFromFileEnc.at("//title/text()")!.text()).toBe(title);
            expect(docFromFile.at("//title/text()")!.text()).toBe(title);

            const evil = Array.from({ length: 73 }, (_, i) => "超".repeat(i) + "悪い事を構想中。");

            expect(ary(docFromStringEnc)).toEqual(evil);
            expect(ary(docFromString)).toEqual(evil);
            expect(ary(docFromFileEnc)).toEqual(evil);
            expect(ary(docFromFile)).toEqual(evil);
          });
        }

        describe("error handling", () => {
          const RAW = "<html><body><div></foo>";

          for (const [flavor, input] of Object.entries({
            read_memory: RAW,
            read_io: new StringIO(RAW),
          })) {
            it(`${flavor} should handle errors`, () => {
              const doc = HTML4.parse(input);
              expect(doc.errors.length).toBeGreaterThan(0);
            });
          }
        });
      });
    });
  });
});
