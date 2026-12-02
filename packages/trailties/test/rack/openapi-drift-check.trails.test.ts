import { describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { OpenapiDriftCheck } from "../../lib/rack/openapi-drift-check.js";

const document = {
  openapi: "3.1.0",
  paths: {
    "/posts/{id}": {
      get: {
        responses: {
          "200": {
            content: { "application/json": { schema: { $ref: "#/components/schemas/Post" } } },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Post: {
        type: "object",
        required: ["id", "title"],
        properties: {
          id: { type: "integer" },
          title: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          label: { type: "string", oneOf: [{ type: "string" }, { type: "number" }] },
          code: {
            oneOf: [{ type: "string" }, { type: "boolean" }],
            anyOf: [{ type: "string" }, { type: "number" }],
          },
          parent: { $ref: "#/components/schemas/Post", required: ["tags"] },
          score: { oneOf: [{ type: "number" }, { type: "integer" }] },
        },
        additionalProperties: false,
      },
    },
  },
};

async function check(
  body: unknown,
  path = "/posts/1",
  action?: "log" | "raise",
): Promise<string[]> {
  const file = `${Dir.tmpdir()}/openapi-drift-${Math.random()}.json`;
  await File.writeAsync(file, JSON.stringify(document));
  const messages: string[] = [];
  const logger = { warn: (m: string) => messages.push(m) } as never;
  const app = async () => [200, { "content-type": "application/json" }, [JSON.stringify(body)]];
  const middleware = new OpenapiDriftCheck(app as never, file, logger, action);
  await middleware.call({ REQUEST_METHOD: "GET", PATH_INFO: path });
  return messages;
}

describe("OpenapiDriftCheck", () => {
  it("logs nothing when the body matches", async () => {
    expect(await check({ id: 1, title: "a", tags: ["x"] })).toEqual([]);
  });

  it("logs the route, status and pointer of the first difference", async () => {
    expect(await check({ id: 1, title: "a", tags: ["x", 2] })).toEqual([
      "OpenAPI drift: GET /posts/1 200 at /tags/1",
    ]);
  });

  it("raises the first difference, not logs it, under raise", async () => {
    await expect(check({ id: 1, title: "a", tags: ["x", 2] }, "/posts/1", "raise")).rejects.toThrow(
      "OpenAPI drift: GET /posts/1 200 at /tags/1",
    );
    expect(await check({ id: 1, title: "a" }, "/posts/1", "raise")).toEqual([]);
  });

  it("reports a missing required key and an undeclared key", async () => {
    expect(await check({ id: 1 })).toEqual(["OpenAPI drift: GET /posts/1 200 at /title"]);
    expect(await check({ id: 1, title: "a", extra: 1 })).toEqual([
      "OpenAPI drift: GET /posts/1 200 at /extra",
    ]);
  });

  it("reports a oneOf value that matches more than one branch", async () => {
    expect(await check({ id: 1, title: "a", score: 2 })).toEqual([
      "OpenAPI drift: GET /posts/1 200 at /score",
    ]);
    expect(await check({ id: 1, title: "a", score: 2.5 })).toEqual([]);
  });

  it("checks a composition together with its sibling keywords", async () => {
    expect(await check({ id: 1, title: "a", label: 3 })).toEqual([
      "OpenAPI drift: GET /posts/1 200 at /label",
    ]);
    expect(await check({ id: 1, title: "a", label: "x" })).toEqual([]);
  });

  it("checks oneOf and anyOf when both are present", async () => {
    expect(await check({ id: 1, title: "a", code: true })).toEqual([
      "OpenAPI drift: GET /posts/1 200 at /code",
    ]);
    expect(await check({ id: 1, title: "a", code: "x" })).toEqual([]);
  });

  it("checks a $ref together with its sibling keywords", async () => {
    expect(await check({ id: 1, title: "a", parent: { id: 2, title: "b" } })).toEqual([
      "OpenAPI drift: GET /posts/1 200 at /parent/tags",
    ]);
    expect(await check({ id: 1, title: "a", parent: { id: 2, title: "b", tags: [] } })).toEqual([]);
  });

  it("ignores a path the document does not describe", async () => {
    expect(await check({ nope: true }, "/comments")).toEqual([]);
  });
});
