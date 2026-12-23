import { describe, expect, it } from "vitest";

import { Crass } from "../../lib/crass.js";
import type { Node } from "../../lib/crass/tokenizer.js";

function findNode(tree: Node[], type: string): Node | null {
  for (const node of tree) {
    if (typeof node !== "object") continue;
    if (node.node === type) return node;

    for (const key of ["value", "children", "prelude", "block", "tokens"]) {
      const child = node[key];
      if (!Array.isArray(child)) continue;
      const found = findNode(child, type);
      if (found) return found;
    }
  }

  return null;
}

function countTokenSlots(tree: Node[]): number {
  let total = 0;

  for (const node of tree) {
    if (typeof node !== "object") continue;
    for (const key of ["value", "children", "prelude", "block", "tokens"]) {
      const child = node[key];
      if (!Array.isArray(child)) continue;
      if (key === "tokens") total += child.length;
      total += countTokenSlots(child);
    }
  }

  return total;
}

describe("Crass::Parser nesting depth guard", () => {
  describe("with the default maximum depth", () => {
    it("should not raise SystemStackError on a deeply nested property value", () => {
      const depth = 3_000;
      const css = `color: ${"(".repeat(depth)}red${")".repeat(depth)}`;

      const tree = Crass.parseProperties(css);
      expect(tree).not.toBeNull();
    });

    it("should not raise SystemStackError on a deeply nested stylesheet", () => {
      const depth = 3_000;
      const css = `a { color: ${"(".repeat(depth)}red${")".repeat(depth)} }`;

      const tree = Crass.parse(css);
      expect(tree).not.toBeNull();
    });

    it("should not raise SystemStackError on a deeply nested function value", () => {
      const depth = 3_000;
      const css = `width: ${"a(".repeat(depth)}${")".repeat(depth)}`;

      const tree = Crass.parseProperties(css);
      expect(tree).not.toBeNull();
    });
  });

  describe("with a low configured maximum depth", () => {
    const options = { maximumDepth: 5 };

    for (const [openChar, closeChar] of [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ]) {
      it(`should discard \`${openChar}\` blocks nested just above the limit`, () => {
        const depth = 6;
        const css = `color: ${openChar.repeat(depth)}red${closeChar.repeat(depth)}`;

        const tree = Crass.parseProperties(css, options);

        const error = findNode(tree, "error");
        expect(error, "expected an :error node for the over-nested block").not.toBeNull();
        expect(error!.value).toEqual("maximum-depth-exceeded");
      });
    }

    it("should discard functions nested just above the limit", () => {
      const depth = 6;
      const css = `width: ${"a(".repeat(depth)}${")".repeat(depth)}`;

      const tree = Crass.parseProperties(css, options);

      const error = findNode(tree, "error");
      expect(error, "expected an :error node for the over-nested function").not.toBeNull();
      expect(error!.value).toEqual("maximum-depth-exceeded");
    });

    it("should discard over-nested blocks reached via parse_component_value", () => {
      const depth = 6;
      const css = `${"(".repeat(depth)}red${")".repeat(depth)}`;
      const parser = new Crass.Parser(css, options);

      const value = parser.parseComponentValue();

      const error = findNode([value], "error");
      expect(error, "expected an :error node for the over-nested block").not.toBeNull();
      expect(error!.value).toEqual("maximum-depth-exceeded");
    });

    it("should discard over-nested blocks reached via parse_rules", () => {
      const depth = 6;
      const css = `a { color: ${"(".repeat(depth)}red${")".repeat(depth)} }`;

      const tree = Crass.Parser.parseRules(css, options);

      const error = findNode(tree, "error");
      expect(error, "expected an :error node for the over-nested block").not.toBeNull();
      expect(error!.value).toEqual("maximum-depth-exceeded");
    });

    it("should still parse nesting at or below the limit normally", () => {
      const depth = 5;
      const css = `color: ${"(".repeat(depth)}red${")".repeat(depth)}`;

      const tree = Crass.parseProperties(css, options);
      const property = findNode(tree, "property");

      expect(property).not.toBeNull();
      expect(findNode(tree, "error")).toBeNull();
      expect(findNode(tree, "simple_block")).not.toBeNull();
    });

    it("should reset the depth counter between sibling constructs", () => {
      const depth = 6;
      const css = `color: ${"(".repeat(depth)}red${")".repeat(depth)} blue`;

      const tree = Crass.parseProperties(css, options);
      const error = findNode(tree, "error");

      expect(error).not.toBeNull();
      expect(error!.value).toEqual("maximum-depth-exceeded");
      expect(findNode(tree, "ident")).not.toBeNull();
    });
  });

  describe("with the default maximum depth value", () => {
    it("should default to a depth of 25", () => {
      expect(Crass.Parser.DEFAULT_MAXIMUM_DEPTH).toEqual(25);
    });

    it("should parse nesting at the default limit normally", () => {
      const depth = Crass.Parser.DEFAULT_MAXIMUM_DEPTH;
      const css = `color: ${"(".repeat(depth)}red${")".repeat(depth)}`;

      const tree = Crass.parseProperties(css);

      expect(findNode(tree, "error")).toBeNull();
      expect(findNode(tree, "simple_block")).not.toBeNull();
    });

    it("should discard nesting just above the default limit", () => {
      const depth = Crass.Parser.DEFAULT_MAXIMUM_DEPTH + 1;
      const css = `color: ${"(".repeat(depth)}red${")".repeat(depth)}`;

      const tree = Crass.parseProperties(css);
      const error = findNode(tree, "error");

      expect(error, "expected an :error node for the over-nested block").not.toBeNull();
      expect(error!.value).toEqual("maximum-depth-exceeded");
    });

    it("should bound retained serialization tokens for deeply nested input", () => {
      const depth = 500;
      const inner = 2_000;
      const css = `a{x:${"(".repeat(depth)}${";".repeat(inner)}${")".repeat(depth)}}`;

      const tree = Crass.parse(css);
      const slots = countTokenSlots(tree);

      expect(
        slots,
        `retained token slots (${slots}) should be bounded by the depth limit`,
      ).toBeLessThan(300_000);
    });
  });
});
