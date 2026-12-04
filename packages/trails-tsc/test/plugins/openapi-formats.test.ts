import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getPath } from "@blazetrails/ruby-compat";
import { OpenapiFormatter, jbuilderTemplates, openapiDocument } from "../../lib/plugins/openapi.js";
import type { Paths } from "./openapi-fixture.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi-formats");

async function generate(): Promise<ReturnType<typeof openapiDocument>> {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("gizmos", { only: ["index", "show", "create", "update", "destroy"] });
    this.get("gizmos/edit", { to: "gizmos#edit" });
    this.get("gizmos/new", { to: "gizmos#new" });
    this.resources("widgets", { only: ["show"] });
    this.resources("gadgets", { only: ["show"] });
    this.resources("doodads", { only: ["show"] });
  });
  const routes = new RoutesInspector(set.routes()).format(new OpenapiFormatter());
  const config = ts.readConfigFile(getPath().join(fixture, "tsconfig.json"), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  const templates = await jbuilderTemplates(getPath().join(fixture, "app/views"));
  return openapiDocument(program, routes, undefined, [], templates);
}

describe("openapi respond_to and jbuilder", { timeout: 60_000 }, () => {
  it("splits a respond_to block's format arms and documents jbuilder renders", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    const create = paths["/gizmos"].post.responses;
    expect(Object.keys(create).sort()).toEqual(["201", "302"]);
    expect(create["201"]).toMatchObject({ content: { "application/json": { schema: {} } } });
    expect(create["302"]).not.toHaveProperty("content");

    const update = paths["/gizmos/{id}"].patch.responses;
    expect(update["422"]).toEqual({ description: "422" });
    expect(update["200"]).toEqual({ description: "200", content: { "application/json": {} } });

    expect(paths["/gizmos/{id}"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(paths["/gizmos"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(paths["/gizmos/{id}"].delete.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(paths["/gizmos/{id}"].delete.responses).toHaveProperty("302");
    expect(Object.keys(paths["/gizmos/edit"].get.responses)).toEqual(["422"]);
    expect(Object.keys(paths["/gizmos/new"].get.responses)).toEqual(["201"]);
    expect(warnings).toContain(
      "GizmosController#index: json body is untyped (app/views/gizmos/index.json.jbuilder)",
    );
    expect(warnings).toContain(
      "GizmosController#update: json body is untyped (app/views/gizmos/show.json.jbuilder)",
    );
  });

  it("finds a jbuilder template only an inherited controller prefix supplies", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    expect(paths["/widgets/{id}"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(warnings).toContain(
      "WidgetsController#show: json body is untyped (app/views/shared-base/show.json.jbuilder)",
    );
    expect(paths["/gadgets/{id}"].get.responses).not.toHaveProperty("200.content");
    expect(paths["/doodads/{id}"].get.responses).not.toHaveProperty("200.content");
    expect(warnings.some((w) => /^(Gadgets|Doodads)Controller#show: json body/u.test(w))).toBe(
      false,
    );
  });
});
