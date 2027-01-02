import { afterEach, describe, expect, it } from "vitest";
import { Validator } from "@seriousme/openapi-schema-validator";
import { getFs, getPath, TopLevel } from "@blazetrails/ruby-compat";
import { buildOpenapi } from "../../lib/plugins/openapi.js";
import { fixture, generate, routeSet, type Paths } from "./openapi-fixture.js";

describe("openapi", { timeout: 60_000 }, () => {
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
    expect(Object.keys(paths["/posts/{id}"])).toEqual(["delete", "get", "patch", "put"]);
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

  it("emits one oneOf branch for two bodies of one shape", () => {
    const { document } = generate();
    const paths = document.paths as Paths;
    const refused = paths["/hooks/refused"].post.responses["200"] as {
      content: { "application/json": { schema: { oneOf: { required: string[] }[] } } };
    };
    const { oneOf } = refused.content["application/json"].schema;
    expect(oneOf.map(({ required }) => required)).toEqual([["error"], ["count"]]);
  });

  it("emits a response per arm of a conditional or literal-union status", () => {
    const paths = generate().document.paths as Paths;
    expect(Object.keys(paths["/posts/{id}"].patch.responses).sort()).toEqual([
      "200",
      "404",
      "409",
      "410",
      "423",
    ]);
  });

  it("warns on an untyped or unnameable json body", () => {
    expect(generate().warnings).toEqual([
      'PostsController#destroy: status ":bogus" is not a known status code',
      "PostsController#destroy: json body is untyped (Record<string, unknown>)",
      "HooksController#profile: params read not documented (other)",
      "HooksController#untyped: request body is untyped",
      "RendersController#text: json body is untyped (string)",
      "RendersController#metadata: json body type cannot be named (Metadata): Object#asJson serializes the instance variables of Metadata, which its type does not name; declare asJson on Metadata",
      "RendersController#unfurled: json body type cannot be named (Metadata | null): Object#asJson serializes the instance variables of Metadata, which its type does not name; declare asJson on Metadata",
      "RendersController#nullable: json body is untyped (string)",
      "RendersController#missing: json body is untyped (string)",
      "RendersController#nested: json body type cannot be named ({ pages: { meta: Metadata; }[]; }): Object#asJson serializes the instance variables of Metadata, which its type does not name; declare asJson on Metadata",
      "RendersController#indexed: json body type cannot be named (Record<string, Metadata>): Object#asJson serializes the instance variables of Metadata, which its type does not name; declare asJson on Metadata",
      "RendersController#opaque: json body type cannot be named (Opaque): Opaque#asJson is declared to return unknown",
      "ShapesController#metas: json body type cannot be named (Map<string, Metadata>): Object#asJson serializes the instance variables of Metadata, which its type does not name; declare asJson on Metadata",
      "ShapesController#branded: json body is untyped (string)",
      "ShapesController#holder: json body type cannot be named (Holder): Object#asJson serializes the instance variables of Metadata, which its type does not name; declare asJson on Metadata",
      "ShapesController#tree: json body type cannot be named (Tree): it nests itself; declare it as an interface",
      "ShapesController#forest: json body type cannot be named ({ trees: Tree[]; }): it nests itself; declare it as an interface",
      "ShapesController#branch: json body type cannot be named (Branch): it nests itself; declare it as an interface",
      "ShapesController#ring: json body type cannot be named (Ring): it nests itself; declare it as an interface",
      "ShapesController#cycle: json body type cannot be named ({ cycle: Cycle; rejected: Rejected; }): it nests itself; declare it as an interface",
    ]);
  });

  it("documents no schema for a String rendered as json, which is sent verbatim", () => {
    const paths = generate().document.paths as Paths;
    const typed = {
      description: "200",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: { count: { type: "number" } },
            required: ["count"],
          },
        },
      },
    };
    expect(paths["/renders/kept"].get.responses["200"]).toEqual(typed);
    expect(paths["/renders/mixed"].get.responses["200"]).toEqual(typed);
    expect(paths["/renders/optional"].get.responses["200"]).toEqual(typed);
    expect(paths["/renders/flag"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": { schema: { type: "boolean" } } },
    });
    for (const action of ["text", "nullable", "missing"]) {
      expect(paths[`/renders/${action}`].get.responses["200"]).toEqual({
        description: "200",
        content: { "application/json": {} },
      });
    }
  });

  it("types a rendered object by its asJson", () => {
    const paths = generate().document.paths as Paths;
    const link = {
      type: "object",
      properties: { url: { type: "string" }, at: { type: "string" } },
      required: ["url", "at"],
    };
    const json = (schema: unknown) => ({
      description: "200",
      content: { "application/json": { schema } },
    });
    expect(paths["/renders/link"].get.responses["200"]).toEqual(json(link));
    expect(paths["/renders/links"].get.responses["200"]).toEqual(
      json({
        type: "object",
        properties: { links: { type: "array", items: link } },
        required: ["links"],
      }),
    );
    expect(paths["/renders/opengraph"].get.responses["200"]).toEqual(
      json({
        type: "object",
        properties: { title: { type: ["string", "null"] } },
        required: ["title"],
      }),
    );
    expect(paths["/renders/times"].get.responses["200"]).toEqual(
      json({
        type: "object",
        properties: { at: { type: "string" } },
        required: ["at"],
      }),
    );
    const components = generate().document.components as { schemas: Record<string, unknown> };
    const preview = { $ref: "#/components/schemas/Preview" };
    expect(paths["/renders/preview"].get.responses["200"]).toEqual(json(preview));
    expect(components.schemas.Preview).toEqual({
      type: "object",
      properties: { at: { type: "string" }, link, parent: { anyOf: [preview, { type: "null" }] } },
      required: ["at", "link", "parent"],
    });
  });

  it("types a Hash, a Map, a tuple and a class by the values they hold", () => {
    const { document } = generate();
    const paths = document.paths as Paths;
    const { schemas } = document.components as { schemas: Record<string, unknown> };
    const schema = (action: string) =>
      (
        paths[`/shapes/${action}`].get.responses["200"] as {
          content: Record<string, { schema?: unknown }>;
        }
      ).content["application/json"].schema;
    const object = (properties: Record<string, unknown>) => ({
      type: "object",
      properties,
      required: Object.keys(properties),
    });
    const hash = (value: unknown) => ({ type: "object", additionalProperties: value });
    const link = object({ url: { type: "string" } });
    const errors = hash({ type: "array", items: { type: "string" } });
    expect(schema("errors")).toEqual(errors);
    expect(schema("failure")).toEqual(object({ errors }));
    expect(schema("links")).toEqual(object({ links: hash(link) }));
    expect(schema("written")).toEqual(hash(link));
    expect(schema("dictionary")).toEqual({ $ref: "#/components/schemas/Dictionary" });
    expect(schemas.Dictionary).toEqual(hash(link));
    expect(schema("pair")).toMatchObject({ type: "array", items: [link, { type: "number" }] });
    expect(schema("rest")).toMatchObject({ items: [{ type: "string" }], additionalItems: link });
    expect(schema("row")).toEqual(object({ row: { $ref: "#/components/schemas/Row" } }));
    expect(schemas.Row).toEqual(object({ at: { type: "string" }, link }));
    expect(schema("both")).toEqual(object({ both: object({ at: { type: "string" }, link }) }));
    expect(schema("mapped")).toEqual(
      object({
        record: hash(link),
        records: { type: "array", items: hash(link) },
        partial: { type: "object", properties: { link } },
      }),
    );
    expect(schema("sets")).toEqual(
      object({
        links: { type: "array", items: link },
        numbers: { type: "array", items: { type: "number" } },
      }),
    );
    expect(schema("deep")).toEqual(
      [..."jihgfedcba"].reduce(
        (at, key) => object({ [key]: at }),
        object({ at: { type: "string" } }),
      ),
    );
    for (const action of ["metas", "holder", "branded", "tree", "forest", "branch", "ring"]) {
      expect(schema(action)).toBeUndefined();
    }
  });

  it("refers to a nested model, and publishes no component of a rejected body", () => {
    const { document } = generate();
    const paths = document.paths as Paths;
    const { schemas } = document.components as { schemas: Record<string, unknown> };
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const body = (action: string) =>
      (
        paths[`/shapes/${action}`].get.responses["200"] as {
          content: Record<string, { schema?: unknown }>;
        }
      ).content["application/json"].schema;
    expect(body("foreign")).toMatchObject({ properties: { foreign: ref("Foreign") } });
    expect(schemas.Foreign).toMatchObject({
      properties: { at: { type: "string" }, kind: ref("Kind") },
    });
    expect(body("timed")).toEqual(ref("Timed"));
    expect(schemas.Timed).toMatchObject({
      properties: { at: { type: "string" }, child: { anyOf: [ref("Timed"), ref("Leaf")] } },
    });
    expect(body("plain")).toMatchObject({ properties: { plain: ref("Plain") } });
    expect(schemas.Plain).toMatchObject({
      properties: { child: { anyOf: [ref("Leaf"), ref("Plain")] } },
    });
    const boxed = body("boxed") as { properties: Record<string, { $ref: string }> };
    const value = (name: string) => {
      const box = schemas[boxed.properties[name].$ref.split("/").at(-1)!];
      return (box as { properties: { value: unknown } }).properties.value;
    };
    expect(value("box")).toEqual(ref("Local"));
    expect(value("boxes")).toEqual({ type: "array", items: ref("Local") });
    expect(value("level")).toEqual({ type: "number", enum: [1, 2] });
    expect(value("status")).toEqual({
      anyOf: [{ type: "boolean" }, { type: "string", const: "draft" }, { type: "null" }],
    });
    expect(value("counted")).toMatchObject({
      properties: { a: { type: "number" }, count: { type: "number" } },
    });
    expect(value("literal")).toMatchObject({
      properties: {
        local: ref("Local"),
        record: { type: "object", additionalProperties: ref("Local") },
      },
    });
    expect(schemas.Local).toMatchObject({ properties: { a: { type: "number" } } });
    expect(body("scoped")).toMatchObject({ properties: { scoped: ref("Inner") } });
    expect(schemas.Inner).toMatchObject({
      properties: { at: { type: "string" }, deep: ref("Deep"), hidden: ref("Hidden") },
    });
    expect(schemas.Deep).toMatchObject({ properties: { z: { type: "number" } } });
    expect(schemas.Hidden).toMatchObject({ properties: { h: { type: "number" } } });
    expect(body("cycle")).toBeUndefined();
    expect(schemas).not.toHaveProperty("Rejected");
    expect(JSON.stringify(document)).not.toMatch(/__trailsOpenapi|#\/definitions\//);
  });

  it("emits a request body from a raw body read", () => {
    const paths = generate().document.paths as Paths;
    expect(paths["/hooks/receive"].post.requestBody).toEqual({
      required: false,
      content: { "application/json": { schema: { $ref: "#/components/schemas/WebhookEvent" } } },
    });
    expect(paths["/hooks/local"].post.requestBody).toMatchObject({
      content: { "application/json": { schema: { $ref: "#/components/schemas/WebhookEvent" } } },
    });
    expect(paths["/hooks/raw"].post.requestBody).toEqual({
      required: false,
      content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
    });
  });

  it("emits a param read beside a raw body as a query parameter", () => {
    const paths = generate().document.paths as Paths;
    const control = paths["/hooks/control"].post;
    expect(control.requestBody).toEqual(paths["/hooks/raw"].post.requestBody);
    expect(control.parameters).toEqual([
      { name: "name", in: "query", required: false, schema: { type: "string" } },
      { name: "token", in: "query", required: true, schema: { type: "string" } },
    ]);
    const merge = paths["/hooks/merge"].post;
    expect(merge.requestBody).toMatchObject({
      content: { "application/json": { schema: { required: ["id", "q", "type"] } } },
    });
    expect(merge.parameters).toEqual([
      { name: "name", in: "query", required: false, schema: { type: "string" } },
    ]);
  });

  it("emits multipart for an uploaded file and requires a body only through require", () => {
    const paths = generate().document.paths as Paths;
    expect(paths["/hooks/upload"].post.requestBody).toMatchObject({
      required: false,
      content: {
        "multipart/form-data": {
          schema: {
            properties: {
              avatar: { type: "string", format: "binary" },
              cover: { type: "string", format: "binary" },
              files: { type: "array", items: { type: "string", format: "binary" } },
            },
          },
        },
      },
    });
    expect(paths["/posts"].post.requestBody).toMatchObject({ required: true });
  });

  it("joins scalar params reads into the request body", () => {
    const paths = generate().document.paths as Paths;
    expect(paths["/hooks/signup"].post.requestBody).toEqual({
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              token: { type: "string" },
              email: { type: "string" },
              draft: { type: "boolean" },
              page: { type: "integer" },
            },
            required: ["token", "email"],
          },
        },
      },
    });
    expect(paths["/hooks/subscribe"].post.requestBody).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: { coupon: { type: "string" } },
            required: ["subscription", "coupon"],
          },
        },
      },
    });
    expect(paths["/hooks/nested"].post.requestBody).toMatchObject({
      content: {
        "application/json": {
          schema: { properties: { user: { properties: { name: { type: "string" } } } } },
        },
      },
    });
    expect(paths["/hooks/bound"].post.requestBody).toMatchObject({
      required: true,
      content: {
        "multipart/form-data": {
          schema: {
            properties: {
              user: { properties: { name: { type: "string" } } },
              avatar: { type: "string", format: "binary" },
            },
            required: ["user", "avatar"],
          },
        },
      },
    });
    const bound = paths["/hooks/bound"].post.requestBody as {
      content: Record<string, { schema: { properties: Record<string, { required?: unknown }> } }>;
    };
    const properties = bound.content["multipart/form-data"].schema.properties;
    expect(properties.name).toBeUndefined();
    expect(properties.user.required).toEqual(["name"]);
    for (const action of ["account", "profile"]) {
      expect(paths[`/hooks/${action}`].post.requestBody).toMatchObject({
        required: true,
        content: {
          "application/json": {
            schema: { properties: { user: { required: ["name"] } } },
          },
        },
      });
    }
    expect(paths["/hooks/account"].post.requestBody).toMatchObject({
      content: { "application/json": { schema: { required: ["user", "name"] } } },
    });
    expect(paths["/hooks/keyless"].post.requestBody).toMatchObject({
      required: true,
      content: { "application/json": { schema: { required: ["title"] } } },
    });
    const filters = paths["/hooks/filters"].post.requestBody as {
      content: Record<string, { schema: { properties: Record<string, unknown> } }>;
    };
    const declared = filters.content["application/json"].schema.properties;
    expect(declared.since).toEqual({ type: "string", format: "date-time" });
    expect(declared.profile).toMatchObject({
      properties: { links: { properties: { url: { type: "string" } } } },
    });
    expect(JSON.stringify(declared.profile)).not.toContain("required");
    expect(paths["/hooks/search"].get.requestBody).toBeUndefined();
    expect(paths["/hooks/deep"].post.requestBody).toMatchObject({
      required: true,
      content: {
        "application/json": {
          schema: {
            properties: {
              a: {
                required: ["b"],
                properties: { b: { required: ["c"] } },
              },
              b: { properties: { c: { type: "string" } } },
            },
            required: ["a"],
          },
        },
      },
    });
    const listed = paths["/hooks/listed"].post.requestBody as {
      content: Record<string, { schema: { anyOf: { properties: Record<string, unknown> }[] } }>;
    };
    for (const arm of listed.content["application/json"].schema.anyOf) {
      expect(arm.properties).toMatchObject({
        page: { type: "integer" },
        tags: { type: "array" },
        meta: { type: "object" },
      });
    }
    const deep = paths["/hooks/deep"].post.requestBody as {
      content: Record<string, { schema: { properties: Record<string, { required?: unknown }> } }>;
    };
    expect(deep.content["application/json"].schema.properties.b.required).toBeUndefined();
  });

  it("emits head and redirectTo statuses as responses", () => {
    const paths = generate().document.paths as Paths;
    expect(paths["/hooks/{id}"].delete.responses).toEqual({ "204": { description: "204" } });
    const location = { Location: { schema: { type: "string" } } };
    expect(paths["/hooks"].post.responses).toEqual({
      "302": { description: "302", headers: location },
      "303": { description: "303", headers: location },
    });
    expect(paths["/hooks/nested"].post.responses).toEqual({
      "301": {
        description: "301",
        headers: location,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { moved: { type: "boolean", const: true } },
              required: ["moved"],
            },
          },
        },
      },
    });
    expect(paths["/hooks/local"].post.responses).toEqual({
      "201": { description: "201", headers: location },
    });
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
        isInitialized: () => true,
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
