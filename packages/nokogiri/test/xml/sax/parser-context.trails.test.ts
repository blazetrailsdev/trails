import { expect, it, vi } from "vitest";
import { Encoding, Exception, StringIO } from "@blazetrails/ruby-compat";
import { SAX } from "../../../lib/index.js";
import { Doc } from "../../support/doc.js";

const { Parser, ParserContext } = SAX;

it("stops at an exception raised by a handler or the IO", () => {
  const document = new Doc();
  const startElement = vi.spyOn(document, "startElement").mockImplementation(() => {
    throw new Error("boom");
  });
  for (let i = 0; i < 50; i++) {
    expect(() => new Parser(document).parse("<a><b/><c/></a>")).toThrow("boom");
  }
  expect(startElement).toHaveBeenCalledTimes(50);
  expect(document.endDocumentCalled).toBe(false);
  const io = new StringIO("<a/>");
  vi.spyOn(io, "read").mockImplementation(() => {
    throw new Exception("io");
  });
  expect(() => new Parser(document).parse(io)).toThrow("io");
  const after = new Doc();
  new Parser(after).parse("<a><b/></a>");
  expect(after.endDocumentCalled).toBe(true);
});

it("keeps the outer parser when a callback parses with the same context", () => {
  const document = new Doc();
  new Parser(document).parse("<a><b/></a>", (ctx) => {
    vi.spyOn(document, "startElement").mockImplementationOnce(() => {
      ctx.parseWith(new Parser());
    });
  });
  expect(document.startElement).toHaveBeenCalled();
});

it.each(["ISO-8859-1", Encoding.find("ISO-8859-1"), 10])("decodes with encoding %s", (enc) => {
  const xml = "<?xml version='1.0' encoding='UTF-8'?>\n<content>B\xF6hnhardt</content>";
  const bytes = Uint8Array.from(xml, (c) => c.charCodeAt(0));
  for (const input of [bytes, new StringIO(bytes)]) {
    const document = new Doc();
    expect(new ParserContext(input, enc).parseWith(new Parser(document))).toBeNull();
    expect(document.data!.join("")).toBe("Böhnhardt");
  }
});

it("sets the options of the context a block receives", () => {
  expect.assertions(2);
  new Parser(new Doc()).parse("<hello>\n\nworld\n<inter>\n</inter></hello>", (ctx) => {
    for (const value of [true, false]) {
      ctx.replaceEntities = ctx.recovery = value;
      expect([ctx.replaceEntities, ctx.recovery]).toEqual([value, value]);
    }
  });
});

it("raises for invalid input, encodings, parsers and filenames", async () => {
  expect(() => ParserContext.memory("")).toThrow("input string cannot be empty");
  expect(() => new ParserContext(1 as never)).toThrow("wrong argument type Integer");
  expect(() => ParserContext.io(1 as never)).toThrow("argument expected to respond to :read");
  expect(() => new ParserContext("a").parseWith(null!)).toThrow("argument must be a Nokogiri");
  await expect(ParserContext.file("vendor", "nonsense")).rejects.toThrow("unknown encoding name");
  expect(() => ParserContext.memory("a", 99)).toThrow("Invalid libxml2 encoding id ");
  expect(() => ParserContext.memory("a", 1.5)).toThrow("Cannot resolve 1.5 to an Encoding");
  await expect(ParserContext.file("no/such")).rejects.toThrow("failed to create xml sax parser");
  expect((await ParserContext.file("vendor")).parseWith(new Parser())).toBeNull();
  const document = new Doc();
  await new Parser(document).parseFile("vendor/nokogiri/v1.19.7/test/files/staff.xml");
  expect(document.endDocumentCalled).toBe(true);
  await expect(new Parser().parseFile("no/such/file")).rejects.toThrow("No such file");
  await expect(new Parser().parseFile("vendor")).rejects.toThrow("Is a directory");
});

it("reports a directory as libxml2 2.15 does, whose I/O error stops the parser", async () => {
  const document = new Doc();
  const error = vi.spyOn(document, "error");
  const context = await ParserContext.file("vendor");
  expect(context.parseWith(new Parser(document))).toBeNull();
  expect(error.mock.calls).toEqual([["Is a directory\n"]]);
});

it("sends each libxml2 callback to the document", () => {
  const document = new SAX.Document();
  const names = ["xmldecl", "startElement", "processingInstruction", "reference", "error"] as const;
  const [xmldecl, startElement, pi, reference, error] = names.map((n) => vi.spyOn(document, n));
  const warning = vi.spyOn(document, "warning");
  new Parser(document).parse(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><!DOCTYPE r [<!ENTITY e "v">]>' +
      '<x:r xmlns:x="u" xmlns="rel" x:a="1" b=""><?pi do?>&e;&nope;</x:r>',
  );
  expect(xmldecl).toHaveBeenCalledWith("1.0", "UTF-8", "yes");
  const attrs = Object.entries({ "xmlns:x": "u", xmlns: "rel", "x:a": "1", b: "" });
  expect(startElement).toHaveBeenCalledWith("x:r", attrs);
  expect(pi).toHaveBeenCalledWith("pi", "do");
  expect(reference).toHaveBeenCalledWith("e", "v");
  expect(error).toHaveBeenCalledWith("Entity 'nope' not defined\n");
  expect(warning).toHaveBeenCalledWith("xmlns: URI rel is not absolute\n");
});
