import { describe, expect, it, vi } from "vitest";
import { ArgumentError, RuntimeError, STDERR, StringIO, TypeError } from "@blazetrails/ruby-compat";
import type {} from "@blazetrails/vitest-matchers";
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
    expect(LibXML.XML.Error).toRespondTo("getHandler");
    expect(LibXML.XML.Error.getHandler.length).toBe(0);

    const savedHandler = LibXML.XML.Error.getHandler();
    LibXML.XML.Error.setHandler(() => {
      console.log("New handler");
    });
    expect(LibXML.XML.Error.getHandler()).not.toBe(savedHandler);

    /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect */
    if (savedHandler != null) {
      LibXML.XML.Error.setHandler(savedHandler);
    } else {
      LibXML.XML.Error.resetHandler();
    }
    if (savedHandler == null) {
      expect(LibXML.XML.Error.getHandler()).toBeNull();
    } else {
      expect(LibXML.XML.Error.getHandler()).toBe(savedHandler);
    }
    /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */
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

    let error: unknown;
    expect(() => {
      try {
        parser.parse();
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    expect(String(error)).toBe(" LibXML::XML::Error.");
  });

  it("double parse register handler", () => {
    LibXML.XML.Error.setHandler(() => null);
    const parser = LibXML.XML.Parser.string("<test>something</test>");
    parser.parse();

    let error: unknown;
    expect(() => {
      try {
        parser.parse();
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    expect(String(error)).toBe(" LibXML::XML::Error.");
  });

  it("libxml parser empty string", () => {
    let error: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.string(null);
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(TypeError);
    expect(String(error)).toBe("wrong argument type nil (expected String)");

    expect(() => {
      try {
        LibXML.XML.Parser.string("");
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(ArgumentError);
    expect(String(error)).toBe("Must specify a string with one or more characters");
  });

  // BLOCKED: libxml-ruby-error-domain-code-fields
  it.skip("error domain to s", () => {});

  // BLOCKED: libxml-ruby-error-domain-code-fields
  it.skip("error code to s", () => {});
});
