import ts from "typescript-5";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Template } from "@blazetrails/actionview";
import { buildViews } from "../../lib/build-views.js";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getPath } from "@blazetrails/ruby-compat";
import { OpenapiFormatter, jbuilderTemplates, openapiDocument } from "../../lib/plugins/openapi.js";
import type { Paths } from "./openapi-fixture.js";

const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi-formats");

async function generate(extra: string[] = []): Promise<ReturnType<typeof openapiDocument>> {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("gizmos", { only: ["index", "show", "create", "update", "destroy"] });
    this.get("gizmos/edit", { to: "gizmos#edit" });
    this.get("gizmos/new", { to: "gizmos#new" });
    this.resources("widgets", { only: ["show"] });
    this.resources("gadgets", { only: ["show"] });
    this.resources("doodads", { only: ["show"] });
    this.resources("sprockets", { only: ["index", "show"] });
    this.get("sprockets/options", { to: "sprockets#options" });
    this.get("sprockets/listing", { to: "sprockets#listing" });
    this.resources("cogs", { only: ["index", "show"] });
    this.resources("bolts", { only: ["index", "show"] });
    this.get("bolts/raw", { to: "bolts#raw" });
    this.get("bolts/plain", { to: "bolts#plain" });
    for (const action of [
      "cached",
      "merged",
      "root",
      "late",
      "called",
      "each",
      "listed",
      "collection",
      "inline",
      "inlines",
      "paired",
      "trailing",
      "deep",
      "shared",
      "shelled",
      "mapped",
    ]) {
      this.get(`nuts/${action}`, { to: `nuts#${action}` });
    }
    for (const action of [
      "indexed",
      "optional",
      "mapped",
      "tupled",
      "maybe",
      "clash",
      "nested",
      "flat",
      "partial",
      "toggled",
    ]) {
      this.get(`bolts/${action}`, { to: `bolts#${action}` });
    }
  });
  const routes = new RoutesInspector(set.routes()).format(new OpenapiFormatter());
  const config = ts.readConfigFile(getPath().join(fixture, "tsconfig.json"), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({
    rootNames: [...parsed.fileNames, ...extra],
    options: parsed.options,
  });
  const templates = await jbuilderTemplates(getPath().join(fixture, "app/views"));
  return openapiDocument(program, routes, undefined, [], templates);
}

