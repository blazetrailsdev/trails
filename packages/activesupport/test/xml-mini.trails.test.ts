import type {} from "@blazetrails/vitest-matchers";
import { describe, it, expect } from "vitest";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import {
  _parseBinary,
  _parseFile,
  _parseHexBinary,
  castBackendNameToModule,
  FileLike,
  toTag,
  XmlStringBuilder,
} from "../lib/xml-mini.js";
import { fromTrustedXml } from "../lib/core-ext/hash/conversions.js";
import { toXml } from "../lib/hash-utils.js";
import * as XmlMini_REXML from "../lib/xml-mini/rexml.js";
import * as XmlMini_Nokogiri from "../lib/xml-mini/nokogiri.js";

describe("XmlMini", () => {
  it("formats an ASCII-8BIT binary value through Base64.encode64 byte for byte", () => {
    const builder = new XmlStringBuilder();
    toTag("b", new Uint8Array([0xff, 0xef]), { skipInstruct: true, builder, type: "binary" });
    expect(builder.target()).toBe('<b type="binary" encoding="base64">/+8=\n</b>');
  });

  it("_parse_hex_binary decodes hex to bytes", () => {
    expect(_parseHexBinary("48656C6C6F2C20576F726C6421")).toBe("Hello, World!");
  });

  it("_parse_binary decodes according to the entity encoding", () => {
    expect(_parseBinary("SGVsbG8=", { encoding: "base64" })).toEqualRuby("Hello");
    expect(_parseBinary("48656C6C6F", { encoding: "hex" })).toBe("Hello");
    expect(_parseBinary("48656C6C6F", { encoding: "hexBinary" })).toBe("Hello");
    expect(_parseBinary("IGNORED INPUT", {})).toBe("IGNORED INPUT");
  });

  it("_parse_file returns the decoded content decorated with FileLike", () => {
    const file = _parseFile("SGVsbG8=", { name: "logo.png", content_type: "image/png" });
    expect(file.read()).toEqualRuby("Hello");
    file.rewind();
    expect(file.string()).toEqualRuby("Hello");
    expect(file.originalFilename).toBe("logo.png");
    expect(file.contentType).toBe("image/png");
  });

  it("_parse_file falls back to the FileLike defaults", () => {
    const file = _parseFile("SGVsbG8=", {});
    expect(file.originalFilename).toBe("untitled");
    expect(file.contentType).toBe("application/octet-stream");
  });

  it("FileLike readers default until written", () => {
    const f = Object.defineProperties(
      {},
      Object.getOwnPropertyDescriptors(FileLike),
    ) as typeof FileLike;
    expect(f.originalFilename).toBe("untitled");
    f.originalFilename = "avatar.gif";
    expect(f.originalFilename).toBe("avatar.gif");
  });

  it("cast_backend_name_to_module resolves a backend by name", async () => {
    expect(await castBackendNameToModule("REXML")).toBe(XmlMini_REXML);
    expect(await castBackendNameToModule("Nokogiri")).toBe(XmlMini_Nokogiri);
  });

  it("cast_backend_name_to_module returns a module unchanged", async () => {
    expect(await castBackendNameToModule(XmlMini_REXML)).toBe(XmlMini_REXML);
  });

  it("cast_backend_name_to_module raises for an unknown backend name", async () => {
    await expect(castBackendNameToModule("NoSuchEngine")).rejects.toThrow(LoadError);
    await expect(castBackendNameToModule("NoSuchEngine")).rejects.toThrow(
      "cannot load such file -- active_support/xml_mini/nosuchengine",
    );
  });
});

describe("Hash#to_xml and a String that starts with a colon", () => {
  it("writes the text with no type", () => {
    const xml = toXml({ note: ":hi" }, { skipInstruct: true, indent: 0 });
    expect(xml).toBe("<hash><note>:hi</note></hash>");
  });

  it("types a Symbol, and reads it back as one", async () => {
    const xml = toXml({ note: Symbol.for("hi") }, { skipInstruct: true, indent: 0 });
    expect(xml).toBe('<hash><note type="symbol">hi</note></hash>');
    expect(await fromTrustedXml(xml)).toEqual({ hash: { note: Symbol.for("hi") } });
  });
});
