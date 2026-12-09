import { describe, it, expect } from "vitest";
import { Nodes } from "../../lib/index.js";
import type { Node } from "../../lib/nodes/node.js";

describe("TestNamedFunction (trails)", () => {
  it("function alias", () => {
    let fn = new Nodes.NamedFunction("omg", "zomg" as unknown as Node[]);
    fn = fn.as("wth");
    expect(fn.name).toBe("omg");
    expect(fn.expressions).toBe("zomg");
    expect(fn.alias).toBeInstanceOf(Nodes.SqlLiteral);
    expect(String(fn.alias)).toBe("wth");
  });

  it("construct with alias", () => {
    const fn = new Nodes.NamedFunction("omg", "zomg" as unknown as Node[], "wth");
    expect(fn.name).toBe("omg");
    expect(fn.expressions).toBe("zomg");
    expect(fn.alias).toBeInstanceOf(Nodes.SqlLiteral);
    expect(String(fn.alias)).toBe("wth");
  });
});
