import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getPath } from "@blazetrails/ruby-compat";
import { OpenapiFormatter, openapiDocument } from "../../lib/plugins/openapi.js";
import type { Paths } from "./openapi-fixture.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi-params");

let memo: ReturnType<typeof openapiDocument> | undefined;

function generate(): ReturnType<typeof openapiDocument> {
  if (memo) return memo;
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.get("posts/probe", { to: "posts#probe" });
    this.get("posts/checks", { to: "posts#checks" });
    this.get("posts/shaped", { to: "posts#shaped" });
    this.get("posts/slug/:slug", { to: "posts#by_slug" });
    this.put("posts/:id/replace", { to: "posts#replace" });
    this.resources("posts", { only: ["index", "show", "create", "update", "destroy"] });
  });
  const routes = new RoutesInspector(set.routes()).format(new OpenapiFormatter());
  const config = ts.readConfigFile(getPath().join(fixture, "tsconfig.json"), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  return (memo = openapiDocument(program, routes));
}

function paths(): Paths {
  return generate().document.paths as Paths;
}

function schemas(): Record<string, unknown> {
  return (generate().document as { components: { schemas: Record<string, unknown> } }).components
    .schemas;
}

function schema(op: { responses: Record<string, unknown> }, status = "200"): unknown {
  return (op.responses[status] as { content: { "application/json": { schema: unknown } } }).content[
    "application/json"
  ].schema;
}

function requestSchema(op: { requestBody?: unknown }): unknown {
  return (op.requestBody as { content: { "application/json": { schema: unknown } } }).content[
    "application/json"
  ].schema;
}

describe("openapi params", { timeout: 60_000 }, () => {
  it("emits query parameters for params reads in a GET action", () => {
    expect(paths()["/posts"].get.parameters).toEqual([
      { name: "page", in: "query", required: false, schema: { type: "integer" } },
      { name: "sort", in: "query", required: false, schema: { type: "string" } },
      { name: "q", in: "query", required: true, schema: { type: "string" } },
      { name: "limit", in: "query", required: false, schema: { type: "integer" } },
      { name: "X-Signature", in: "header", required: false, schema: { type: "string" } },
    ]);
    expect(generate().warnings).toContain("PostsController#index: params key key is not a literal");
  });

  it("lists a response header set by the action", () => {
    expect((paths()["/posts"].get.responses["200"] as { headers: unknown }).headers).toEqual({
      Link: { schema: { type: "string" } },
    });
  });

  it("types a path parameter by the lookup it feeds", () => {
    expect(paths()["/posts/{id}"].get.parameters).toEqual([
      { name: "id", in: "path", required: true, schema: { type: "integer" } },
    ]);
    expect(paths()["/posts/slug/{slug}"].get.parameters).toEqual([
      { name: "slug", in: "path", required: true, schema: { type: "string" } },
    ]);
  });

  it("merges sequential permits and warns on an undocumented read", () => {
    const body = JSON.stringify(requestSchema(paths()["/posts"].post));
    expect(body).toContain('"post"');
    expect(body).toContain('"note"');
    expect(generate().warnings).toContain(
      "PostsController#create: params read not documented (stray)",
    );
  });

  it("emits each permit of a branching helper", () => {
    const body = requestSchema(paths()["/posts/{id}"].patch) as { anyOf?: unknown[] };
    expect(body.anyOf).toHaveLength(2);
  });

  it("warns on permitBang and emits an untyped body", () => {
    expect(generate().warnings).toContain(
      "PostsController#replace: permitBang permits every key; the request body is untyped",
    );
    expect(paths()["/posts/{id}/replace"].put.requestBody).toBeDefined();
  });

  it("documents a literal branch of an open status and default without a warning", () => {
    expect(Object.keys(paths()["/posts"].post.responses).sort()).toEqual(["404", "default"]);
    expect(Object.keys(paths()["/posts/{id}"].patch.responses)).toEqual(["default"]);
    const statuses = generate().warnings.filter((w) => w.includes("status"));
    expect(statuses).toEqual(["PostsController#destroy: status 2000 is not a known status code"]);
  });

  it("refs a model from a Record container instead of naming the container after it", () => {
    expect(schema(paths()["/posts/checks"].get)).toEqual({
      type: "object",
      additionalProperties: { $ref: "#/components/schemas/Check" },
    });
    const probe = schema(paths()["/posts/probe"].get) as { properties: Record<string, unknown> };
    expect(probe.properties.checks).toEqual({
      type: "object",
      additionalProperties: { $ref: "#/components/schemas/Check" },
    });
    expect(Object.keys(schemas()).filter((name) => name.startsWith("Check_"))).toHaveLength(1);
    expect((schema(paths()["/posts/shaped"].get) as { $ref: string }).$ref).toMatch(
      /^#\/components\/schemas\/Check_[0-9a-f]{8}$/,
    );
  });
});
