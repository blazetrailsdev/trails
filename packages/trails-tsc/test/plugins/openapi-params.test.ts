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
    this.get("posts/slug/:slug", { to: "posts#by_slug" });
    this.get("posts/author/:author_id", { to: "posts#by_author" });
    this.get("posts/price/:price", { to: "posts#by_price" });
    this.get("posts/feed", { to: "posts#feed" });
    this.get("posts/partial", { to: "posts#partial" });
    this.get("posts/tally", { to: "posts#tally" });
    this.put("posts/:id/replace", { to: "posts#replace" });
    this.resources("posts", { only: ["index", "show", "create", "update", "destroy"] });
    this.post("push_tests/deliver", { to: "push_tests#deliver" });
    this.post("push_tests/retry", { to: "push_tests#retry" });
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

type Content = { content: { "application/json": { schema: unknown } } };

function schema(op: { responses: Record<string, unknown> }, status = "200"): unknown {
  return (op.responses[status] as Content).content["application/json"].schema;
}

function requestSchema(op: { requestBody?: unknown }): unknown {
  return (op.requestBody as Content).content["application/json"].schema;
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
    const { responses, parameters } = paths()["/posts/feed"].get;
    expect((responses["200"] as { headers: unknown }).headers).toEqual({
      Link: { schema: { type: "string" } },
    });
    expect((responses["401"] as { headers?: unknown }).headers).toBeUndefined();
    expect(parameters).toEqual([
      { name: "Authorization", in: "header", required: true, schema: { type: "string" } },
      { name: "X-Debug", in: "header", required: false, schema: { type: "string" } },
    ]);
  });

  it("types a path parameter by the lookup it feeds", () => {
    const typed = (path: string): unknown =>
      (paths()[path].get.parameters as { schema: unknown }[])[0].schema;
    expect(typed("/posts/{id}")).toEqual({ type: "integer" });
    expect(typed("/posts/slug/{slug}")).toEqual({ type: "string" });
    expect(typed("/posts/author/{author_id}")).toEqual({ type: "integer" });
    expect(typed("/posts/price/{price}")).toEqual({ type: "number" });
  });

  it("merges sequential permits, unions branching ones and warns on an undocumented read", () => {
    const body = JSON.stringify(requestSchema(paths()["/posts"].post));
    expect(body).toContain('"post"');
    expect(body).toContain('"note"');
    expect(body).toContain('"stray"');
    const branching = requestSchema(paths()["/posts/{id}"].patch) as { anyOf?: unknown[] };
    expect(branching.anyOf).toHaveLength(2);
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
    const map = { type: "object", additionalProperties: { $ref: "#/components/schemas/Check" } };
    expect(schema(paths()["/posts/checks"].get)).toEqual(map);
    const probe = schema(paths()["/posts/probe"].get) as { properties: Record<string, unknown> };
    expect(probe.properties.checks).toEqual(map);
    expect(Object.keys(schemas()).filter((name) => name.startsWith("Check_"))).toEqual([]);
    expect(JSON.stringify(schema(paths()["/posts/partial"].get))).not.toContain("$ref");
    expect(schemas().Tally).toMatchObject({
      properties: { summary: { $ref: "#/components/schemas/Check" } },
      additionalProperties: { $ref: "#/components/schemas/Check" },
    });
  });

  it("documents each status a private render helper is called with", () => {
    const deliver = paths()["/push_tests/deliver"].post.responses;
    expect(Object.keys(deliver).sort()).toEqual(["200", "410", "422", "502", "503"]);
    for (const response of Object.values(deliver)) {
      expect(response).toMatchObject({
        content: {
          "application/json": {
            schema: { properties: { ok: { type: "boolean" }, message: { type: "string" } } },
          },
        },
      });
    }
    const retry = paths()["/push_tests/retry"].post.responses;
    expect(Object.keys(retry).sort()).toEqual(["409", "410", "default"]);
    expect(generate().warnings.filter((w) => w.startsWith("PushTestsController"))).toEqual([]);
  });

  it("types a json body passed through a private helper at each call site", () => {
    const deliver = paths()["/push_tests/deliver"].post;
    expect(schema(deliver)).toEqual({
      type: "object",
      properties: { ok: { type: "boolean", const: true }, message: { type: "string" } },
      required: ["ok", "message"],
    });
    for (const status of ["410", "422", "502", "503"]) {
      expect(schema(deliver, status)).toEqual({
        type: "object",
        properties: { ok: { type: "boolean", const: false }, message: { type: "string" } },
        required: ["ok", "message"],
      });
    }
    const retry = paths()["/push_tests/retry"].post;
    expect(schema(retry, "409")).toEqual({
      type: "object",
      properties: { ok: { type: "boolean", const: false }, message: { type: "string" } },
      required: ["ok", "message"],
    });
  });

  it("documents each params name read over a literal list", () => {
    const body = paths()["/push_tests/deliver"].post.requestBody as {
      content: { "application/json": { schema: { properties: Record<string, unknown> } } };
    };
    expect(Object.keys(body.content["application/json"].schema.properties).sort()).toEqual([
      "auth",
      "endpoint",
      "p256dh",
    ]);
  });
});
