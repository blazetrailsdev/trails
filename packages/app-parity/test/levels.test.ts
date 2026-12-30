import { describe, expect, it } from "vitest";
import { defineParityConfig } from "../lib/config.js";
import {
  LEVELS,
  SURFACE_LEVELS,
  levelOf,
  resolveLevels,
  testedLevelOf,
  type LevelsConfig,
} from "../lib/levels.js";
import { resolveApp } from "../lib/load-config.js";
import { buildReport } from "../lib/report.js";

const roots = { rails: { root: "." }, port: { root: "." } };

describe("levels", () => {
  it("maps a Rails path to its level", () => {
    const files = {
      "db/schema.rb": "schema",
      "db/stats_schema.rb": "schema",
      "db/structure.sql": "schema",
      "db/migrate/20240101000000_create_books.rb": "schema",
      "app/models/book.rb": "models",
      "app/models/concerns/book/sluggable.rb": "models",
      "app/controllers/books/leaves_controller.rb": "controllers",
      "config/routes.rb": "routes",
      "config/routes/admin.rb": "routes",
      "app/views/books/show.html.erb": "views",
      "app/helpers/books_helper.rb": "views",
      "app/jobs/import_job.rb": "jobs",
      "app/mailers/book_mailer.rb": "jobs",
      "app/channels/application_cable/connection.rb": "jobs",
      "Gemfile.lock": "gems",
      "config/application.rb": "config",
      "config/environments/test.rb": "config",
      "config/initializers/assets.rb": "config",
      "test/models/book_test.rb": "tests",
      "spec/models/book_spec.rb": "tests",
      "lib/markdown_renderer.rb": "other",
      "app/serializers/book_serializer.rb": "other",
    };
    const levels = resolveLevels();
    expect(Object.fromEntries(Object.keys(files).map((f) => [f, levelOf(f, levels)]))).toEqual(
      files,
    );
  });

  it("maps a test file to the level of the file it tests", () => {
    const files = {
      "test/models/book_test.rb": "models",
      "spec/models/book_spec.rb": "models",
      "test/controllers/books_controller_test.rb": "controllers",
      "spec/requests/books_spec.rb": "controllers",
      "spec/routing/books_routing_spec.rb": "routes",
      "spec/helpers/books_helper_spec.rb": "views",
      "spec/views/books/show.html.erb_spec.rb": "views",
      "test/mailers/book_mailer_test.rb": "jobs",
      "test/system/publish_test.rb": "other",
      "spec/lib/config_spec.rb": "other",
      "spec/book_spec.rb": "other",
      "packs/shop/spec/models/cart_spec.rb": "models",
    };
    const levels = resolveLevels({ models: { paths: ["app/models/**", "packs/*/app/models/**"] } });
    expect(
      Object.fromEntries(Object.keys(files).map((f) => [f, testedLevelOf(f, levels)])),
    ).toEqual(files);
  });

  it("replaces a level's globs with its paths", () => {
    const levels = resolveLevels({ views: { paths: ["app/components/**"] } });
    expect(levelOf("app/components/card.rb", levels)).toBe("views");
    expect(levelOf("app/helpers/books_helper.rb", levels)).toBe("other");
  });

  it("names both globs when two levels claim a file", () => {
    const levels = resolveLevels({ other: { paths: ["app/models/legacy/*.rb"] } });
    expect(() => levelOf("app/models/legacy/import.rb", levels)).toThrow(
      'app/models/legacy/import.rb is claimed by two levels: models ("app/models/**") and other ("app/models/legacy/*.rb")',
    );
  });

  it("excludes a whole file by its path", () => {
    const exclude = [{ path: "app/models/legacy.rb", reason: "gone" }];
    const file = (rubyFile: string) => ({
      rubyFile,
      tsFile: null,
      surface: "api" as const,
      items: [{ name: "A#a", line: 1, status: "missing" as const }],
      extra: [],
    });
    const { levels } = buildReport(
      "app",
      resolveLevels({ models: { exclude } }),
      ["api"],
      [file("app/models/legacy.rb"), file("app/models/book.rb")],
    );
    expect(levels.models?.items.map((i) => i.excluded)).toEqual(["gone", undefined]);
    expect(levels.models).toMatchObject({ total: 1, excluded: 1 });
  });

  it("reads surfaces and floors as aliases", () => {
    const levels = resolveLevels({}, ["api", "tests"], { tests: 90 });
    expect(LEVELS.filter((l) => levels[l].disabled)).toEqual(["schema", "gems"]);
    expect(levels.gems.disabled).toEqual({ reason: "not in surfaces" });
    expect(levels.tests.floor).toBe(90);
    expect(resolveLevels({}, ["deps"], { deps: 50 }).gems).toMatchObject({ floor: 50 });
    expect(resolveLevels({ tests: { floor: 95 } }, undefined, { tests: 90 }).tests.floor).toBe(95);
    expect(resolveLevels({ tests: { floor: 90 } }, undefined, { tests: 95 }).tests.floor).toBe(95);
    const floors = { api: 92.1 };
    expect(resolveApp({ ...roots, floors }, "/a/parity.config.ts")).toMatchObject({ floors });
  });

  it("rejects a floor on a level that is not counted", () => {
    expect(() => resolveLevels({}, ["api"], { tests: 90 })).toThrow(
      "the tests level has a floor, but is disabled (not in surfaces)",
    );
    expect(() => resolveLevels({}, ["tests"], { api: 90 })).toThrow("surfaces leaves api out");
    expect(() => resolveLevels({}, ["api"], { models: 90 })).toThrow("surfaces leaves models out");
    const disabled = { reason: "later" };
    const off = Object.fromEntries(SURFACE_LEVELS.api.map((l) => [l, { disabled }]));
    expect(() => resolveLevels(off, undefined, { api: 90 })).toThrow(
      "every level of the api surface is disabled",
    );
  });

  it("rejects an unknown level or key, and an exclusion with no reason", () => {
    const path = "app/models/a.rb";
    const invalid: [LevelsConfig, string][] = [
      // @ts-expect-error -- unknown level
      [{ model: {} }, "levels: unknown level model"],
      // @ts-expect-error -- unknown key
      [{ models: { path: [] } }, "levels.models: unknown key path"],
      // @ts-expect-error -- bare string
      [{ models: { exclude: [path] } }, "levels.models.exclude[0] must be an object"],
      // @ts-expect-error -- no reason
      [{ models: { exclude: [{ path }] } }, "levels.models.exclude[0] needs a non-empty reason"],
      // @ts-expect-error -- not a string
      [{ models: { exclude: [{ path, item: 5, reason: "x" }] } }, "levels.models.exclude[0].item"],
      // @ts-expect-error -- bare string
      [{ models: { disabled: "later" } }, "levels.models.disabled must be an object"],
      [{ models: { disabled: { reason: " " } } }, "levels.models.disabled needs a non-empty"],
      [{ controllers: { filters: ["a b"] } }, "levels.controllers.filters must be an array"],
      [{ views: { extensions: { ".erb": "tse" } } }, "levels.views.extensions must map"],
      [{ models: { macros: { "acts as": [] } } }, "levels.models.macros must map"],
      [{ schema: { databases: { a: "b.ts" } } }, "levels.schema.databases must map"],
      // @ts-expect-error -- unknown dialect
      [{ schema: { structureSqlDialect: "db2" } }, "levels.schema.structureSqlDialect must be"],
      // @ts-expect-error -- not a boolean
      [{ schema: { migrations: "no" } }, "levels.schema.migrations must be a boolean"],
      // @ts-expect-error -- not a string
      [{ config: { exclude: [{ setting: 5, reason: "x" }] } }, "levels.config.exclude[0].setting"],
      [{ config: { exclude: [{ setting: "a", reason: "" }] } }, "levels.config.exclude[0] needs"],
      // @ts-expect-error -- not a string
      [{ routes: { exclude: [{ route: 5, reason: "x" }] } }, "levels.routes.exclude[0].route"],
      [{ gems: { exclude: [{ gem: "a", reason: "" }] } }, "levels.gems.exclude[0] needs"],
      // @ts-expect-error -- not a string
      [{ gems: { localPackages: { a: 5 } } }, "levels.gems.localPackages must map"],
      // @ts-expect-error -- the config level's key
      [{ models: { exclude: [{ setting: "a", reason: "x" }] } }, "levels.models.exclude[0]: un"],
      // @ts-expect-error -- another level's key
      [{ models: { filters: [] } }, "levels.models: unknown key filters"],
      // @ts-expect-error -- unknown framework
      [{ tests: { framework: "jest" } }, "levels.tests.framework must be one of auto, minitest"],
      // @ts-expect-error -- unknown rule
      [{ tests: { nameJoin: "all" } }, "levels.tests.nameJoin must be one of nested, leaf"],
      [{ models: { floor: NaN } }, "levels.models.floor must be a percentage"],
    ];
    for (const [levels, message] of invalid) {
      expect(() => resolveApp(defineParityConfig({ ...roots, levels }), "/a/p.ts")).toThrow(
        `/a/p.ts: ${message}`,
      );
    }
  });
});
