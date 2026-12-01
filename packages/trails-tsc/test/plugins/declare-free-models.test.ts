import { afterEach, describe, expect, it } from "vitest";
import { Mapper, RouteSet } from "@blazetrails/actionpack";
import { getFs, getPath, TopLevel } from "@blazetrails/ruby-compat";
import { buildViews } from "../../lib/build-views.js";
import { buildOpenapi } from "../../lib/plugins/openapi.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/declare-free");
const outsideApp = getPath().resolve(import.meta.dirname, "fixtures/model-outside-app");

function routes(): RouteSet {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("posts", { only: ["show"] });
  });
  return set;
}

describe("declare-free models", () => {
  afterEach(async () => {
    delete (TopLevel as { Trails?: unknown }).Trails;
    for (const root of [fixture, outsideApp]) {
      for (const dir of ["tmp", ".trails"]) {
        await getFs().rm!(getPath().join(root, dir), { recursive: true, force: true });
      }
    }
  });

  it("types a render body's component from the model's schema columns", async () => {
    const set = routes();
    TopLevel.Trails = {
      application: {
        initialized: () => true,
        reloadRoutesUnlessLoaded: async () => true,
        routes: () => set,
      },
    } as never;
    const { document } = await buildOpenapi({ cwd: fixture });
    const schemas = (document as { components?: { schemas: Record<string, unknown> } }).components
      ?.schemas;
    expect(Object.values(schemas ?? {})).toEqual([
      expect.objectContaining({
        properties: { id: { type: "number" }, title: { type: ["string", "null"] } },
      }),
    ]);
  });

  it("types a component from a model outside app/ through the project's root files", async () => {
    const set = routes();
    TopLevel.Trails = {
      application: {
        initialized: () => true,
        reloadRoutesUnlessLoaded: async () => true,
        routes: () => set,
      },
    } as never;
    const { document } = await buildOpenapi({ cwd: outsideApp });
    const schemas = (document as { components?: { schemas: Record<string, unknown> } }).components
      ?.schemas;
    expect(Object.values(schemas ?? {})).toEqual([
      expect.objectContaining({
        properties: { id: { type: "number" }, title: { type: ["string", "null"] } },
      }),
    ]);
  });

  it("binds a view local read off a model ivar against the model's schema columns", async () => {
    await buildViews({ cwd: fixture });
    const shim = await getFs().readFile(
      getPath().join(fixture, ".trails/views/posts/show.html.tse.ts"),
      "utf8",
    );
    expect(shim).toContain("type ObjectLocals = { title: string | null };");
  });
});
