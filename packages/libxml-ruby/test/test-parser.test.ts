import { beforeEach, describe, expect, it } from "vitest";
import { File, StringIO, Thread, TypeError } from "@blazetrails/ruby-compat";
import { LibXML } from "../lib/libxml-ruby.js";

const RUBYNET =
  '<ruby_array uga="booga" foo="bar"><fixnum>one</fixnum><fixnum>two</fixnum></ruby_array>';

describe("TestParser", () => {
  beforeEach(() => {
    LibXML.XML.Error.setHandler(LibXML.XML.Error.QUIET_HANDLER);
  });

  it("document", async () => {
    const file = File.expandPath(File.join(import.meta.dirname, "model/bands.utf-8.xml"));
    let parser = await LibXML.XML.Parser.file(file);
    let doc = parser.parse();

    parser = LibXML.XML.Parser.document(doc);

    doc = parser.parse();

    expect(doc).toBeInstanceOf(LibXML.XML.Document);
    expect(parser.context).toBeInstanceOf(LibXML.XML.Parser.Context);
  });

  it("nil document", () => {
    let error: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.document(null);
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(TypeError);

    expect((error as TypeError).message).toBe("Must pass an LibXML::XML::Document object");
  });

  it("file", async () => {
    const file = File.expandPath(File.join(import.meta.dirname, "model/rubynet.xml"));

    const parser = await LibXML.XML.Parser.file(file);
    const doc = parser.parse();
    expect(doc).toBeInstanceOf(LibXML.XML.Document);
    expect(parser.context).toBeInstanceOf(LibXML.XML.Parser.Context);
  });

  it("noexistent file", async () => {
    let error: unknown;
    await expect(
      LibXML.XML.Parser.file("i_dont_exist.xml").catch((e: unknown) => {
        error = e;
        throw e;
      }),
    ).rejects.toThrow(LibXML.XML.Error);

    expect((error as Error).message).toMatch(/Warning: failed to load.*i_dont_exist\.xml/);
  });

  it("nil file", async () => {
    let error: unknown;
    await expect(
      LibXML.XML.Parser.file(null).catch((e: unknown) => {
        error = e;
        throw e;
      }),
    ).rejects.toThrow(TypeError);

    expect((error as TypeError).message).toMatch(/nil into String/);
  });

  it("file encoding", async () => {
    const file = File.expandPath(File.join(import.meta.dirname, "model/bands.utf-8.xml"));
    let parser = await LibXML.XML.Parser.file(file, { encoding: "ISO-8859-1" });

    let error: unknown;
    expect(() => {
      try {
        parser.parse();
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    expect((error as Error).message).toMatch(/Fatal error:/);

    parser = await LibXML.XML.Parser.file(file, { encoding: "UTF-8" });
    const doc = parser.parse();
    expect(doc).not.toBeNull();
  });

  // BLOCKED: libxml-ruby-document-child-and-node-base-uri — XML::Document#child and XML::Node#base_uri are unported.
  it.skip("file base uri", () => {});

  it("io", async () => {
    await File.openAsync(
      File.join(import.meta.dirname, "model/rubynet.xml"),
      "r",
      async (io: File) => {
        const parser = LibXML.XML.Parser.io(io);
        expect(parser).toBeInstanceOf(LibXML.XML.Parser);

        const doc = parser.parse();
        expect(doc).toBeInstanceOf(LibXML.XML.Document);
        expect(parser.context).toBeInstanceOf(LibXML.XML.Parser.Context);
      },
    );
  });

  it("io gc", async () => {
    let file: File | null = await File.openAsync(
      File.join(import.meta.dirname, "model/rubynet.xml"),
      "r",
    );
    const parser = LibXML.XML.Parser.io(file);
    // eslint-disable-next-line no-useless-assignment -- the Ruby test drops its reference before GC.start
    file = null;
    expect(parser.parse()).toBeTruthy();
  });

  it("nil io", () => {
    let error: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.io(null as never);
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(TypeError);

    expect((error as TypeError).message).toBe("Must pass in an IO object");
  });

  it("string io", () => {
    const stringIo = new StringIO(RUBYNET);
    const parser = LibXML.XML.Parser.io(stringIo);

    const doc = parser.parse();
    expect(doc).toBeInstanceOf(LibXML.XML.Document);
    expect(parser.context).toBeInstanceOf(LibXML.XML.Parser.Context);
  });

  it("string io thread", async () => {
    const data = await File.readAsync(File.join(import.meta.dirname, "model/rubynet.xml"));
    const thread = new Thread(() => {
      const stringIo = new StringIO(data);
      const parser = LibXML.XML.Parser.io(stringIo);

      const doc = parser.parse();
      expect(doc).toBeInstanceOf(LibXML.XML.Document);
      expect(parser.context).toBeInstanceOf(LibXML.XML.Parser.Context);
    });

    await thread.join();
    expect(true).toBeTruthy();
  });

  it("string", () => {
    const str = RUBYNET;

    const parser = LibXML.XML.Parser.string(str);
    expect(parser).toBeInstanceOf(LibXML.XML.Parser);

    const doc = parser.parse();
    expect(doc).toBeInstanceOf(LibXML.XML.Document);
    expect(parser.context).toBeInstanceOf(LibXML.XML.Parser.Context);
  });

  it("nil string", () => {
    let error: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.string(null);
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(TypeError);

    expect((error as TypeError).message).toBe("wrong argument type nil (expected String)");
  });

  // BLOCKED: libxml-ruby-document-xpath-context-find — XML::Document#context/#find_first need XML::XPath::Context, and XML::Parser::Options, XML::Document#child and XML::Node#base_uri are unported.
  it.skip("string options", () => {});

  // BLOCKED: libxml-ruby-document-xpath-context-find — the test reads the parsed node through XML::Document#find_first.
  it.skip("string encoding", () => {
    const xml = "      <bands>\n        <metal>m\xf6tley_cr\xfce</metal>\n      </bands>\n";
    const bytes = Uint8Array.from(xml, (c) => c.charCodeAt(0));

    let parser = new LibXML.XML.Parser(new LibXML.XML.Parser.Context(bytes));
    parser.context.encoding = "UTF-8";

    let error: unknown;
    expect(() => {
      try {
        parser.parse();
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    expect((error as Error).message).toMatch(/Fatal error:.*at :2\./s);

    parser = new LibXML.XML.Parser(new LibXML.XML.Parser.Context(bytes));
    parser.context.encoding = "ISO-8859-1";
    const doc = parser.parse();
    expect(doc.root!.content).toContain("m\u00f6tley_cr\u00fce");
  });

  // PERMANENT-SKIP: libxml2-wasm ErrorDetail carries only message, file, level, line and col (libxml2-wasm/lib/libxml2.d.mts ErrorDetail), so XML::Error#domain, #code, #str1-3 and #int1-2 cannot be read (test_parser.rb:223-268).
  it.skip("error", () => {
    let error: unknown;
    try {
      LibXML.XML.Parser.string("<foo><bar/></foz>").parse();
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error).toBeInstanceOf(LibXML.XML.Error);
    const xerror = error as InstanceType<typeof LibXML.XML.Error>;
    expect(xerror.message).toBe(
      "Fatal error: Opening and ending tag mismatch: foo line 1 and foz at :1.",
    );
    expect(xerror.level).toBe(LibXML.XML.Error.FATAL);
    expect(xerror.file).toBeNull();
    expect(xerror.line).toBe(1);
    expect(xerror.node).toBeNull();
  });

  // PERMANENT-SKIP: libxml2-wasm ErrorDetail carries only message, file, level, line and col (libxml2-wasm/lib/libxml2.d.mts ErrorDetail), so XML::Error#domain, #code, #str1-3 and #int1-2 cannot be read (test_parser.rb:223-268).
  it.skip("bad xml", () => {
    const parser = LibXML.XML.Parser.string(
      '<ruby_array uga="booga" foo="bar"<fixnum>one</fixnum><fixnum>two</fixnum></ruby_array>',
    );
    let error: unknown;
    try {
      expect(parser.parse()).not.toBeNull();
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error).toBeInstanceOf(LibXML.XML.Error);
    const xerror = error as InstanceType<typeof LibXML.XML.Error>;
    expect(xerror.message).toBe(
      "Fatal error: Couldn't find end of Start Tag ruby_array line 1 at :1.",
    );
    expect(xerror.level).toBe(LibXML.XML.Error.FATAL);
    expect(xerror.file).toBeNull();
    expect(xerror.line).toBe(1);
    expect(xerror.str2).toBeNull();
    expect(xerror.str3).toBeNull();
    expect(xerror.node).toBeNull();
  });

  // PERMANENT-SKIP: Error.set_handler is process-wide here; Node runs no second Ruby thread with its own handler slot, and libxml2-wasm reports parse errors only through XmlParseError, never through a structured-error callback (test_parser.rb:268-290).
  it.skip("errors from background thread", () => {});
});
