import { afterEach, describe, expect, it } from "vitest";
import { Mapper, RouteSet } from "@blazetrails/actionpack";
import { getFs, getPath, TopLevel } from "@blazetrails/ruby-compat";
import { buildOpenapi } from "../../lib/plugins/openapi.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/record-as-json");

interface Schema {
  $ref?: string;
  items?: Schema;
  properties?: Record<string, unknown>;
}

type Paths = Record<
  string,
  { get: { responses: Record<string, { content: Record<string, { schema: Schema }> }> } }
>;

describe("openapi from an ActiveRecord::Base model", { timeout: 120_000 }, () => {
  const trails = TopLevel.Trails;
  afterEach(async () => {
    TopLevel.Trails = trails;
    await getFs().rm!(getPath().join(fixture, "tmp"), { recursive: true, force: true });
  });

  it("types a body from a record's asJson", async () => {
    const set = new RouteSet();
    set.draw(function (this: Mapper) {
      this.resources("posts", { only: ["index", "show"] });
      this.get("posts/:id/rooted", { to: "posts#rooted" });
      this.get("posts/:id/nested", { to: "posts#nested" });
      this.get("posts/:id/dated", { to: "posts#dated" });
      this.get("posts/:id/whole", { to: "posts#whole" });
    });
    TopLevel.Trails = {
      application: {
        isInitialized: () => true,
        reloadRoutesUnlessLoaded: async () => true,
        routes: () => set,
      },
    } as never;
    const { document, warnings } = await buildOpenapi({ cwd: fixture });
    expect(warnings).toEqual([]);
    const { schemas } = (document as { components: { schemas: Record<string, Schema> } })
      .components;
    const body = (path: string): Schema =>
      (document.paths as Paths)[path].get.responses["200"].content["application/json"].schema;
    const component = (schema: Schema): Schema => {
      const name = schema.$ref!.split("/").at(-1)!;
      expect(name).toMatch(/^Post_[0-9a-f]{8}$/);
      return schemas[name];
    };
    const title = { type: "string" };
    expect(component(body("/posts").items!)).toEqual({
      type: "object",
      properties: { title },
      required: ["title"],
    });
    expect(component(body("/posts/{id}"))).toEqual({
      type: "object",
      properties: { title, body: { type: ["string", "null"] } },
      required: ["title", "body"],
    });
    expect(body("/posts/{id}/rooted")).toEqual({
      type: "object",
      additionalProperties: { type: "object", properties: { title }, required: ["title"] },
    });
    expect(component(body("/posts/{id}/nested"))).toEqual({
      type: "object",
      properties: {
        title,
        author: { type: "object", properties: { email: title }, required: ["email"] },
        parent: {
          anyOf: [{ type: "object", properties: { title }, required: ["title"] }, { type: "null" }],
        },
      },
      required: ["title", "author"],
    });
    expect(component(body("/posts/{id}/dated"))).toEqual({
      type: "object",
      properties: { title, publishedAt: { type: ["string", "null"] } },
      required: ["title", "publishedAt"],
    });
    expect(Object.keys(component(body("/posts/{id}/whole")).properties!).sort()).toEqual([
      "body",
      "id",
      "publishedAt",
      "title",
    ]);
  });
});
