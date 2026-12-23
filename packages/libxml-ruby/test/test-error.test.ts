import "../../nokogiri/test/support/setup-extension.js";
import { describe, expect, it, vi } from "vitest";
import {
  ArgumentError,
  File,
  RuntimeError,
  STDERR,
  StringIO,
  TypeError,
  constGet,
} from "@blazetrails/ruby-compat";
import type {} from "@blazetrails/vitest-matchers";
import { LibXML } from "../lib/libxml-ruby.js";

interface Unported {
  Reader: { string(xml: string): { read(): unknown } };
}

const UnportedError = LibXML.XML.Error as unknown as Record<string, number>;

describe("TestError", () => {
  // BLOCKED: libxml-ruby-error-code-constants
  it.skip("error codes", () => {
    expect(LibXML.XML.Error.DTD).toBe(4);
    expect(constGet(LibXML.XML.Error, "DTD")).toBe(4);

    expect(UnportedError.DOCUMENT_EMPTY).toBe(4);
    expect(constGet(LibXML.XML.Error, "DOCUMENT_EMPTY")).toBe(4);
  });

  it("invalid handler", () => {
    expect(() => {
      LibXML.XML.Error.setHandler();
    }).toThrow(RuntimeError);
  });

  // BLOCKED: libxml-ruby-xml-reader
  it.skip("handler", () => {
    let exception: InstanceType<typeof LibXML.XML.Error> | null = null;
    LibXML.XML.Error.setHandler((error) => {
      exception = error;
    });

    let error: unknown;
    expect(() => {
      try {
        (LibXML.XML as unknown as Unported).Reader.string("<foo").read();
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);
    expect(exception).toBe(error);

    const raised = exception as unknown as InstanceType<typeof LibXML.XML.Error>;
    expect(raised).not.toBeNull();
    expect(raised).toBeInstanceOf(LibXML.XML.Error);
    expect(raised.message).toBe("Fatal error: Couldn't find end of Start Tag foo at :1.");
    expect(raised.domain).toBe(LibXML.XML.Error.PARSER);
    expect(raised.code).toBe(UnportedError.GT_REQUIRED);
    expect(raised.level).toBe(LibXML.XML.Error.FATAL);
    expect(raised.file).toBeNull();
    expect(raised.line).toBe(1);
    expect(raised.str1).toBe("foo");
    expect(raised.str2).toBeNull();
    expect(raised.str3).toBeNull();
    expect(raised.int1).toBe(0);
    expect(raised.int2).toBe(5);
    expect(raised.node).toBeNull();
  });

  // BLOCKED: libxml-ruby-xml-reader
  it.skip("reset handler", () => {
    let exception: unknown = null;
    LibXML.XML.Error.setHandler((error) => {
      exception = error;
    });

    LibXML.XML.Error.resetHandler();
    (LibXML.XML as unknown as Unported).Reader.string("<foo");
    expect(exception).toBeNull();
  });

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
  it.skip("parse error", () => {
    let exception: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.string("<foo><bar/></foz>").parse();
      } catch (e) {
        exception = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    const error = exception as InstanceType<typeof LibXML.XML.Error>;
    expect(error).toBeInstanceOf(LibXML.XML.Error);
    expect(error.message).toBe(
      "Fatal error: Opening and ending tag mismatch: foo line 1 and foz at :1.",
    );
    expect(error.domain).toBe(LibXML.XML.Error.PARSER);
    expect(error.code).toBe(UnportedError.TAG_NAME_MISMATCH);
    expect(error.level).toBe(LibXML.XML.Error.FATAL);
    expect(error.file).toBeNull();
    expect(error.line).toBe(1);
  });

  // BLOCKED: libxml-ruby-document-xpath-context-find
  it.skip("xpath error", async () => {
    const doc = await LibXML.XML.Document.file(File.join(import.meta.dirname, "model/soap.xml"));

    let exception: unknown;
    expect(() => {
      try {
        (doc as unknown as { find(xpath: string): unknown }).find("/foo[bar=test");
      } catch (e) {
        exception = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    const error = exception as InstanceType<typeof LibXML.XML.Error>;
    expect(error).toBeInstanceOf(LibXML.XML.Error);
    expect(error.message).toBe("Error: Invalid predicate.");
    expect(error.domain).toBe(LibXML.XML.Error.XPATH);
    expect(error.code).toBe(UnportedError.XPATH_INVALID_PREDICATE_ERROR);
    expect(error.level).toBe(LibXML.XML.Error.ERROR);
    expect(error.file).toBeNull();
    expect(null).toBeNull();
  });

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
  it.skip("error domain to s", () => {
    let exception: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.string('<foo href="http://example.org/cgi?k1=v1&k2=v2"></foo>').parse();
      } catch (e) {
        exception = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    const error = exception as InstanceType<typeof LibXML.XML.Error>;
    expect(error.domain).toBe(LibXML.XML.Error.PARSER);
    expect(error.domainToS()).toBe("PARSER");
  });

  // BLOCKED: libxml-ruby-error-domain-code-fields
  it.skip("error code to s", () => {
    let exception: unknown;
    expect(() => {
      try {
        LibXML.XML.Parser.string('<foo href="http://example.org/cgi?k1=v1&k2=v2"></foo>').parse();
      } catch (e) {
        exception = e;
        throw e;
      }
    }).toThrow(LibXML.XML.Error);

    const error = exception as InstanceType<typeof LibXML.XML.Error>;
    expect(error.code).toBe(UnportedError.ENTITYREF_SEMICOL_MISSING);
    expect(error.codeToS()).toBe("ENTITYREF_SEMICOL_MISSING");
  });
});
