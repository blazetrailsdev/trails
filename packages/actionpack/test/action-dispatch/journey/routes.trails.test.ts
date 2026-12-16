import { describe, it, expect, vi } from "vitest";
import { TransitionTable } from "../../../lib/action-dispatch/journey/gtg/transition-table.js";
import { Parser } from "../../../lib/action-dispatch/journey/parser.js";
import { Ast } from "../../../lib/action-dispatch/journey/nodes/node.js";
import { Pattern } from "../../../lib/action-dispatch/journey/path/pattern.js";
import { Route } from "../../../lib/action-dispatch/journey/route.js";
import { Routes } from "../../../lib/action-dispatch/journey/routes.js";
import type { Mapping } from "../../../lib/action-dispatch/routing/mapper.js";

function makePattern(path: string): Pattern {
  const tree = new Parser().parse(path)!;
  const ast = new Ast(tree, true);
  return new Pattern(ast, {}, "/.?", true);
}

function mappingFor(path: string): Mapping {
  return {
    makeRoute: (name: string | null) => new Route({ name, path: makePattern(path) }),
  } as unknown as Mapping;
}

describe("ActionDispatch::Journey::Routes", () => {
  it("iterates routes via for..of", () => {
    const routes = new Routes();
    routes.addRoute("a", mappingFor("/a"));
    routes.addRoute("b", mappingFor("/b"));
    const names = [...routes].map((r) => r.name);
    expect(names).toEqual(["a", "b"]);
  });

  it("size === length and last returns the last-added route", () => {
    const routes = new Routes();
    routes.addRoute("a", mappingFor("/a"));
    const second = routes.addRoute("b", mappingFor("/b"));
    expect(routes.size).toBe(2);
    expect(routes.length).toBe(2);
    expect(routes.last).toBe(second);
  });

  it("visualizer renders the anchored routes' transition table, one per distinct path", async () => {
    const routes = new Routes();
    routes.addRoute("a", mappingFor("/articles"));
    routes.addRoute("b", mappingFor("/articles"));
    routes.addRoute("c", mappingFor("/comments"));
    const spy = vi.spyOn(TransitionTable.prototype, "visualizer");
    const html = String(await routes.visualizer());
    expect(html).toContain("<title>FSM</title>");
    expect(spy.mock.calls[0][0].map((ast) => ast.toString())).toEqual(["/articles", "/comments"]);
    spy.mockRestore();
  });
});
