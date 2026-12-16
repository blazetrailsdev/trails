import { describe, it, expect } from "vitest";
import { Parser } from "../../../../lib/action-dispatch/journey/parser.js";
import { Or } from "../../../../lib/action-dispatch/journey/nodes/node.js";
import { Builder } from "../../../../lib/action-dispatch/journey/gtg/builder.js";
import { Simulator, type GtgState } from "../../../../lib/action-dispatch/journey/gtg/simulator.js";

function asts(strings: string[]) {
  const parser = new Parser();
  return strings.map((s) => {
    const memo = { id: s };
    const tree = parser.parse(s)!;
    tree.each((n) => {
      n.memo = memo;
    });
    return tree;
  });
}

function tt(strings: string[]) {
  return new Builder(new Or(asts(strings))).transitionTable();
}

describe("TestBuilder", () => {
  it("following states multi", () => {
    const t = tt(["a|a"]);
    expect(t.move([0, null], "a", "a", 0, true).length / 2).toBe(1);
  });

  it("following states multi regexp", () => {
    const t = tt([":a|b"]);
    expect(t.move([0, null], "fooo", "fooo", 0, true).length / 2).toBe(1);
    expect(t.move([0, null], "b", "b", 0, true).length / 2).toBe(2);
  });

  it("multi path", () => {
    const t = tt(["/:a/d", "/b/c"]);
    const steps: Array<[number, string]> = [
      [1, "/"],
      [2, "b"],
      [2, "/"],
      [1, "c"],
    ];
    let state: GtgState = [0, null];
    for (const [exp, sym] of steps) {
      state = t.move(state, sym, sym, 0, sym !== "/");
      expect(state.length / 2).toBe(exp);
    }
  });

  it("match data ambiguous", () => {
    const t = tt([
      "/articles(.:format)",
      "/articles/new(.:format)",
      "/articles/:id/edit(.:format)",
      "/articles/:id(.:format)",
    ]);
    const sim = new Simulator(t);
    const memos = sim.memos("/articles/new", () => []);
    expect(memos.length).toBe(2);
  });

  it("match same paths", () => {
    const t = tt(["/articles/new(.:format)", "/articles/new(.:format)"]);
    const sim = new Simulator(t);
    const memos = sim.memos("/articles/new", () => []);
    expect(memos.length).toBe(2);
  });

  it("catchall", () => {
    const t = tt(["/", "/*unmatched_route"]);
    const sim = new Simulator(t);
    expect(sim.memos("/test", () => []).length).toBe(1);
    expect(sim.memos("/", () => []).length).toBe(1);
  });
});
