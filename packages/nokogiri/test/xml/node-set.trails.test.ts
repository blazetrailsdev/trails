import { describe, it, expect } from "vitest";
import { XmlDocument } from "../../lib/xml/document.js";

describe("Nokogiri::XML::NodeSet (trails)", () => {
  const doc = () => XmlDocument.parse('<root><a k="1">x</a><b>y</b><c/></root>');

  it("index, at, pop, shift, reverse and children", () => {
    const d = doc();
    const set = d.root!.children;
    expect(set.index(set.at(1))).toBe(1);
    expect(set.index(null, (n) => n.name === "c")).toBe(2);
    expect(set.at(-1)!.name).toBe("c");
    expect(set.reverse().map((n) => n.name)).toEqual(["c", "b", "a"]);
    expect(set.children.map((n) => n.text)).toEqual(["x", "y"]);
    expect(set.pop()!.name).toBe("c");
    expect(set.shift()!.name).toBe("a");
    expect(set.length).toBe(1);
  });

  it("attr reads from the first node and writes to every node", () => {
    const d = doc();
    const set = d.root!.children;
    expect((set.attr("k") as { value: string }).value).toBe("1");
    set.attr("z", "2");
    expect(set.map((n) => n.get("z"))).toEqual(["2", "2", "2"]);
    set.removeAttribute("z");
    expect(set.map((n) => n.get("z"))).toEqual([null, null, null]);
  });

  it("filter, inner_text, inner_html and wrap", () => {
    const d = doc();
    const set = d.root!.children;
    expect(set.filter("b").map((n) => n.name)).toEqual(["b"]);
    expect(set.innerText).toBe("xy");
    expect(set.innerHtml()).toContain("x");
    d.css("b").wrap("<w/>");
    expect(d.at("//w/b")).toBeTruthy();
  });
});