describe("openapi respond_to and jbuilder", { timeout: 60_000 }, () => {
  beforeAll(async () => {
    const jbuilder = getPath().resolve(
      import.meta.dirname,
      "../../../jbuilder/lib/jbuilder-template.ts",
    );
    const { JbuilderHandler } = (await import(getPath().pathToFileURL!(jbuilder).href)) as {
      JbuilderHandler: object;
    };
    Template.registerTemplateHandler("jbuilder", JbuilderHandler as never);
    await buildViews({ cwd: fixture });
  });
  afterAll(() => Template.unregisterTemplateHandler("jbuilder"));

  it("splits a respond_to block's format arms and documents jbuilder renders", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    const create = paths["/gizmos"].post.responses;
    expect(Object.keys(create).sort()).toEqual(["201", "302"]);
    expect(create["201"]).toMatchObject({ content: { "application/json": { schema: {} } } });
    expect(create["302"]).not.toHaveProperty("content");

    const update = paths["/gizmos/{id}"].patch.responses;
    expect(update["422"]).toEqual({ description: "422" });
    const show = {
      type: "object",
      properties: {
        id: { type: "number" },
        details: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
        owner: { type: "string" },
        gizmo: { $ref: "#/components/schemas/Gizmo" },
      },
      required: ["id", "details", "owner", "gizmo"],
    };
    const json = (schema: unknown) => ({
      description: "200",
      content: { "application/json": { schema } },
    });
    expect(update["200"]).toEqual(json(show));

    expect(paths["/gizmos/{id}"].get.responses["200"]).toEqual(json(show));
    expect(paths["/gizmos"].get.responses["200"]).toEqual(
      json({
        type: "array",
        items: {
          type: "object",
          properties: { id: { type: "number" }, name: { type: "string" } },
          required: ["id", "name"],
        },
      }),
    );
    expect(paths["/gizmos/{id}"].delete.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(paths["/gizmos/{id}"].delete.responses).toHaveProperty("302");
    expect(Object.keys(paths["/gizmos/edit"].get.responses)).toEqual(["422"]);
    expect(Object.keys(paths["/gizmos/new"].get.responses)).toEqual(["201"]);
    expect(warnings.filter((w) => w.startsWith("GizmosController"))).toEqual([
      "GizmosController#destroy: json body is untyped (app/views/gizmos/destroy.json.jbuilder)",
    ]);
  });

  it("finds a jbuilder template only an inherited controller prefix supplies", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    expect(paths["/widgets/{id}"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(warnings).toContain(
      "WidgetsController#show: json body is untyped (app/views/shared-base/show.json.jbuilder)",
    );
    expect(paths["/gadgets/{id}"].get.responses).not.toHaveProperty("200.content");
    expect(paths["/doodads/{id}"].get.responses).not.toHaveProperty("200.content");
    expect(warnings.some((w) => /^(Gadgets|Doodads)Controller#show: json body/u.test(w))).toBe(
      false,
    );
  });

  it("applies a literal key_format! to jbuilder keys", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    expect(paths["/sprockets/{id}"].get.responses["200"]).toEqual({
      description: "200",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              id: { type: "number" },
              createdAt: { type: "string" },
              maker: {
                type: "object",
                properties: { NAME: { type: "string" } },
                required: ["NAME"],
              },
              serialNumber: { type: "number" },
              KIND: { type: "number" },
              LABEL: { type: "string" },
            },
            required: ["id", "createdAt", "maker", "serialNumber", "KIND", "LABEL"],
          },
        },
      },
    });
    expect(warnings.some((w) => /^jbuilder keys|^SprocketsController/u.test(w))).toBe(false);
    expect(paths["/cogs"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
    expect(paths["/cogs/{id}"].get.responses["200"]).toEqual({
      description: "200",
      content: { "application/json": {} },
    });
  });

  it("applies a literal global Jbuilder.key_format to jbuilder keys", async () => {
    const global = getPath().resolve(
      import.meta.dirname,
      "fixtures/openapi-key-format-global/key-format.ts",
    );
    const { document } = await generate([global]);
    const paths = document.paths as Paths;
    expect(paths["/gizmos"].get.responses["200"]).toEqual({
      description: "200",
      content: {
        "application/json": {
          schema: {
            type: "array",
            items: {
              type: "object",
              properties: { ID: { type: "number" }, NAME: { type: "string" } },
              required: ["ID", "NAME"],
            },
          },
        },
      },
    });
  });

  it("applies a literal deep_format_keys! to jbuilder hash values", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    const settings = (some: string, inner: string, deep: string) => ({
      type: "object",
      properties: {
        [some]: { type: "string" },
        [inner]: { type: "object", properties: { [deep]: { type: "number" } }, required: [deep] },
      },
      required: [some, inner],
    });
    const money = {
      type: "object",
      properties: { amount_cents: { type: "number" } },
      required: ["amount_cents"],
    };
    expect(paths["/sprockets"].get.responses["200"]).toEqual({
      description: "200",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              settings: settings("someValue", "innerHash", "deepKey"),
              scoped: {
                type: "object",
                properties: { rawSettings: settings("some_value", "inner_hash", "deep_key") },
                required: ["rawSettings"],
              },
              afterScope: settings("someValue", "innerHash", "deepKey"),
              priced: {
                type: "object",
                properties: { unitPrice: money, extraFee: { type: "number" } },
                required: ["unitPrice", "extraFee"],
              },
              prices: { type: "array", items: money },
              maybe: {
                anyOf: [
                  { type: "object", properties: { unitPrice: money }, required: ["unitPrice"] },
                  { type: "null" },
                ],
              },
              pair: {
                type: "array",
                items: [
                  money,
                  {
                    type: "object",
                    properties: { innerKey: { type: "number" } },
                    required: ["innerKey"],
                  },
                ],
                minItems: 2,
                maxItems: 2,
              },
            },
            required: ["settings", "scoped", "afterScope", "priced", "prices", "maybe", "pair"],
          },
        },
      },
    });
    expect(paths["/sprockets/listing"].get.responses["200"]).toEqual({
      description: "200",
      content: {
        "application/json": {
          schema: {
            type: "array",
            items: {
              type: "object",
              properties: { someValue: { type: "string" } },
              required: ["someValue"],
            },
          },
        },
      },
    });
    const options = paths["/sprockets/options"].get.responses["200"] as {
      content: Record<string, { schema: { properties: { settings: { properties: object } } } }>;
    };
    expect(
      Object.keys(options.content["application/json"].schema.properties.settings.properties),
    ).toEqual(["inner_hash", "some_value"]);
    expect(warnings.some((w) => /^SprocketsController#/u.test(w))).toBe(false);
  });

  it("applies a literal global Jbuilder.deep_format_keys to jbuilder hash values", async () => {
    const global = getPath().resolve(
      import.meta.dirname,
      "fixtures/openapi-key-format-global/deep-format-keys.ts",
    );
    const { document } = await generate([global]);
    const paths = document.paths as Paths;
    const settings = (some: string, inner: string, deep: string) => ({
      type: "object",
      properties: {
        [some]: { type: "string" },
        [inner]: { type: "object", properties: { [deep]: { type: "number" } }, required: [deep] },
      },
      required: [some, inner],
    });
    expect(paths["/sprockets/options"].get.responses["200"]).toEqual({
      description: "200",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              settings: settings("someValue", "innerHash", "deepKey"),
              scoped: {
                type: "object",
                properties: { rawSettings: settings("some_value", "inner_hash", "deep_key") },
                required: ["rawSettings"],
              },
            },
            required: ["settings", "scoped"],
          },
        },
      },
    });
  });

  it.each(["key-format.ts", "subclass.ts", "twice.ts", "deep-format-keys.ts"])(
    "leaves jbuilder bodies untyped under a non-literal key_format! (%s)",
    async (file) => {
      const dynamic = getPath().resolve(
        import.meta.dirname,
        "fixtures/openapi-key-format-dynamic",
        file,
      );
      const { document, warnings } = await generate([dynamic]);
      const paths = document.paths as Paths;
      expect(paths["/sprockets/{id}"].get.responses["200"]).toEqual({
        description: "200",
        content: { "application/json": {} },
      });
      expect(warnings).toContain(
        "jbuilder keys are formatted (keyFormat / deepFormatKeys); jbuilder bodies are untyped",
      );
    },
  );

  it("types a jbuilder merge! of a hash or an array", async () => {
    const { document } = await generate();
    const paths = document.paths as Paths;
    const schema = (path: string) =>
      (
        paths[path].get.responses["200"] as {
          content: Record<string, { schema?: unknown }>;
        }
      ).content["application/json"].schema;
    expect(schema("/bolts/{id}")).toEqual({
      type: "object",
      properties: {
        id: { type: "number" },
        headSize: { type: "number" },
        driveKind: { type: "string" },
      },
      required: ["id", "headSize", "driveKind"],
    });
    expect(schema("/bolts/plain")).toEqual({
      type: "object",
      properties: { head_size: { type: "number" }, drive_kind: { type: "string" } },
      required: ["head_size", "drive_kind"],
    });
    expect(schema("/bolts")).toEqual({
      type: "array",
      items: {
        type: "object",
        properties: { boltLength: { type: "number" } },
        required: ["boltLength"],
      },
    });
    expect(schema("/bolts/clash")).toEqual({
      type: "object",
      properties: { head_size: { type: "number" }, drive_kind: { type: "string" } },
      required: ["head_size", "drive_kind"],
    });
    expect(schema("/bolts/nested")).toEqual({
      type: "object",
      properties: {
        head: {
          type: "object",
          properties: { head_size: { type: "number" }, drive_kind: { type: "string" } },
          required: ["head_size", "drive_kind"],
        },
      },
      required: ["head"],
    });
    expect(schema("/bolts/toggled")).toEqual({
      type: "object",
      properties: {
        head: {
          type: "object",
          properties: { headSize: { type: "number" }, drive_kind: { type: "string" } },
          required: ["headSize", "drive_kind"],
        },
      },
      required: ["head"],
    });
    expect(schema("/bolts/flat")).toEqual({
      type: "object",
      properties: { head: { type: "number" } },
      required: ["head"],
    });
    for (const action of ["raw", "indexed", "optional", "mapped", "tupled", "maybe", "partial"]) {
      expect(schema(`/bolts/${action}`)).toBeUndefined();
    }
  });

  it("types a jbuilder cache! block, a call and a collection partial", async () => {
    const { document, warnings } = await generate();
    const paths = document.paths as Paths;
    const schema = (action: string) =>
      (
        paths[`/nuts/${action}`].get.responses["200"] as {
          content: Record<string, { schema?: unknown }>;
        }
      ).content["application/json"].schema;
    const object = (properties: Record<string, unknown>) => ({
      type: "object",
      properties,
      required: Object.keys(properties),
    });
    const [id, name] = [{ type: "number" }, { type: "string" }];
    const nut = object({ id, name });
    expect(schema("cached")).toEqual(object({ total: id, name }));
    expect(schema("merged")).toEqual(object({ nut }));
    expect(schema("root")).toEqual({ type: "array", items: object({ id }) });
    expect(schema("called")).toEqual(nut);
    expect(schema("each")).toEqual({ type: "array", items: object({ name }) });
    expect(schema("collection")).toEqual({ type: "array", items: nut });
    expect(schema("inline")).toEqual(object({ nut }));
    expect(schema("inlines")).toEqual(object({ nuts: { type: "array", items: nut } }));
    expect(schema("mapped")).toEqual(
      object({ index: { type: "object", additionalProperties: object({ nutId: id }) } }),
    );
    expect(schema("paired")).toEqual(object({ nuts: { type: "array", items: nut } }));
    expect(warnings.filter((w) => w.startsWith("NutsController"))).toEqual([
      "NutsController#late: json body is untyped (app/views/nuts/late.json.jbuilder)",
      "NutsController#listed: json body is untyped (app/views/nuts/listed.json.jbuilder)",
      "NutsController#trailing: json body is untyped (app/views/nuts/trailing.json.jbuilder)",
      "NutsController#deep: json body is untyped (app/views/nuts/deep.json.jbuilder)",
      "NutsController#shared: json body is untyped (app/views/nuts/shared.json.jbuilder)",
      "NutsController#shelled: json body is untyped (app/views/nuts/shelled.json.jbuilder): Object#asJson serializes the instance variables of Shell, which its type does not name; declare asJson on Shell",
    ]);
  });
});
