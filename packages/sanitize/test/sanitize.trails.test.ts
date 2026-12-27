import { describe, expect, it } from "vitest";
import { HTML5, Nokogiri, XML, type Node } from "@blazetrails/nokogiri";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize", () => {
  it("treats a name on Object.prototype as any other element name", () => {
    const html = "<constructor constructor=1>a</constructor><template><p id=x>b</p></template>";
    expect(Sanitize.fragment(html)).toBe("a b ");
    expect(Sanitize.fragment(html, { elements: ["constructor", "template", "p"] })).toBe(
      "<constructor>a</constructor><template><p>b</p></template>",
    );
  });

  it("replaces CDATA with escaped text", () => {
    const frag = HTML5.fragment("");
    frag.addChild(new XML.CDATA(frag.document, "<i>"));
    Sanitize.nodeBang(frag);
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
