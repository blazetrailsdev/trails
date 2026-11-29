import { afterEach, describe, expect, it } from "vitest";
import ts from "typescript-5";
import { Validator } from "@seriousme/openapi-schema-validator";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getFs, getPath, TopLevel } from "@blazetrails/ruby-compat";
import { buildOpenapi, OpenapiFormatter, openapiDocument } from "../../lib/plugins/openapi.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi");

function routeSet(): RouteSet {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("posts", { only: ["index", "show", "create", "destroy"] });
    this.get("posts/feed(/:locale)", { to: "posts#feed" });
    this.namespace("admin", function (this: Mapper) {
      this.resources("posts", { only: ["index"] });
    });
  });
  return set;
}

function generate() {
  const routes = new RoutesInspector(routeSet().routes()).format(new OpenapiFormatter());
  const configPath = getPath().join(fixture, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  return openapiDocument(program, routes);
}

type Paths = Record<string, Record<string, { responses: Record<string, unknown> }>>;

describe("openapi", () => {
  const trails = TopLevel.Trails;
  afterEach(() => {
    TopLevel.Trails = trails;
  });

  it("emits one operation per route with a response per status", () => {
    const { document } = generate();
    expect(document).toMatchSnapshot();
    const paths = document.paths as Paths;
    expect(Object.keys(paths["/posts"])).toEqual(["get", "post"]);
    expect(Object.keys(paths["/posts"].post.responses).sort()).toEqual(["201", "422"]);
    expect(Object.keys(paths["/posts/{id}"])).toEqual(["get", "delete"]);
    expect(Object.keys(paths["/posts/{id}"].get.responses)).toEqual(["200"]);
    expect(paths["/posts/feed"]).toBeDefined();
  });

  it("resolves a namespaced controller by its file", () => {
    const paths = generate().document.paths as Paths;
    expect(paths["/admin/posts"].get.responses["200"]).toMatchObject({
      content: { "application/json": { schema: { properties: { count: { type: "number" } } } } },
    });
  });

  it("emits oneOf for two bodies with one status", () => {
    const paths = generate().document.paths as Paths;
    const show = paths["/posts/{id}"].get.responses["200"] as {
      content: { "application/json": { schema: { oneOf: unknown[] } } };
    };
    expect(show.content["application/json"].schema.oneOf).toHaveLength(2);
  });

  it("warns on an untyped or unnameable json body", () => {
    expect(generate().warnings).toEqual([
      'PostsController#destroy: status ":bogus" is not a known status code',
      "PostsController#destroy: json body is untyped (Record<string, unknown>)",
      "PostsController#feed: json body type cannot be named (Feed)",
    ]);
  });

  it("passes an OpenAPI 3.1 validator", async () => {
    const result = await new Validator().validate(generate().document);
    expect(result.errors).toBeUndefined();
    expect(result.valid).toBe(true);
  });

  it("writes tmp/openapi.json from the application's routes", async () => {
    const set = routeSet();
    TopLevel.Trails = {
      application: {
        initialized: () => true,
        reloadRoutesUnlessLoaded: async () => true,
        routes: () => set,
      },
    } as never;
    const output = getPath().join(fixture, "tmp/openapi.json");
    const result = await buildOpenapi({ cwd: fixture });
    const written = JSON.parse(await getFs().readFile(output, "utf8")) as unknown;
    await getFs().rm!(getPath().join(fixture, "tmp"), { recursive: true, force: true });
    expect(written).toEqual(result.document);
  });
});
