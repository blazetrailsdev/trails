import { describe, expect, it, vi } from "vitest";
import { TypeError } from "@blazetrails/ruby-compat";
import { Warning } from "@blazetrails/ruby-compat/kernel-warn";
import { XML } from "../../lib/index.js";

const { CDATA, Document, Element } = XML;

describe("Nokogiri::XML::CDATA", () => {
  describe(".new", () => {
    it("acts like a constructor", () => {
      const doc = new Document();
      const node = new CDATA(doc, "foo");

      expect(node).toBeInstanceOf(CDATA);
      expect(node.content).toBe("foo");
      expect(node.document).toBe(doc);
      expect(node.isCdata()).toBe(true);
      expect(node.name).toBe("#cdata-section");
    });

    it("accepts a node as the first parameter but warns about it", () => {
      const doc = new Document();
      const relatedNode = new Element("foo", doc);

      const stderr = vi.spyOn(Warning, "warn").mockReturnValue(undefined);
      let node;
      try {
        node = new CDATA(relatedNode, "foo");
        expect(stderr.mock.calls.join()).toMatch(
          /Passing a Node as the first parameter to CDATA\.new is deprecated/,
        );
      } finally {
        stderr.mockRestore();
      }
      expect(node).toBeInstanceOf(CDATA);
      expect(node.content).toBe("foo");
      expect(node.document).toBe(doc);
    });

    it("when passed nil raises TypeError", () => {
      expect(() => new CDATA(new Document(), null as never)).toThrow(TypeError);
    });

    it("does not accept anything but a string", () => {
      const doc = new Document();
      expect(() => new CDATA(doc, 1.234 as never)).toThrow(TypeError);
      expect(() => new CDATA(doc, {} as never)).toThrow(TypeError);
    });

    it("does not accept anything other than Node or Document", () => {
      expect(() => new CDATA(1234 as never, "hello world")).toThrow(TypeError);
      expect(() => new CDATA("asdf" as never, "hello world")).toThrow(
        new TypeError("expected first parameter to be a Nokogiri::XML::Document, received String"),
      );
      expect(() => new CDATA({} as never, "hello world")).toThrow(TypeError);
      expect(() => new CDATA(null as never, "hello world")).toThrow(TypeError);
    });
  });

  it("supports #content and #content=", () => {
    const doc = new Document();
    const node = new CDATA(doc, "foo");

    expect(node.content).toBe("foo");

    node.content = "& <foo> &amp;";

    expect(node.content).toBe("& <foo> &amp;");
    expect(node.toXml()).toBe("<![CDATA[& <foo> &amp;]]>");

    node.content = "foo ]]> bar";

    expect(node.content).toBe("foo ]]> bar");
  });
});
