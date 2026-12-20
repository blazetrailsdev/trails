import { describe, expect, it, vi } from "vitest";
import { ArgumentError, RuntimeError, STDERR, StringIO, TypeError } from "@blazetrails/ruby-compat";
import { LibXML } from "../lib/libxml-ruby.js";

describe("TestError", () => {
  // BLOCKED: libxml-ruby-error-code-constants
  it.skip("error codes", () => {});

  it("invalid handler", () => {
    expect(() => {
      LibXML.XML.Error.setHandler();
    }).toThrow(RuntimeError);
  });

  // BLOCKED: libxml-ruby-xml-reader
  it.skip("handler", () => {});

  // BLOCKED: libxml-ruby-xml-reader
  it.skip("reset handler", () => {});

  it("get handler", () => {
    expect(typeof LibXML.XML.Error.getHandler).toBe("function");
    expect(LibXML.XML.Error.getHandler.length).toBe(0);

    const savedHandler = LibXML.XML.Error.getHandler();
    LibXML.XML.Error.setHandler(() => {
      console.log("New handler");
    });
    expect(LibXML.XML.Error.getHandler()).not.toBe(savedHandler);

    LibXML.XML.Error.setHandler(savedHandler!);
    expect(LibXML.XML.Error.getHandler()).toBe(savedHandler);
  });

  it("verbose handler", () => {
    LibXML.XML.Error.setHandler(LibXML.XML.Error.VERBOSE_HANDLER);
    const output = new StringIO();

    const write = vi.spyOn(STDERR, "write").mockImplementation((...args) => output.write(...args));
    try {
      expect(() => LibXML.XML.Parser.string("<foo><bar/></foz>").parse()).toThrow(LibXML.XML.Error);
    } finally {
      write.mockRestore();
    }
    expect(output.string()).toBe(
      "Fatal error: Opening and ending tag mismatch: foo line 1 and foz at :1.\n",
    );
  });

  it("no handler", () => {
    LibXML.XML.Error.resetHandler();
    const output = new StringIO();

    const write = vi.spyOn(STDERR, "write").mockImplementation((...args) => output.write(...args));
    try {
      expect(() => LibXML.XML.Parser.string("<foo><bar/></foz>").parse()).toThrow(LibXML.XML.Error);
    } finally {
      write.mockRestore();
    }
    expect(output.string()).toBe("");
  });

  // BLOCKED: libxml-ruby-error-domain-code-fields
  it.skip("parse error", () => {});

  // BLOCKED: libxml-ruby-document-xpath-context-find
  it.skip("xpath error", () => {});

  it("double parse", () => {
    LibXML.XML.Error.setHandler(() => null);
    const parser = LibXML.XML.Parser.string("<test>something</test>");
    parser.parse();

    let error: unknown = null;
    try {
      parser.parse();
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LibXML.XML.Error);

    expect(String(error)).toBe(" LibXML::XML::Error.");
  });

  it("double parse register handler", () => {
    LibXML.XML.Error.setHandler(() => null);
    const parser = LibXML.XML.Parser.string("<test>something</test>");
    parser.parse();

    let error: unknown = null;
    try {
      parser.parse();
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LibXML.XML.Error);

    expect(String(error)).toBe(" LibXML::XML::Error.");
  });

  it("libxml parser empty string", () => {
    expect(() => LibXML.XML.Parser.string(null)).toThrow(TypeError);
    expect(() => LibXML.XML.Parser.string(null)).toThrow(
      "wrong argument type nil (expected String)",
    );

    expect(() => LibXML.XML.Parser.string("")).toThrow(ArgumentError);
    expect(() => LibXML.XML.Parser.string("")).toThrow(
      "Must specify a string with one or more characters",
    );
  });

  // BLOCKED: libxml-ruby-error-domain-code-fields
  it.skip("error domain to s", () => {});

  // BLOCKED: libxml-ruby-error-domain-code-fields
  it.skip("error code to s", () => {});
});
