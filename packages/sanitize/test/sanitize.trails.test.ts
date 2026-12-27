import { describe, expect, it } from "vitest";
import { HTML5, Nokogiri, XML, type Node } from "@blazetrails/nokogiri";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbEncAssociate } from "@blazetrails/ruby-compat/string/force-encoding";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize", () => {
  it("sanitizes a document, which must allow <html>", () => {
    const html = "<!DOCTYPE foo><html><b>a</b></html>";
    const message = 'When sanitizing a document, "<html>" must be allowlisted.';
    expect(() => Sanitize.document(html)).toThrow(new Sanitize.Error(message));
    expect(Sanitize.document(html, { elements: ["html"] })).toBe("<html>a</html>");
    expect(Sanitize.document(html, { allowDoctype: true, elements: ["html"] })).toBe(
      "<!DOCTYPE html><html>a</html>",
    );
  });

  it("removes unsuitable characters, and replaces bytes that are not UTF-8", () => {
    expect(Sanitize.fragment("a\u0001\ufdd0\u{1fffe}b")).toBe("ab");
    expect(Sanitize.fragment(Uint8Array.of(0x61, 0xe9))).toBe("a\ufffd");
    const utf8 = (...bytes: number[]) => rbEncAssociate(Uint8Array.from(bytes), Encoding.UTF_8);
    expect(Sanitize.fragment(utf8(0xc3, 0xa9, 0x01))).toBe("é");
    expect(() => Sanitize.fragment(utf8(0xe9))).toThrow("invalid byte sequence in UTF-8");
  });

  it("treats a name on Object.prototype as any other element name", () => {
    const html = "<constructor constructor=1>a</constructor><template><p id=x>b</p></template>";
    expect(Sanitize.fragment(html)).toBe("a b ");
    expect(Sanitize.fragment(html, { elements: ["constructor", "template", "p"] })).toBe(
      "<constructor>a</constructor><template><p>b</p></template>",
    );
  });

  it("removes a comment that cannot be written safely, and escapes CDATA", () => {
    const frag = HTML5.fragment("");
    frag.addChild(new XML.Comment(frag.document, "x--><i>"));
    frag.addChild(new XML.CDATA(frag.document, "<i>"));
    Sanitize.nodeBang(frag, { allowComments: true });
    expect(frag.toHtml()).toBe("&lt;i&gt;");
  });

  it("sanitizes what takes the place of a node a transformer replaces", () => {
    const call = ({ node, nodeName }: { node: Node; nodeName: string }) => {
      if (nodeName === "span") node.replace("<i onclick=x>a</i><script>b</script>");
    };
    for (const transformers of [{ call }, [{ call }]]) {
      expect(Sanitize.fragment("<span>", { elements: ["i"], transformers })).toBe("<i>a</i>");
    }
  });

  it("raises when a transformer answers a promise", () => {
    expect(() => Sanitize.fragment("a", { transformers: async () => null })).toThrow(TypeError);
  });
});
