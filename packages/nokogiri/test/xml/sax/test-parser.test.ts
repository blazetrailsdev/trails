import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError, Errno, Exception, File, Tempfile } from "@blazetrails/ruby-compat";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri, SAX, XML } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

type DocParser = InstanceType<typeof SAX.Parser> & { document: Doc };

const newParser = (doc = new Doc(), encoding: string | null = null) =>
  new SAX.Parser(doc, encoding) as DocParser;

describe("TestCase", () => {
  describe("Nokogiri::XML::SAX::Parser", () => {
    let parser: DocParser;

    beforeEach(() => {
      parser = newParser();
    });

    describe(".parse", () => {
      describe("passed IO (parse_io)", () => {
        it("parses an IO", () => {
          File.open(XML_FILE, "rb", (f) => {
            parser.parse(f);
          });

          expect(parser.document.cdataBlocks).not.toHaveLength(0);
        });

        it("yields the parser context", () => {
          const doc = new Doc();
          const parser = newParser(doc);
          const xml = "<foo a='&amp;b'/>";

          let blockCalled = false;
          parser.parse(new StringIO(xml), (ctx) => {
            blockCalled = true;
            ctx.replaceEntities = true;
          });

          expect(blockCalled).toBeTruthy();
          expect(doc.startElements).toEqual([["foo", [["a", "&b"]]]]);
        });
      });

      describe("passed String (parse_memory)", () => {
        it("parses a String", () => {
          parser.parse(File.read(XML_FILE));

          expect(parser.document.cdataBlocks).not.toHaveLength(0);
        });

        it("yields the parser context", () => {
          const doc = new Doc();
          const parser = newParser(doc);
          const xml = "<foo a='&amp;b'/>";

          let blockCalled = false;
          parser.parse(xml, (ctx) => {
            blockCalled = true;
            ctx.replaceEntities = true;
          });

          expect(blockCalled).toBeTruthy();

          expect(doc.startElements).toEqual([["foo", [["a", "&b"]]]]);
        });
      });
    });

    describe(".parse_file", () => {
      it("parses a file", async () => {
        await parser.parseFile(XML_FILE);

        await expect(parser.parseFile(null!)).rejects.toThrow(ArgumentError);

        await expect(parser.parseFile("")).rejects.toThrow(Errno.ENOENT);
        await expect(
          parser.parseFile(File.expandPath(File.dirname(import.meta.filename))),
        ).rejects.toThrow(Errno.EISDIR);
      });
    });

    it("handles documents without an xml decl", () => {
      const parser = newParser();

      const xml = "<root />";
      parser.parse(xml);
      expect(parser.document.startDocumentCalled).toBeTruthy();
      expect(parser.document.xmldecls).toBeNull();
    });

    for (const [decl, value] of [
      ['<?xml version="1.0" ?>', ["1.0"]],
      ['<?xml version="1.0" encoding="UTF-8" ?>', ["1.0", "UTF-8"]],
      ['<?xml version="1.0" standalone="yes"?>', ["1.0", "yes"]],
      ['<?xml version="1.0" standalone="no"?>', ["1.0", "no"]],
      ['<?xml version="1.0" encoding="UTF-8" standalone="no"?>', ["1.0", "UTF-8", "no"]],
      [
        '<?xml version="1.0" encoding="ISO-8859-1" standalone="yes"?>',
        ["1.0", "ISO-8859-1", "yes"],
      ],
    ] as const) {
      it(`parses xml decl '${decl}'`, () => {
        const parser = newParser();

        const xml = `${decl}\n<root />`;
        parser.parse(xml);
        expect(parser.document.startDocumentCalled).toBeTruthy();
        expect(parser.document.xmldecls).toEqual(value);
      });
    }

    let e!: Error;
    const reraise = (parse: () => unknown) => () => {
      try {
        parse();
      } catch (error) {
        throw (e = error as Error);
      }
    };

    it("raises an error on empty content", () => {
      expect(reraise(() => parser.parse(""))).toThrow(RuntimeError);
      expect(e.message).toBe("input string cannot be empty");
    });

    it("handles invalid types gracefully", () => {
      expect(reraise(() => parser.parse(null!))).toThrow(TypeError);
      expect(e.message).toBe("wrong argument type nil (expected String)");

      expect(reraise(() => parser.parseMemory(null!))).toThrow(TypeError);
      expect(e.message).toBe("wrong argument type nil (expected String)");

      expect(reraise(() => new SAX.Parser().parse(0xcafecafe as never))).toThrow(TypeError);
      expect(e.message).toBe("wrong argument type Integer (expected String)");

      expect(reraise(() => new SAX.Parser().parseMemory(0xcafecafe as never))).toThrow(TypeError);
      expect(e.message).toBe("wrong argument type Integer (expected String)");

      expect(reraise(() => new SAX.Parser().parseIo(0xcafecafe as never))).toThrow(TypeError);
      expect(e.message).toBe("argument expected to respond to :read");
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

    it("preserves the order of namespace decls", () => {
      parser.parse(`<root xmlns:foo='http://foo.example.com/' xmlns='http://example.com/'>
  <a foo:bar='hello' />
</root>
`);

      expect(parser.document.startElementsNamespace!.length).toBe(2);

      const el = parser.document.startElementsNamespace![0];
      const namespaces = el.at(-1) as [string | null, string][];

      expect(namespaces[0]).toEqual(["foo", "http://foo.example.com/"]);
      expect(namespaces.at(-1)).toEqual([null, "http://example.com/"]);
    });

    it("calls the error handler when there are parse errors", () => {
      parser.parse("<foo><bar></foo>");
      expect(parser.document.errors).toBeTruthy();
      expect(parser.document.errors).not.toHaveLength(0);
    });

    it("start_elements_namespace is called with namespaced attributes", () => {
      parser.parse(`<root xmlns:foo='http://foo.example.com/'>
  <foo:a foo:bar='hello' />
</root>
`);

      expect(parser.document.startElementsNamespace).toMatchObject([
        ["root", [], null, null, [["foo", "http://foo.example.com/"]]],
        [
          "a",
          [
            expect.toSatisfy((a) =>
              new SAX.Parser.Attribute("bar", "foo", "http://foo.example.com/", "hello").eql(a),
            ),
          ],
          "foo",
          "http://foo.example.com/",
          [],
        ],
      ]);
    });

    it("start_element is called with namespace declarations", () => {
      parser.parse(`<root xmlns:foo='http://foo.example.com/' xmlns='http://example.com/'>
</root>
`);

      expect(parser.document.startElements).not.toHaveLength(0);

      const elm = parser.document.startElements![0];

      expect(elm[0]).toBe("root");
      expect(elm[1]).toContainEqual(["xmlns:foo", "http://foo.example.com/"]);
      expect(elm[1]).toContainEqual(["xmlns", "http://example.com/"]);
    });

    it("start_element and end_element are called without namespaces", () => {
      parser.parse(`<root xmlns:foo='http://foo.example.com/' xmlns='http://example.com/'>
  <foo:bar foo:quux="xxx">hello world</foo:bar>
</root>
`);

      expect(parser.document.startElements).toMatchObject([
        [
          "root",
          [
            ["xmlns:foo", "http://foo.example.com/"],
            ["xmlns", "http://example.com/"],
          ],
        ],
        ["foo:bar", [["foo:quux", "xxx"]]],
      ]);

      expect(parser.document.endElements).toMatchObject([["foo:bar"], ["root"]]);
    });

    describe("encoding", () => {
      const latin1 = (string: string) => Uint8Array.from(string, (c) => c.charCodeAt(0));
      const xmlEncodingIso8859 = latin1(
        "<?xml version='1.0' encoding='ISO-8859-1'?>\n<content>B\xF6hnhardt</content>",
      );
      const xmlEncodingBroken =
        "<?xml version='1.0' encoding='ISO-8859-1'?>\n<content>Böhnhardt</content>";
      const xmlEncodingBroken2 = latin1(
        "<?xml version='1.0' encoding='UTF-8'?>\n<content>B\xF6hnhardt</content>",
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
        parser.parse(xmlEncodingIso8859);

        expect(parser.document.data!.join("")).toBe("Böhnhardt");
      });

      it("overrides the ISO-8859-1 document's encoding when set via initializer", () => {
        let parser = newParser();
        parser.parse(xmlEncodingBroken);

        expect(parser.document.data!.join("")).toBe("BÃ¶hnhardt");

        parser = newParser(new Doc(), "UTF-8");
        parser.parse(xmlEncodingBroken);

        expect(parser.document.data!.join("")).toBe("Böhnhardt");
      });

      it("overrides the UTF-8 document's encoding when set via initializer", () => {
        let parser = newParser();
        parser.parse(xmlEncodingBroken2);

        expect(parser.document.errors.some((e) => /Invalid byte/.test(e))).toBeTruthy();

        parser = newParser(new Doc(), "ISO-8859-1");
        parser.parse(xmlEncodingBroken2);

        expect(parser.document.data!.join("")).toBe("Böhnhardt");
        expect(parser.document.errors.some((e) => /Invalid byte/.test(e))).toBeFalsy();
      });

      it("can be set via parse_io", () => {
        let parser = newParser();
        parser.parseIo(new StringIO(xmlEncodingBroken), "UTF-8");

        expect(parser.document.data!.join("")).toBe("Böhnhardt");

        parser = newParser();
        parser.parseIo(new StringIO(xmlEncodingBroken2), "ISO-8859-1");

        expect(parser.document.data!.join("")).toBe("Böhnhardt");
      });

      it("can be set via parse_memory", () => {
        let parser = newParser();
        parser.parseMemory(xmlEncodingBroken, "UTF-8");

        expect(parser.document.data!.join("")).toBe("Böhnhardt");

        parser = newParser();
        parser.parseMemory(xmlEncodingBroken2, "ISO-8859-1");

        expect(parser.document.data!.join("")).toBe("Böhnhardt");
      });
    });

    it("error strings are UTF-8", () => {
      const doc = XML("<foo><bar></foo>");

      expect(doc.errors).toBeTruthy();

      parser.parse("<foo><bar></foo>");

      expect(parser.document.errors).toBeTruthy();
      expect(parser.document.errors).not.toHaveLength(0);

      for (const error of doc.errors) {
        expect(rbObjEncoding(error.message).name).toBe("UTF-8");
      }

      expect(parser.document.errors.length).toBe(doc.errors.length);
    });

    it("parse_io with encoding", () => {
      const parser = newParser(new Doc(), "UTF-8");
      parser.parseIo(new StringIO("<root/>"), "ASCII");

      expect(parser.encoding).toBe("UTF-8");
    });

    for (const encoding of ["UTF-8", "utf-8"]) {
      it(`parses with encoding "${encoding}"`, () => {
        File.open(XML_FILE, "rb", (f) => {
          parser.parseIo(f, encoding);
        });
        expect(parser.document.cdataBlocks).not.toHaveLength(0);

        let called = false;
        for (const thing of parser.document.startElements!.flat(Infinity) as string[]) {
          expect(rbObjEncoding(thing).name).toBe("UTF-8");
          called = true;
        }
        expect(called).toBeTruthy();

        called = false;
        for (const thing of parser.document.endElements!.flat(Infinity) as string[]) {
          expect(rbObjEncoding(thing).name).toBe("UTF-8");
          called = true;
        }
        expect(called).toBeTruthy();

        called = false;
        for (const thing of parser.document.data!) {
          expect(rbObjEncoding(thing).name).toBe("UTF-8");
          called = true;
        }
        expect(called).toBeTruthy();

        called = false;
        for (const thing of parser.document.comments!) {
          expect(rbObjEncoding(thing).name).toBe("UTF-8");
          called = true;
        }
        expect(called).toBeTruthy();

        called = false;
        for (const thing of parser.document.cdataBlocks!) {
          expect(rbObjEncoding(thing).name).toBe("UTF-8");
          called = true;
        }
        expect(called).toBeTruthy();
      });
    }

    it("cdata_block is called when CDATA is parsed", () => {
      parser.parseMemory(`<p id="asdfasdf">
  <![CDATA[ This is a comment ]]>
  Paragraph 1
</p>
`);

      expect(parser.document.cdataBlocks).toEqual([" This is a comment "]);
    });

    it("comment is called when a comment is parsed", () => {
      parser.parseMemory(`<p id="asdfasdf">
  <!-- This is a comment -->
  Paragraph 1
</p>
`);

      expect(parser.document.comments).toEqual([" This is a comment "]);
    });

    it("characters is called when text is parsed", () => {
      parser.parseMemory(`<p id="asdfasdf">Paragraph 1</p>\n`);

      expect(parser.document.data).toEqual(["Paragraph 1"]);
    });

    it("end_document is called when parsing is complete", () => {
      expect(parser.document.endDocumentCalled).toBeFalsy();

      parser.parseMemory(`<p id="asdfasdf">Paragraph 1</p>\n`);

      expect(parser.document.endDocumentCalled).toBeTruthy();
    });

    it("end_element is called when an element is closed", () => {
      parser.parseMemory(`<p id="asdfasdf">Paragraph 1</p>\n`);

      expect(parser.document.endElements).toEqual([["p"]]);
    });

    it("start_element is called when an element is opened", () => {
      parser.parseMemory(`<p id="asdfasdf">Paragraph 1</p>\n`);

      expect(parser.document.startElements).toEqual([["p", [["id", "asdfasdf"]]]]);
    });

    it("start_element is called with namespace declarations", () => {
      parser.parseMemory(`<p xmlns:foo='http://foo.example.com/'>Paragraph 1</p>\n`);

      expect(parser.document.startElements).toEqual([
        ["p", [["xmlns:foo", "http://foo.example.com/"]]],
      ]);
    });

    it("processing_instruction is called when a processing instruction is parsed", () => {
      parser.parseMemory(`<?xml-stylesheet href="a.xsl" type="text/xsl"?>
<?xml version="1.0"?>
`);

      expect(parser.document.processingInstructions).toEqual([
        ["xml-stylesheet", 'href="a.xsl" type="text/xsl"'],
      ]);
    });

    it("start_element is called with attributes", () => {
      const xml = `<?xml version="1.0" ?><root><foo a="&amp;b" c="&gt;d" /></root>\n`;

      parser.parse(xml, (ctx) => {
        ctx.replaceEntities = true;
      });

      expect(parser.document.startElements).toEqual([
        ["root", []],
        [
          "foo",
          [
            ["a", "&b"],
            ["c", ">d"],
          ],
        ],
      ]);
    });

    describe("error handling", () => {
      const invalidXml = `<?xml version="1.0" ?>
<Root>
  <Data>
    <?xml version='1.0'?>
    <Item>hey</Item>
    </Data><Data>
    <Item>hey yourself</Item>
  </Data>
</Root>
`;

      it("does not recover by default", () => {
        parser.parse(invalidXml);

        expect(parser.document.startElements).toEqual([
          ["Root", []],
          ["Data", []],
        ]);
      });

      it("recovers when `recovery` is true", () => {
        parser.parse(invalidXml, (ctx) => {
          ctx.recovery = true;
        });

        expect(parser.document.startElements).toEqual([
          ["Root", []],
          ["Data", []],
          ["Item", []],
          ["Data", []],
          ["Item", []],
        ]);
      });
    });

    it("parses square brackets properly", () => {
      const xml = `<tu tuid="87dea04cf60af103ff09d1dba36ae820" segtype="block">
  <prop type="x-smartling-string-variant">en:#:home_page:#:stories:#:[6]:#:name</prop>
  <tuv xml:lang="en-US"><seg>Sandy S.</seg></tuv>
</tu>
`;
      parser.parse(xml);

      expect(parser.document.data).toContainEqual("en:#:home_page:#:stories:#:[6]:#:name");
    });

    it("handles large CDATA", () => {
      const template = (data: string) => `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ns="http://example.com">
   <soapenv:Header>
      <AuthHeader xsi:type="ns:vAuthHeader">
      <userName xsi:type="xsd:string">gorilla</userName>
      <password xsi:type="xsd:string">secret</password>
    </AuthHeader>
   </soapenv:Header>
  <soapenv:Body>
    <ns:checkToken soapenv:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
      <checkToken xsi:type="xsd:string"><![CDATA[${data}]]></checkToken>
    </ns:checkToken>
   </soapenv:Body>
</soapenv:Envelope>
`;

      const factor = 10;
      const hugeData = "a".repeat(1024 * 1024 * factor);
      const xml = new StringIO(template(hugeData));

      const handler = new Doc();
      const parser = newParser(handler);
      parser.parse(xml);

      expect(handler.errors[0]).toMatch(/CData section too big/);
    });

    it("handles parser warnings", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<doc xmlns="x">
  this element's ns definition is crafted to raise a warning
  from libxml2's SAX2.c:xmlSAX2AttributeInternal()
</doc>
`;
      parser.parse(xml);

      expect(parser.document.warnings).not.toHaveLength(0);
      expect(parser.document.warnings![0]).toMatch(/URI .* is not absolute/);
    });

    describe("entities", () => {
      it("does not replace entities by default", () => {
        let parserContext: InstanceType<typeof SAX.ParserContext> | null = null;
        parser.parse("<root></root>", (ctx) => {
          parserContext = ctx;
        });

        expect(parserContext!.replaceEntities).toBeFalsy();
      });

      describe("character references", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<root><foo>&#146;</foo><foo>&#146;</foo></root>\n`;

        for (const replaceEntities of [true, false]) {
          it(`always replace when replace_entities=${replaceEntities}`, () => {
            parser.parse(xml, (pc) => (pc.replaceEntities = replaceEntities));

            expect(parser.document.data).toEqual(["\u0092", "\u0092"]);
          });

          it(`never call #references when replace_entities=${replaceEntities}`, () => {
            parser.parse(xml, (pc) => (pc.replaceEntities = replaceEntities));

            expect(parser.document.references).toBeNull();
          });
        }
      });

      describe("predefined entities", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<root><foo>&amp;</foo><foo>&amp;</foo></root>\n`;

        for (const replaceEntities of [true, false]) {
          it(`always replace when replace_entities=${replaceEntities}`, () => {
            parser.parse(xml, (pc) => (pc.replaceEntities = replaceEntities));

            expect(parser.document.data).toEqual(["&", "&"]);
          });

          it(`never call #references when replace_entities=${replaceEntities}`, () => {
            parser.parse(xml, (pc) => (pc.replaceEntities = replaceEntities));

            expect(parser.document.references).toBeNull();
          });
        }
      });

      describe("internal entities", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE root [ <!ENTITY bar "quux"> ]>
<root><foo>&bar;</foo><foo>&bar;</foo></root>\n`;

        for (const replaceEntities of [true, false]) {
          it(`always replaces when replace_entities=${replaceEntities}`, () => {
            parser.parse(xml, (pc) => (pc.replaceEntities = replaceEntities));

            expect(parser.document.data).toEqual(["quux", "quux"]);
          });
        }

        it("does not call #references when replace_entities=true", () => {
          parser.parse(xml, (pc) => (pc.replaceEntities = true));

          expect(parser.document.references).toBeNull();
        });

        it("calls #references when replace_entities=false", () => {
          parser.parse(xml, (pc) => (pc.replaceEntities = false));

          expect(parser.document.references).toEqual([
            ["bar", "quux"],
            ["bar", "quux"],
          ]);
        });
      });

      describe("undeclared entities", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<root><foo>&bar;</foo><foo>&bar;</foo></root>\n`;

        for (const replaceEntities of [true, false]) {
          it(`does not replace undeclared entities when replace_entities is ${replaceEntities}`, () => {
            parser.parse(xml, (pc) => {
              pc.replaceEntities = replaceEntities;
              pc.recovery = true;
            });

            expect(parser.document.data).toBeNull();
          });
        }

        it("does not call #references when replace_entities=true", () => {
          parser.parse(xml, (pc) => {
            pc.replaceEntities = true;
            pc.recovery = true;
          });

          expect(parser.document.references).toBeNull();
        });

        it("calls #references when replace_entities=false", () => {
          parser.parse(xml, (pc) => {
            pc.replaceEntities = false;
            pc.recovery = true;
          });

          expect(parser.document.references).toEqual([
            ["bar", null],
            ["bar", null],
          ]);
        });
      });

      describe("local external entities", () => {
        it("does not resolve local external entities when replace_entities is false", () => {
          Tempfile.create(undefined, undefined, (io) => {
            io.write("local-contents");
            io.close();
            const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE doc [
  <!ENTITY local SYSTEM "file:///${io.path()}">
]>
<doc><foo>&local;</foo><foo>&local;</foo></doc>\n`;
            parser.parse(xml, (pc) => (pc.replaceEntities = false));
          });

          expect(parser.document.errors).toHaveLength(0);
          expect(parser.document.data).toBeNull();
          expect(parser.document.references).toEqual([
            ["local", null],
            ["local", null],
          ]);
        });

        it("resolves local external entities when replace_entities is true", async () => {
          await Tempfile.create(undefined, undefined, async (io) => {
            io.write("local-contents");
            io.close();
            const { XmlBufferInputProvider, xmlRegisterInputProvider } = Nokogiri.LibXml2!;
            const contents = await File.binreadAsync(io.path()!);
            const provider = new XmlBufferInputProvider({ [io.path()!]: contents });
            xmlRegisterInputProvider(provider);
            const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE doc [
  <!ENTITY local SYSTEM "${io.path()}">
]>
<doc><foo>&local;</foo><foo>&local;</foo></doc>\n`;
            parser.parse(xml, (pc) => (pc.replaceEntities = true));
            provider.removeBuffer(io.path()!);
          });

          expect(parser.document.errors).toHaveLength(0);
          expect(parser.document.data).toEqual(["local-contents", "local-contents"]);
          expect(parser.document.references).toBeNull();
        });
      });

      it("does not resolve network external entities when replace_entities is false", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE doc [
  <!ENTITY remote SYSTEM "http://0.0.0.0:8080/evil.dtd">
]>
<doc><foo>&remote;</foo><foo>&remote;</foo></doc>\n`;
        parser.parse(xml, (pc) => (pc.replaceEntities = false));

        expect(parser.document.errors).toHaveLength(0);
        expect(parser.document.data).toBeNull();
        expect(parser.document.references).toEqual([
          ["remote", null],
          ["remote", null],
        ]);
      });
    });
  });
});
