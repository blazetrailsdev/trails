import net from "node:net";
import type { AddressInfo } from "node:net";
import type {} from "@blazetrails/vitest-matchers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbWarningSAref, rbWarningSAset } from "@blazetrails/ruby-compat/kernel-warn";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { XML } from "../../lib/index.js";
import type { Document, Readable, SyntaxError } from "../../lib/index.js";
import type { ParseOptions } from "../../lib/xml/parse-options.js";

const ASSETS_DIR = "vendor/nokogiri/v1.19.7/test/files";
const PO_SCHEMA_FILE = `${ASSETS_DIR}/po.xsd`;
const PO_XML_FILE = `${ASSETS_DIR}/po.xml`;

const io = (file: File) => file as unknown as Readable;

const paths = (errors: (SyntaxError | string)[]) =>
  errors.map((error) => (error as SyntaxError).path).sort();

async function refuteNetworkConnection(
  { scheme = "http", host = "127.0.0.1", path = "/making-a-request" },
  block: (url: string) => unknown,
): Promise<void> {
  let connections = 0;
  const listener = net.createServer((socket) => {
    connections += 1;
    socket.destroy();
  });
  await new Promise<void>((resolve) => listener.listen(0, host, resolve));
  try {
    block(`${scheme}://${host}:${(listener.address() as AddressInfo).port}${path}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
  expect(connections > 0, "should not open a network connection").toBeFalsy();
}

const schemaImporting = (url: string) => `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:import namespace="test" schemaLocation="${url}"/>
</xs:schema>
`;

const schemaLocationPath = (scheme: string) =>
  /^jar:/i.test(scheme) ? "/schema.jar!/import.xsd" : "/import.xsd";

describe("TestNokogiriXMLSchema", () => {
  const deprecated = rbWarningSAref(":deprecated");
  beforeAll(() => void rbWarningSAset(":deprecated", true));
  afterAll(() => void rbWarningSAset(":deprecated", deprecated));

  describe("Nokogiri::XML::Schema", () => {
    let xsd: InstanceType<typeof XML.Schema>;

    beforeEach(() => {
      xsd = XML.Schema(File.read(PO_SCHEMA_FILE));
    });

    describe("construction", () => {
      it(".new", () => {
        const xsd = new XML.Schema(File.read(PO_SCHEMA_FILE));
        expect(xsd).toBeTruthy();
        expect(xsd).toBeInstanceOf(XML.Schema);
      });

      it(".read_memory", () => {
        const xsd = XML.Schema.readMemory(File.read(PO_SCHEMA_FILE));
        expect(xsd).toBeInstanceOf(XML.Schema);

        const doc = XML(File.read(PO_XML_FILE));
        expect(xsd.isValid(doc)).toBeTruthy();
      });

      it(".read_memory given an IO", () => {
        const xsd = File.open(PO_SCHEMA_FILE, "r", (f) => XML.Schema.readMemory(io(f)));
        expect(xsd).toBeInstanceOf(XML.Schema);

        const doc = XML(File.read(PO_XML_FILE));
        expect(xsd.isValid(doc)).toBeTruthy();
      });

      it(".from_document", () => {
        const doc = XML(io(File.open(PO_SCHEMA_FILE)));
        expect(doc).toBeTruthy();
        const xsd = XML.Schema.fromDocument(doc);
        expect(xsd).toBeInstanceOf(XML.Schema);
      });

      it("invalid_schema_do_not_raise_exceptions", () => {
        const xsd = new XML.Schema(`<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:group name="foo1">
    <xs:sequence>
      <xs:element name="bar" type="xs:boolean" />
    </xs:sequence>
  </xs:group>
  <xs:group name="foo2">
    <xs:sequence>
      <xs:element name="bar" type="xs:string" />
    </xs:sequence>
  </xs:group>
  <xs:element name="foo">
    <xs:complexType>
      <xs:choice>
        <xs:group ref="foo1"/>
        <xs:group ref="foo2"/>
      </xs:choice>
    </xs:complexType>
  </xs:element>
</xs:schema>
`);
        expect(xsd).toBeInstanceOf(XML.Schema);
      });

      it(".from_document accepts a node, but warns about it", async () => {
        const doc = XML(io(File.open(PO_SCHEMA_FILE)));
        expect(doc).toBeTruthy();

        let xsd: unknown;
        await expect(() => {
          xsd = XML.Schema.fromDocument(doc.root!);
        }).toOutput(
          /Passing a Node as the first parameter to Schema.from_document is deprecated/,
          "stderr",
        );
        expect(xsd).toBeInstanceOf(XML.Schema);
      });

      it(".from_document not accept anything other than Node or Document", () => {
        expect(() => XML.Schema.fromDocument(1234 as never)).toThrow(TypeError);
        expect(() => XML.Schema.fromDocument("asdf" as never)).toThrow(TypeError);
        expect(() => XML.Schema.fromDocument({} as never)).toThrow(TypeError);
        expect(() => XML.Schema.fromDocument(null as never)).toThrow(TypeError);
      });

      it("schema_validates_with_relative_paths", () => {
        const xsdFile = File.join(ASSETS_DIR, "foo", "foo.xsd");
        const xml = File.join(ASSETS_DIR, "valid_bar.xml");
        let doc = XML(io(File.open(xsdFile)));
        const xsd = XML.Schema.fromDocument(doc);

        doc = XML(io(File.open(xml)));
        expect(xsd.isValid(doc)).toBeTruthy();
      });

      it("parse_with_memory", () => {
        expect(xsd).toBeInstanceOf(XML.Schema);
        expect(xsd.errors.length).toBe(0);
      });

      it("schema_method_with_parse_options", () => {
        let schema = XML.Schema(File.read(PO_SCHEMA_FILE));
        expect(schema.parseOptions).toEqual(XML.ParseOptions.DEFAULT_SCHEMA);

        schema = XML.Schema(File.read(PO_SCHEMA_FILE), new XML.ParseOptions().recover());
        expect(schema.parseOptions).toEqual(new XML.ParseOptions().recover());
      });

      it("schema_new_with_parse_options", () => {
        let schema = new XML.Schema(File.read(PO_SCHEMA_FILE));
        expect(schema.parseOptions).toEqual(XML.ParseOptions.DEFAULT_SCHEMA);

        schema = new XML.Schema(File.read(PO_SCHEMA_FILE), new XML.ParseOptions().recover());
        expect(schema.parseOptions).toEqual(new XML.ParseOptions().recover());
      });

      it("schema_from_document_with_parse_options", () => {
        let schema = XML.Schema.fromDocument(XML.Document.parse(File.read(PO_SCHEMA_FILE)));
        expect(schema.parseOptions).toEqual(XML.ParseOptions.DEFAULT_SCHEMA);

        schema = XML.Schema.fromDocument(
          XML.Document.parse(File.read(PO_SCHEMA_FILE)),
          new XML.ParseOptions().recover(),
        );
        expect(schema.parseOptions).toEqual(new XML.ParseOptions().recover());
      });

      it("schema_read_memory_with_parse_options", () => {
        let schema = XML.Schema.readMemory(File.read(PO_SCHEMA_FILE));
        expect(schema.parseOptions).toEqual(XML.ParseOptions.DEFAULT_SCHEMA);

        schema = XML.Schema.readMemory(File.read(PO_SCHEMA_FILE), new XML.ParseOptions().recover());
        expect(schema.parseOptions).toEqual(new XML.ParseOptions().recover());
      });

      it("parse_with_io", () => {
        const xsd = File.open(PO_SCHEMA_FILE, "rb", (f) => {
          const xsd = XML.Schema(io(f));
          expect(xsd).toBeTruthy();
          return xsd;
        });
        expect(xsd.errors.length).toBe(0);
      });

      it("parse_with_errors", () => {
        const xml = File.read(PO_SCHEMA_FILE).replace('name="', "name=");
        expect(() => XML.Schema(xml)).toThrow(XML.SyntaxError);
      });
    });

    describe("validation", () => {
      it("validate_document", () => {
        const doc = XML(File.read(PO_XML_FILE));
        const errors = xsd.validate(doc);
        expect(errors).toBeTruthy();
        expect(errors.length).toBe(0);
      });

      it("validate_file", () => {
        const errors = xsd.validate(PO_XML_FILE);
        expect(errors).toBeTruthy();
        expect(errors.length).toBe(0);
      });

      it("validate_invalid_document", () => {
        const doc = XML(File.read(PO_XML_FILE));
        doc.css("city").unlink();

        const errors = xsd.validate(doc);
        expect(errors).toBeTruthy();
        expect(errors.length).toBe(2);
        expect(paths(errors)).toEqual([
          "/purchaseOrder/billTo/state",
          "/purchaseOrder/shipTo/state",
        ]);
      });

      it("validate_invalid_file", () => {
        const tempfile = Tempfile.new("xml");

        const doc = XML(File.read(PO_XML_FILE));
        doc.css("city").unlink();
        tempfile.write(doc.toXml());
        tempfile.close();

        const errors = xsd.validate(tempfile.path()!);
        expect(errors).toBeTruthy();
        expect(errors.length).toBe(2);
        expect(paths(errors)).toEqual([null, null]);
      });

      it("validate_non_document", () => {
        const string = File.read(PO_XML_FILE);
        expect(() => xsd.validate(string)).toThrow(ArgumentError);
      });

      it("valid?", () => {
        const validDoc = XML(File.read(PO_XML_FILE));

        const invalidDoc = XML(File.read(PO_XML_FILE).replace(/<city>[^<]*<\/city>/g, ""));

        expect(xsd.isValid(validDoc)).toBeTruthy();
        expect(xsd.isValid(invalidDoc)).toBeFalsy();
      });

      describe("error handling", () => {
        const goodXml =
          '<Contacts xmlns="http://www.example.org/contactExample"><Contact></Contact></Contacts>';
        const badXml =
          '<Contacts xmlns="http://www.example.org/wrongNs"><Contact></Contact></Contacts>';
        let schema: typeof xsd;

        beforeEach(() => {
          schema = new XML.Schema(`<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
  targetNamespace="http://www.example.org/contactExample">
  <xs:element name="Contacts"></xs:element>
</xs:schema>
`);
        });

        const withTempfile = (content: string, block: (path: string) => void) => {
          const f = Tempfile.new();
          f.write(content);
          f.close();
          block(f.path()!);
        };

        it("does not clobber @errors", () => {
          const badDoc = XML(badXml);

          expect(schema.errors).toHaveLength(0);
          expect(schema.validate(badDoc)).not.toHaveLength(0);

          expect(schema.errors).toHaveLength(0);
        });

        it("returns only the most recent document's errors", () => {
          const goodDoc = XML(goodXml);
          const badDoc = XML(badXml);

          expect(schema.validate(goodDoc)).toHaveLength(0);
          expect(schema.validate(badDoc)).not.toHaveLength(0);

          expect(schema.validate(goodDoc)).toHaveLength(0);
        });

        it("return errors for empty documents", () => {
          const doc = XML("");

          const errors = schema.validate(doc);
          expect(errors).toBeTruthy();
          expect(errors.length).toBe(1);
        });

        it("return errors for empty files", () => {
          withTempfile("", (path) => {
            const errors = schema.validate(path);
            expect(errors).toBeTruthy();
            expect(errors.length).toBe(1);
          });
        });

        it("returns errors when validating bad documents", () => {
          const doc = XML("xyz");

          const errors = schema.validate(doc);
          expect(errors).toBeTruthy();
          expect(errors.length).toBe(1);
        });

        it("returns errors when validating bad files", () => {
          withTempfile("xyz", (path) => {
            const errors = schema.validate(path);
            expect(errors).toBeTruthy();
            expect(errors.length).toBe(1);
          });
        });
      });
    });

    it("xsd_with_dtd", () => {
      Dir.chdir(File.join(ASSETS_DIR, "saml"), () => {
        expect(() => XML.Schema(File.read("xmldsig_schema.xsd"))).not.toThrow();

        expect(() => XML.Schema(File.read("saml20protocol_schema.xsd"))).not.toThrow();
      });
    });

    it("xsd_import_with_no_systemid", () => {
      const xsd = `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema
  xmlns:xs="http://www.w3.org/2001/XMLSchema"
  xmlns="http://www.w3.org/1998/Math/MathML"
  targetNamespace="http://www.w3.org/1998/Math/MathML"
>
<xs:import/>
</xs:schema>
`;

      expect(() => XML.Schema(xsd)).not.toThrow();
    });

    it("issue_1985_schema_parse_modifying_underlying_document", () => {
      const doc = `<?xml version="1.0" encoding="UTF-8" ?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="foo" type="xs:string"/>
</xs:schema>
`;

      let xsdDoc = XML(doc);
      expect(XML.Schema.fromDocument(xsdDoc)).toBeTruthy();

      xsdDoc = XML(doc);
      const child = xsdDoc.root!.children.toA().find((node) => node.isBlank())!;

      XML.Schema.fromDocument(xsdDoc);
      expect(child.toString()).toBeTruthy();
    });

    describe("CVE-2020-26247", () => {
      const networkSchemata = "http HTTP https HTTPS ftp FTP jar:http jar:https telnet".split(" ");
      const nononet = () =>
        (new XML.ParseOptions() as unknown as { nononet(): ParseOptions }).nononet();

      networkSchemata.forEach((scheme) => {
        describe(`external resource via unsupported scheme ${JSON.stringify(scheme)}`, () => {
          describe("with default parse options", () => {
            it("XML::Schema.new does not hit the network", async () => {
              await refuteNetworkConnection({ scheme, path: schemaLocationPath(scheme) }, (url) => {
                new XML.Schema(schemaImporting(url));
              });
            });

            it("XML::Schema.read_memory does not hit the network", async () => {
              await refuteNetworkConnection({ scheme, path: schemaLocationPath(scheme) }, (url) => {
                XML.Schema.readMemory(schemaImporting(url));
              });
            });
          });

          describe("with NONET turned off", () => {
            it("XML::Schema.new does not hit the network", async () => {
              await refuteNetworkConnection({ scheme, path: schemaLocationPath(scheme) }, (url) => {
                new XML.Schema(schemaImporting(url), nononet());
              });
            });

            it("XML::Schema.read_memory does not hit the network", async () => {
              await refuteNetworkConnection({ scheme, path: schemaLocationPath(scheme) }, (url) => {
                XML.Schema.readMemory(schemaImporting(url), nononet());
              });
            });
          });
        });
      });
    });

    describe("relative import against a remote document base (default parse options)", () => {
      it("XML::Schema.from_document does not hit the network", async () => {
        await refuteNetworkConnection({ path: "/import.xsd" }, (url) => {
          const base = url.replace(/import\.xsd$/, "");
          const doc: Document = XML(schemaImporting("import.xsd"), base);
          XML.Schema.fromDocument(doc);
        });
      });
    });
  });
});
