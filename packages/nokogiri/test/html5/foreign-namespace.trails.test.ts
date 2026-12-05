import { describe, expect, it } from "vitest";
import "../../lib/index.js";
import { HTML5 } from "../../lib/namespaces.js";

describe("HTML5 foreign namespaces", () => {
  it("declares svg and math on the root, as gumbo's lookup_or_add_ns does", () => {
    const doc = HTML5.parse("<svg><circle/></svg><math/>");
    const root = doc.root!;
    expect(root.namespaceDefinitions.map((ns) => [ns.prefix, ns.href])).toEqual([
      ["svg", "http://www.w3.org/2000/svg"],
      ["math", "http://www.w3.org/1998/Math/MathML"],
    ]);
    expect(doc.atCss("svg")!.namespace).toBe(root.namespaceDefinitions[0]);
    expect(doc.atCss("circle")!.namespace).toBe(root.namespaceDefinitions[0]);
    expect(root.namespaces).toEqual({
      "xmlns:svg": "http://www.w3.org/2000/svg",
      "xmlns:math": "http://www.w3.org/1998/Math/MathML",
    });
  });

  it("finds the predefined xml namespace rather than declaring it", () => {
    const doc = HTML5.parse(
      '<svg xml:lang="en" xlink:href="x"><a xmlns:svg="http://other"><svg/></a></svg>',
    );
    expect(doc.root!.namespaceDefinitions.map((ns) => [ns.prefix, ns.href])).toEqual([
      ["svg", "http://www.w3.org/2000/svg"],
      ["xlink", "http://www.w3.org/1999/xlink"],
    ]);
    for (const svg of doc.css("svg").toA()) {
      expect([svg.namespace!.prefix, svg.namespace!.href]).toEqual([
        "svg",
        "http://www.w3.org/2000/svg",
      ]);
    }
  });
});

describe("HTML5::Document#collect_namespaces", () => {
  it("collects the foreign namespaces declared on the root", () => {
    expect(HTML5.parse("<svg><circle/></svg><math/>").collectNamespaces()).toEqual({
      "xmlns:math": "http://www.w3.org/1998/Math/MathML",
      "xmlns:svg": "http://www.w3.org/2000/svg",
    });
  });
});
