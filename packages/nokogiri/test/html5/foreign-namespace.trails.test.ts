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
});
