import { describe, expect, it } from "vitest";
import { Nokogiri, type Node } from "@blazetrails/nokogiri";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Parser", () => {
  it("should translate valid entities into characters", () => {
    expect(Sanitize.fragment("&apos;&eacute;&amp;")).toBe("'é&amp;");
  });

  it("should translate orphaned ampersands into entities", () => {
    expect(Sanitize.fragment("at&t")).toBe("at&amp;t");
  });

  it("should not add newlines after tags when serializing a fragment", () => {
    expect(
      Sanitize.fragment("<div>foo\n\n<p>bar</p><div>\nbaz</div></div><div>quux</div>", {
        elements: ["div", "p"],
      }),
    ).toBe("<div>foo\n\n<p>bar</p><div>\nbaz</div></div><div>quux</div>");
  });

  it("should not have the Nokogiri 1.4.2+ unterminated script/style element bug", () => {
    expect(Sanitize.fragment("foo <script>bar")).toBe("foo ");
    expect(Sanitize.fragment("foo <style>bar")).toBe("foo ");
  });

  it('ambiguous non-tag brackets like "1 > 2 and 2 < 1" should be parsed correctly', () => {
    expect(Sanitize.fragment("1 > 2 and 2 < 1")).toBe("1 &gt; 2 and 2 &lt; 1");
    expect(Sanitize.fragment("OMG HAPPY BIRTHDAY! *<:-D")).toBe("OMG HAPPY BIRTHDAY! *&lt;:-D");
  });

  describe("when siblings are added after a node during traversal", () => {
    it("the added siblings should be traversed", () => {
      const html = `
        <div id="one">
            <div id="one_one">
                <div id="one_one_one"></div>
            </div>
            <div id="one_two"></div>
        </div>
        <div id="two">
            <div id="two_one"><div id="two_one_one"></div></div>
            <div id="two_two"></div>
        </div>
        <div id="three"></div>
      `;

      const siblings: (string | null)[] = [];

      Sanitize.fragment(html, {
        transformers: (env: { node: Node }) => {
          const name = env.node.name;

          if (name === "div") {
            env.node.addNextSibling('<b id="added_' + env.node.get("id") + '">');
          } else if (name === "b") {
            siblings.push(env.node.get("id"));
          }

          return { nodeAllowlist: [env.node] };
        },
      });

      expect(siblings).toEqual([
        "added_one_one_one",
        "added_one_one",
        "added_one_two",
        "added_one",
        "added_two_one_one",
        "added_two_one",
        "added_two_two",
        "added_two",
        "added_three",
      ]);
    });
  });
});
