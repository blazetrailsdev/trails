import { afterEach, describe, expect, it } from "vitest";
import { Mapper, RouteSet } from "@blazetrails/actionpack";
import { getFs, getPath, TopLevel } from "@blazetrails/ruby-compat";
import { buildOpenapi } from "../../lib/plugins/openapi.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/record-as-json");

describe("openapi from an ActiveRecord::Base model", { timeout: 120_000 }, () => {
  const trails = TopLevel.Trails;
  afterEach(async () => {
    TopLevel.Trails = trails;
    await getFs().rm!(getPath().join(fixture, "tmp"), { recursive: true, force: true });
  });

  it("types a body from a record's asJson({ only })", async () => {
    const set = new RouteSet();
    set.draw(function (this: Mapper) {
      this.resources("posts", { only: ["index", "show"] });
    });
    TopLevel.Trails = {
      application: {
        initialized: () => true,
        reloadRoutesUnlessLoaded: async () => true,
        routes: () => set,
      },
    } as never;
    const { document, warnings } = await buildOpenapi({ cwd: fixture });
    expect(warnings).toEqual([]);
    const { schemas } = (document as { components: { schemas: Record<string, unknown> } })
      .components;
    const body = (path: string): { $ref?: string; items?: { $ref: string } } =>
      (
        document.paths as Record<
          string,
          { get: { responses: Record<string, { content: Record<string, { schema: never }> }> } }
        >
      )[path].get.responses["200"].content["application/json"].schema;
    const index = body("/posts").items!.$ref.split("/").at(-1)!;
    const show = body("/posts/{id}").$ref!.split("/").at(-1)!;
    expect(index).toMatch(/^Post_[0-9a-f]{8}$/);
    expect(show).toMatch(/^Post_[0-9a-f]{8}$/);
    expect(schemas[index]).toEqual({
      type: "object",
      properties: { title: { type: "string" } },
      required: ["title"],
    });
    expect(schemas[show]).toEqual({
      type: "object",
      properties: { title: { type: "string" }, body: { type: ["string", "null"] } },
      required: ["title", "body"],
    });
  });
});
