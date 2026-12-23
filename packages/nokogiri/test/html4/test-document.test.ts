import { describe, expect, it } from "vitest";
import { StringIO } from "@blazetrails/ruby-compat";
import { HTML4, Nokogiri, XML } from "../../lib/index.js";

const strict = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML).norecover();

describe("Nokogiri::HTML4::Document", () => {
  it("empty_string_returns_empty_doc", () => {
    const doc = Nokogiri.HTML4("");
    expect(doc).toBeInstanceOf(HTML4.Document);
    expect(doc.root).toBeNull();
  });

  describe(".parse", () => {
    describe.each([
      ["read memory", () => "<html><body><div></foo>", null],
      ["read io", () => new StringIO("<html><body><div></foo>"), "UTF-8"],
    ])("%s", (_, input, encoding) => {
      it("raises exception on parse error", () => {
        expect(() => HTML4.parse(input(), null, encoding, strict)).toThrow(
          /Parser without recover option encountered error or warning/,
        );
      });

      it("does not raise exception on parse error", () => {
        expect(HTML4.parse(input(), null, encoding).errors.length).toBeGreaterThan(0);
      });
    });
  });
});
