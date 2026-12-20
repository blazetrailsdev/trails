import { describe, it, expect } from "vitest";
import { Parser } from "../../../lib/action-dispatch/journey/parser.js";
import { Ast } from "../../../lib/action-dispatch/journey/nodes/node.js";
import { Pattern } from "../../../lib/action-dispatch/journey/path/pattern.js";
import { Route } from "../../../lib/action-dispatch/journey/route.js";
import { Routes } from "../../../lib/action-dispatch/journey/routes.js";
import { Formatter, RouteWithParams } from "../../../lib/action-dispatch/journey/formatter.js";

describe("Formatter#generate with a request-supplied __proto__ key", () => {
  it("keeps it as an own key of params for the query string", () => {
    const tree = new Parser().parse("/posts/:id(.:format)")!;
    const route = new Route({
      name: "show",
      path: new Pattern(new Ast(tree, true), {}, "/.?", true),
      defaults: {},
    });
    const routes = new Routes([route]);
    routes.partitionRoute(route);
    const formatter = new Formatter({
      routes: () => routes,
      namedRoutes: { isKey: (n: string) => n === "show", get: () => route },
    });
    const options = JSON.parse('{"id":7,"__proto__":{"x":1},"a":2}') as Record<string, unknown>;
    const result = formatter.generate("show", options, {}) as RouteWithParams;
    expect(Object.keys(result.params)).toEqual(["__proto__", "a"]);
    expect(Object.getPrototypeOf(result.params)).toBe(Object.prototype);
  });
});
