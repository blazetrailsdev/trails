import { describe, expect, it } from "vitest";
import { generate, type Paths } from "./openapi-fixture.js";

type Schemas = Record<string, { properties: Record<string, unknown>; required?: string[] }>;

function schemas(): Schemas {
  const { components } = generate().document as { components: { schemas: Schemas } };
  return components.schemas;
}

function body(operation: { responses: Record<string, unknown> }, status = "200"): unknown {
  return (operation.responses[status] as { content: { "application/json": { schema: unknown } } })
    .content["application/json"].schema;
}

describe("openapi schemas", { timeout: 60_000 }, () => {
  it("hoists a named model into components.schemas", () => {
    const paths = generate().document.paths as Paths;
    expect(body(paths["/posts"].get)).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/Post" },
    });
    expect(body(paths["/posts"].post, "201")).toEqual({ $ref: "#/components/schemas/Post" });
  });

  it("emits enum for a string-literal union and a null arm for T | null", () => {
    const { properties } = schemas().Post;
    expect(properties.status).toEqual({ type: "string", enum: ["draft", "published"] });
    expect(properties.publishedAt).toEqual({ type: ["string", "null"] });
  });

  it("leaves an optional include key out of required", () => {
    const post = schemas().Post;
    expect(post.properties.author).toBeDefined();
    expect(post.required).not.toContain("author");
    expect(post.required).toContain("title");
  });

  it("keys a model shape by its options, sharing one component per option set", () => {
    const all = schemas();
    const paths = generate().document.paths as Paths;
    const titles = (body(paths["/posts/titles"].get) as { items: { $ref: string } }).items.$ref;
    const ids = (body(paths["/posts/ids"].get) as { items: { $ref: string } }).items.$ref;
    const update = (body(paths["/posts/{id}"].patch) as { $ref: string }).$ref;
    expect(titles).not.toEqual(ids);
    expect(update).toEqual(titles);
    expect(titles).toMatch(/^#\/components\/schemas\/Post_[0-9a-f]{8}$/);
    expect(Object.keys(all[titles.split("/").at(-1)!].properties)).toEqual(["id", "title"]);
    expect(Object.keys(all[ids.split("/").at(-1)!].properties)).toEqual(["id"]);
  });

  it("keys a SerializedJson body by its model and options, not its Base", () => {
    const all = schemas();
    const paths = generate().document.paths as Paths;
    const index = (body(paths["/articles"].get) as { items: { $ref: string } }).items.$ref;
    const update = (body(paths["/articles/{id}"].patch) as { $ref: string }).$ref;
    const show = (body(paths["/articles/{id}"].get) as { $ref: string }).$ref;
    expect(index).toMatch(/^#\/components\/schemas\/Article_[0-9a-f]{8}$/);
    expect(update).toEqual(index);
    expect(show).not.toEqual(index);
    expect(Object.keys(all).filter((name) => name.startsWith("Article"))).toHaveLength(2);
    expect(Object.keys(all).some((name) => name.startsWith("ApplicationRecord"))).toBe(false);
    const shown = all[show.split("/").at(-1)!];
    expect(Object.keys(shown.properties).sort()).toEqual(["author", "title"]);
    expect(shown.required).toEqual(["title"]);
  });

  it("hoists a nested model into components.schemas", () => {
    const paths = generate().document.paths as Paths;
    expect(schemas().Comment.properties.author).toEqual({ $ref: "#/components/schemas/Author" });
    expect(body(paths["/posts/comments"].get)).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/Comment" },
    });
    expect(body(paths["/posts/envelope"].get)).toEqual({
      type: "object",
      properties: { posts: { type: "array", items: { $ref: "#/components/schemas/Post" } } },
      required: ["posts"],
    });
  });

  it("names a body declared by a non-exported interface", () => {
    const paths = generate().document.paths as Paths;
    expect(body(paths["/posts/feed"].get)).toEqual({ $ref: "#/components/schemas/Feed" });
    expect(Object.keys(schemas().Feed.properties)).toEqual(["titles"]);
  });

  it("emits the permitted params as the request body", () => {
    const paths = generate().document.paths as Paths;
    const expected = {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              post: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  body: { type: "string" },
                  tags: { type: "array", items: { type: "string" } },
                },
                required: ["title", "body", "tags"],
              },
            },
            required: ["post"],
          },
        },
      },
    };
    expect(paths["/posts"].post.requestBody).toEqual(expected);
    expect(paths["/posts/{id}"].patch.requestBody).toEqual(expected);
    expect(paths["/posts"].get.requestBody).toBeUndefined();
  });

  it("inlines a library type rather than hoisting it", () => {
    const paths = generate().document.paths as Paths;
    expect(schemas().Date).toBeUndefined();
    expect(JSON.stringify(body(paths["/posts/dated"].get))).not.toContain("$ref");
  });

  it("emits a required id path parameter", () => {
    const paths = generate().document.paths as Paths;
    expect(paths["/posts/{id}"].patch.parameters).toEqual([
      { name: "id", in: "path", required: true, schema: { type: "string" } },
    ]);
  });
});
