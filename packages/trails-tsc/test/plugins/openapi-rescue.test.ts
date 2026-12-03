import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getPath } from "@blazetrails/ruby-compat";
import { OpenapiFormatter, openapiDocument } from "../../lib/plugins/openapi.js";
import type { Paths } from "./openapi-fixture.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi-rescue");

function paths(): Paths {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("widgets", { only: ["show", "create", "update", "destroy"] });
    for (const action of ["scoped", "owned", "narrowed", "searched", "listed"]) {
      this.get(`widgets/${action}`, { to: `widgets#${action}` });
    }
    this.resources("gadgets", { only: ["show"] });
  });
  const routes = new RoutesInspector(set.routes()).format(new OpenapiFormatter());
  const config = ts.readConfigFile(getPath().join(fixture, "tsconfig.json"), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  return openapiDocument(program, routes).document.paths as Paths;
}

describe("openapi rescue_from", { timeout: 60_000 }, () => {
  it("adds an inherited handler's response to every action and 404 for a raising lookup", () => {
    const documented = paths();
    const statuses = (path: string, verb: string): string[] =>
      Object.keys(documented[path][verb].responses).sort();
    expect(statuses("/widgets/{id}", "get")).toEqual(["200", "404", "418", "422"]);
    expect(statuses("/widgets", "post")).toEqual(["201", "418", "422"]);
    expect(statuses("/widgets/{id}", "patch")).toEqual(["200", "404", "418", "422"]);
    expect(statuses("/widgets/{id}", "delete")).toEqual(["418", "422", "default"]);
    expect(statuses("/widgets/scoped", "get")).toEqual(["200", "404", "418", "422"]);
    expect(statuses("/widgets/owned", "get")).toEqual(["200", "404", "418", "422"]);
    expect(statuses("/widgets/narrowed", "get")).toEqual(["200", "404", "418", "422"]);
    expect(statuses("/widgets/searched", "get")).toEqual(["200", "418", "422"]);
    expect(statuses("/widgets/listed", "get")).toEqual(["200", "418", "422"]);
    expect(statuses("/gadgets/{id}", "get")).toEqual(["200", "410", "418", "422"]);
    expect(documented["/widgets/{id}"].get.responses["404"]).toEqual({ description: "404" });
    expect(documented["/widgets"].post.responses["422"]).toMatchObject({
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/Problem" },
        },
      },
    });
  });
});
