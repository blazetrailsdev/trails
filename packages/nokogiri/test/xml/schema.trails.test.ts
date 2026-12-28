import { afterEach, describe, expect, it, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Nokogiri, XML } from "../../lib/index.js";
import type { SyntaxError } from "../../lib/index.js";

const XS = 'xmlns:xs="http://www.w3.org/2001/XMLSchema"';
const FILES: Record<string, string> = {
  "a.xsd": `<xs:schema ${XS} targetNamespace="a" xmlns:b="b"><xs:import namespace="b" schemaLocation="sub/b.xsd"/><xs:element name="a" type="b:t"/></xs:schema>`,
  "sub/b.xsd": `<xs:schema ${XS} targetNamespace="b" xmlns:c="c"><xs:import namespace="c" schemaLocation="../c.xsd"/><xs:complexType name="t"><xs:sequence><xs:element ref="c:c"/></xs:sequence></xs:complexType></xs:schema>`,
  "c.xsd": `<xs:schema ${XS} targetNamespace="c"><xs:element name="c" type="xs:integer"/></xs:schema>`,
};

describe("Nokogiri::XML::Schema (trails)", () => {
  let dir: string | null = null;

  const write = (files = FILES) => {
    dir = Dir.mktmpdir("nokogiri schema");
    Dir.mkdir(File.join(dir, "sub"));
    for (const [name, content] of Object.entries(files)) File.write(File.join(dir, name), content);
    return dir;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    if (dir !== null) FileUtils.rmRf(dir);
    dir = null;
  });

  const good = '<a xmlns="a"><c xmlns="c">1</c></a>';
  const bad = '<a xmlns="a"><c xmlns="c">x</c></a>';

  it("resolves two levels of imports against the path of a File", () => {
    const xsd = File.open(File.join(write(), "a.xsd"), "r", (file) => XML.Schema(file));
    expect(xsd.errors).toEqual([]);
    expect(xsd.validate(XML(good))).toEqual([]);
    expect(xsd.validate(XML(bad)).map((e) => (e as SyntaxError).path)).toEqual(["/*/*"]);
  });

  it("resolves imports against a file: URL", () => {
    const url = `file://${write().replaceAll(" ", "%20")}/a.xsd`;
    const xsd = XML.Schema.fromDocument(XML(FILES["a.xsd"], url));
    expect(xsd.isValid(XML(good))).toBe(true);
    expect(xsd.isValid(XML(bad))).toBe(false);
  });

  it("raises when an imported file is missing, and names it", () => {
    const { "c.xsd": _c, ...files } = FILES;
    const path = File.join(write(files), "a.xsd");
    expect(() => File.open(path, "r", (file) => XML.Schema(file))).toThrow(/c\.xsd/);
  });

  it("reads local files only while a schema is parsed", () => {
    const path = File.join(write(), "a.xsd");
    File.open(path, "r", (file) => XML.Schema(file));
    const doc = XML(
      `<!DOCTYPE r [<!ENTITY e SYSTEM "${path}">]><r>&e;</r>`,
      null,
      null,
      XML.ParseOptions.DEFAULT_XML | XML.ParseOptions.NOENT,
    );
    expect(doc.root!.content).toBe("");
    expect(doc.toString()).not.toContain("xs:schema");
  });

  it("frees the parser context, the copied document and the error list when the schema is bad", () => {
    const doc = XML(`<xs:schema ${XS}> <xs:element name="a" type="nope"/> </xs:schema>`);
    doc.root!.children.toA();
    const libxml = Nokogiri.LibXml2!;
    const names = [
      "xmlSchemaNewDocParserCtxt",
      "xmlSchemaFreeParserCtxt",
      "xmlCopyDoc",
      "xmlFreeDoc",
    ] as const;
    const spies = names.map((name) => vi.spyOn(libxml, name));
    const loader = libxml.xmlGetExternalEntityLoader();
    expect(() => XML.Schema.fromDocument(doc)).toThrow(XML.SyntaxError);
    expect(spies.map((spy) => spy.mock.calls.length)).toEqual([1, 1, 1, 1]);
    expect(spies[1].mock.calls[0][0]).toBe(spies[0].mock.results[0].value);
    expect(spies[3].mock.calls[0][0]).toBe(spies[2].mock.results[0].value);
    expect(libxml.xmlGetExternalEntityLoader()).toBe(loader);
  });

  it("frees the validation context for a valid and an invalid document", () => {
    const xsd = XML.Schema(FILES["c.xsd"]);
    const libxml = Nokogiri.LibXml2!;
    const allocated = vi.spyOn(libxml, "xmlSchemaNewValidCtxt");
    const freed = vi.spyOn(libxml, "xmlSchemaFreeValidCtxt");
    expect(xsd.isValid(XML('<c xmlns="c">1</c>'))).toBe(true);
    expect(xsd.isValid(XML('<c xmlns="c">x</c>'))).toBe(false);
    expect(freed.mock.calls.map(([ctxt]) => ctxt)).toEqual(
      allocated.mock.results.map(({ value }) => value as number),
    );
  });

  it("takes parse options as a keyword", () => {
    const options = new XML.ParseOptions().recover();
    expect(XML.Schema(FILES["c.xsd"], { parseOptions: options }).parseOptions).toBe(options);
    expect(XML.Schema(FILES["c.xsd"], {}).parseOptions).toBe(XML.ParseOptions.DEFAULT_SCHEMA);
  });
});
