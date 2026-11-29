import { describe, expect, it } from "vitest";
import ts from "typescript-6";
import { Validator } from "@seriousme/openapi-schema-validator";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getPath } from "@blazetrails/ruby-compat";
import { OpenapiFormatter, openapiDocument } from "../../lib/plugins/openapi.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi");

function generate() {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("posts", { only: ["index", "show", "create", "destroy"] });
  });
  const routes = new RoutesInspector(set.routes()).format(new OpenapiFormatter());
  const configPath = getPath().join(fixture, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  return openapiDocument(program, routes);
}

describe("openapi", () => {
  it("emits one operation per route with a response per status", () => {
    const { document } = generate();
    expect(document).toMatchSnapshot();
    const paths = document.paths as Record<string, Record<string, { responses: object }>>;
    expect(Object.keys(paths["/posts"])).toEqual(["get", "post"]);
    expect(Object.keys(paths["/posts"].post.responses).sort()).toEqual(["201", "422"]);
    expect(Object.keys(paths["/posts/{id}"])).toEqual(["get", "delete"]);
  });

  it("warns on an untyped json body", () => {
    expect(generate().warnings).toEqual([
      "PostsController#destroy: json body is untyped (Record<string, unknown>)",
    ]);
  });

  it("passes an OpenAPI 3.1 validator", async () => {
    const result = await new Validator().validate(generate().document);
    expect(result.errors).toBeUndefined();
    expect(result.valid).toBe(true);
  });
});
