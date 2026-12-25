import {
  Dir,
  File,
  FileUtils,
  TopLevel,
  rbFLoad,
  registerCompiledFiles,
} from "@blazetrails/ruby-compat";
import { Loader, Registry } from "@blazetrails/zeitwerk";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Template } from "@blazetrails/actionview";
import { buildAutoload, watchAutoload } from "../lib/build-autoload.js";
import { buildViews } from "../lib/build-views.js";

describe("buildAutoload", () => {
  const seats = TopLevel as Record<string, unknown>;
  const pwd = Dir.pwd();

  afterEach(() => {
    Dir.chdir(pwd);
    delete seats.Trails;
    Registry.loaders.clear();
  });

  it("boots through setup_main_autoloader and writes the walk it set up", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("app");
      File.write("app/widget.ts", 'throw new Error("imported at build time");');
      const main = new Loader();
      main.tag = "main";
      const ran: string[] = [];
      const initializer = (name: string, run: () => unknown = () => {}) => ({
        name,
        belongsTo: () => true,
        run: async () => {
          ran.push(name);
          await run();
        },
      });
      seats.Trails = {
        application: {
          config: { root: File.dirname(Dir.pwd()) },
          autoloaders: { main },
          initializers: {
            tsort: () => [
              initializer("first"),
              initializer("setup_main_autoloader", async () => {
                await main.pushDir("app");
                await main.setup();
                await main.eagerLoad();
              }),
              initializer("after"),
            ],
          },
        },
      };

      const [dir] = await buildAutoload();

      expect(ran).toEqual(["first", "setup_main_autoloader"]);
      expect(main.manifestRoot).toEqual(File.dirname(Dir.pwd()));
      const manifest = JSON.parse(File.read(File.join(dir, "manifest.json")));
      expect(Object.keys(manifest.constants)).toEqual(["Widget"]);
      expect(File.read(File.join(dir, "imports.generated.js"))).toContain(
        '"Widget": () => import(',
      );
      expect(Object.hasOwn(main, "setup")).toBe(false);
      expect(Object.hasOwn(main, "eagerLoad")).toBe(false);
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });

  it("writes an entry that installs each loader's imports before the environment boots", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("app");
      FileUtils.mkdirP("config");
      File.write("app/widget.ts", 'throw new Error("imported at build time");');
      File.write(
        "config/application.ts",
        "await new Promise((resolve) => setTimeout(resolve));\nglobalThis.__applicationLoaded = true;\nexport {};\n",
      );
      File.write("config/environment.ts", "export default null;\n");
      const main = new Loader();
      main.tag = "trails.main";
      seats.Trails = {
        application: {
          config: { root: Dir.pwd() },
          autoloaders: { main },
          initializers: {
            tsort: () => [
              {
                name: "setup_main_autoloader",
                belongsTo: () => true,
                run: async () => {
                  await main.pushDir("app");
                  await main.setup();
                },
              },
            ],
          },
        },
      };

      await buildAutoload();

      expect(File.read(".trails/entry.generated.js")).toEqual(
        [
          'import { loadedFileExports, rbFRequireFile } from "@blazetrails/ruby-compat";',
          'import { Application } from "@blazetrails/trailties";',
          'import "./autoload/install.generated.js";',
          "",
          "export default async () => {",
          "  const environment = `${Application.findRoot(import.meta.dirname)}/config/environment.ts`;",
          "  await rbFRequireFile(environment);",
          "  return loadedFileExports(environment).default;",
          "};",
          "",
        ].join("\n"),
      );
      const install = File.read(".trails/autoload/install.generated.js");
      expect(install).toContain('import "../../config/application.ts";');
      expect(install).toContain('import "@blazetrails/ruby-compat/psych-yaml";');
      expect(install).toContain(
        'import { imports as imports0 } from "./trails.main/imports.generated.js";',
      );
      expect(install).toContain(
        'import manifest0 from "./trails.main/manifest.json" with { type: "json" };',
      );
      expect(install).toContain('"trails.main": [imports0, manifest0],');
      expect(install).toContain("[loader.imports, loader.manifest] = byTag[loader.tag]");

      let sawApplication: unknown;
      vi.doMock("@blazetrails/ruby-compat/psych-yaml", () => ({}));
      vi.doMock("@blazetrails/trailties", () => ({
        Application: { findRoot: () => tmp },
        Trails: {
          autoloaders: {
            each: (block: (loader: Loader) => void) => {
              sawApplication = (globalThis as Record<string, unknown>).__applicationLoaded;
              block(main);
            },
          },
        },
      }));
      const globals = globalThis as Record<string, unknown>;
      delete globals.__applicationLoaded;
      vi.resetModules();
      try {
        await import(File.expandPath(".trails/autoload/install.generated.js"));
        expect(sawApplication).toBe(true);
        expect(Object.keys(main.imports!)).toEqual(["Widget"]);
        expect(main.manifest).toEqual(
          JSON.parse(File.read(".trails/autoload/trails.main/manifest.json")),
        );
      } finally {
        vi.doUnmock("@blazetrails/trailties");
        vi.doUnmock("@blazetrails/ruby-compat/psych-yaml");
        delete globals.__applicationLoaded;
      }
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });

  it("writes no entry when there is no application", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("app");
      const main = new Loader();
      main.tag = "main";
      await main.pushDir("app");

      await buildAutoload();

      expect(File.isExist(".trails/entry.generated.js")).toBe(false);
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });

  it("walks the once loader without importing its files", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("once");
      File.write("once/widget.ts", 'throw new Error("imported at build time");');
      const once = new Loader();
      once.tag = "once";
      seats.Trails = {
        application: {
          config: { root: Dir.pwd() },
          autoloaders: { once },
          initializers: {
            tsort: () => [
              {
                name: "setup_once_autoloader",
                belongsTo: () => true,
                run: async () => {
                  await once.pushDir("once");
                  await once.setup();
                  await once.eagerLoad();
                },
              },
            ],
          },
        },
      };

      const [dir] = await buildAutoload();

      const manifest = JSON.parse(File.read(File.join(dir, "manifest.json")));
      expect(Object.keys(manifest.constants)).toEqual(["Widget"]);
      expect(manifest.shadowed).toEqual([]);
      expect(Object.hasOwn(once, "eagerLoad")).toBe(false);
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });

  it("writes a boot file that registers the routes, environments, initializers and seeds", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      for (const dir of [
        "config/environments",
        "config/initializers/deep",
        "config/routes",
        "config/locales/admin",
        "db",
        "app/helpers/admin",
        "config/storage",
        "lib/helpers",
      ]) {
        FileUtils.mkdirP(dir);
      }
      File.write("config/application.ts", "export {};\n");
      File.write("config/environment.ts", "export default null;\n");
      File.write(
        "config/routes.ts",
        "globalThis.__routesEvaluated = (globalThis.__routesEvaluated ?? 0) + 1;\nexport const Drawn = {};\n",
      );
      File.write("config/routes/admin.ts", "export {};\n");
      File.write("config/environments/test.ts", "export {};\n");
      File.write("config/environments/production.ts", "export {};\n");
      File.write("config/environments/production.d.ts", "export {};\n");
      File.write("config/initializers/deep/inflections.ts", "export {};\n");
      File.write("config/locales/en.ts", "export const en = {};\n");
      File.write("config/locales/admin/fr.json", '{ "fr": {} }\n');
      File.write("db/seeds.ts", "export {};\n");
      File.write("app/helpers/application-helper.ts", "export {};\n");
      File.write("config/database.ts", "export default {};\n");
      File.write("config/cable.ts", "export default {};\n");
      File.write("config/storage.ts", "export default {};\n");
      File.write("config/storage/production.ts", "export default {};\n");
      File.write("config/types.d.ts", "export {};\n");
      File.write("config/my.settings.ts", "export default {};\n");
      File.write("app/helpers/admin/users_helper.ts", "export {};\n");
      File.write("app/helpers/format.ts", "export {};\n");
      File.write("app/helpers/posts-helper.test.ts", "export {};\n");
      File.write("lib/helpers/extra-helper.ts", "export {};\n");
      const root = Dir.pwd();
      const globs: Record<string, string> = {
        "config/routes": "**/*.{ts,js}",
        "config/environments": "test.{ts,js}",
        "config/initializers": "**/*.{ts,js}",
        "config/locales": "**/*.{ts,js,json}",
      };
      const paths = (engineRoot: string) => () => ({
        get: (key: string) => ({
          toAry: () => [key],
          extensions: () => globs[key]?.match(/\{(\S+)\}/)?.[1].split(","),
          existent: () => {
            const full = File.expandPath(key, engineRoot);
            if (globs[key] === undefined) return File.isExist(full) ? [full] : [];
            if (!File.isDirectory(full)) return [];
            const found = Dir.glob(globs[key], 0, { base: full });
            return found.sort().map((file) => File.join(full, file));
          },
        }),
      });
      const engineRoot = File.expandPath("vendor/blog");
      FileUtils.mkdirP(`${engineRoot}/config/initializers`);
      File.write(`${engineRoot}/config/routes.ts`, "export {};\n");
      File.write(`${engineRoot}/config/initializers/blog.ts`, "export {};\n");
      seats.Trails = {
        application: {
          config: { root, helpersPaths: [File.expandPath("lib/helpers")] },
          paths: paths(root),
          railties: () => [{ config: { root: engineRoot }, paths: paths(engineRoot) }, {}],
          initializers: { tsort: () => [] },
        },
      };

      FileUtils.mkdirP("vendor/guest/locales");
      File.write("vendor/guest/locales/fr.js", "export const fr = {};\n");
      const guestLocale = File.expandPath("vendor/guest/locales/fr.js");
      const bundledLocale = File.expandPath("vendor/framework/locale/en.js");
      seats.I18n = { loadPath: () => [bundledLocale, [guestLocale]] };

      await buildAutoload();
      expect(File.read(".trails/boot.generated.js")).not.toMatch(/config\/locales|vendor\/guest/);
      await buildAutoload({ locales: true });

      const boot = File.read(".trails/boot.generated.js");
      for (const rel of [
        "config/routes.ts",
        "config/routes/admin.ts",
        "config/environments/production.ts",
        "config/environments/test.ts",
        "config/initializers/deep/inflections.ts",
        "db/seeds.ts",
        "config/environment.ts",
        "vendor/blog/config/routes.ts",
        "vendor/blog/config/initializers/blog.ts",
      ]) {
        expect(boot).toContain(
          `${JSON.stringify(rel)}: async () => (await import("./compiled/${rel}")).default(),`,
        );
        expect(File.isExist(`.trails/compiled/${rel}`)).toBe(true);
      }
      for (const rel of [
        "app/helpers/application-helper.ts",
        "app/helpers/admin/users_helper.ts",
        "config/locales/en.ts",
        "vendor/guest/locales/fr.js",
        "config/database.ts",
        "config/cable.ts",
        "config/storage.ts",
        "config/storage/production.ts",
        "config/my.settings.ts",
        "lib/helpers/extra-helper.ts",
      ]) {
        expect(boot).toContain(`${JSON.stringify(rel)}: () => import("../${rel}"),`);
      }
      expect(boot).toContain(
        String.raw`"config/locales/admin/fr.json": async () => ({ source: "{ \"fr\": {} }\n" }),`,
      );
      expect(boot).not.toContain("vendor/framework");
      expect(boot).not.toContain("production.d.ts");
      expect(boot).not.toContain("app/helpers/format.ts");
      expect(boot).not.toContain("posts-helper.test.ts");
      expect(boot).not.toContain("config/types.d.ts");
      expect(boot).not.toContain('"config/initializers":');
      expect(File.read(".trails/autoload/install.generated.js")).toContain(
        'import "../boot.generated.js";',
      );

      const registered: [string, Record<string, () => Promise<unknown>>][] = [];
      const rootedFrom: (string | undefined)[] = [];
      vi.doMock("@blazetrails/trailties", () => ({
        Application: {
          findRoot: (from: string | undefined) => {
            rootedFrom.push(from);
            return root;
          },
        },
      }));
      vi.doMock("@blazetrails/ruby-compat", async (original) => ({
        ...(await original<object>()),
        registerCompiledFiles: (r: string, files: Record<string, () => Promise<unknown>>) => {
          registered.push([r, files]);
          registerCompiledFiles(r, files);
        },
      }));
      vi.resetModules();
      try {
        await import(File.expandPath(".trails/boot.generated.js"));
      } finally {
        vi.doUnmock("@blazetrails/ruby-compat");
        vi.doUnmock("@blazetrails/trailties");
      }
      expect(rootedFrom.map((from) => File.realpath(from!))).toEqual([
        File.realpath(File.expandPath(".trails")),
      ]);
      expect(registered.map(([r]) => File.expandPath(r))).toEqual([root]);
      expect((globalThis as Record<string, unknown>).__routesEvaluated).toBeUndefined();
      await rbFLoad(File.expandPath("config/routes.ts"));
      expect((globalThis as Record<string, unknown>).__routesEvaluated).toBe(1);
      expect(seats.Drawn).toEqual({});
    } finally {
      delete seats.Drawn;
      delete (globalThis as Record<string, unknown>).__routesEvaluated;
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });

  it("compiles a loaded file's exports, re-exports and relative imports into its function", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("config/initializers");
      File.write("config/application.ts", "export {};\n");
      File.write("config/environment.ts", "export default null;\n");
      File.write(
        "config/initializers/shared.ts",
        "export const a = 1;\nexport const b = 2;\nexport default 3;\n",
      );
      File.write(
        "config/initializers/exports.ts",
        [
          "export * from './shared.ts';",
          "export * as all from './shared.ts';",
          "export { b as c } from './shared.ts';",
          "export type T = number;",
          "export const d = (await import('./shared.ts')).a;",
          "export default class {}",
          "",
        ].join("\n"),
      );
      File.write(
        "config/initializers/meta.ts",
        "export const here = import.meta.dirname;\nexport const sibling = import.meta.resolve('./sibling.ts');\n",
      );
      const root = Dir.pwd();
      seats.Trails = {
        application: {
          config: { root },
          paths: () => ({
            get: (key: string) =>
              key === "config/initializers"
                ? {
                    toAry: () => [key],
                    extensions: () => undefined,
                    existent: () => [File.expandPath("config/initializers/exports.ts")],
                  }
                : undefined,
          }),
          initializers: { tsort: () => [] },
        },
      };

      await buildAutoload();

      const compiled = await import(
        File.expandPath(".trails/compiled/config/initializers/exports.ts")
      );
      const exports = await compiled.default();
      expect(exports.a).toBe(1);
      expect(exports.b).toBe(2);
      expect(exports.all.default).toBe(3);
      expect(exports.c).toBe(2);
      expect(exports.d).toBe(1);
      expect(typeof exports.default).toBe("function");
      expect(Object.hasOwn(exports, "T")).toBe(false);

      seats.Trails = {
        application: {
          config: { root },
          paths: () => ({
            get: (key: string) =>
              key === "config/initializers"
                ? {
                    toAry: () => [key],
                    extensions: () => undefined,
                    existent: () => [File.expandPath("config/initializers/meta.ts")],
                  }
                : undefined,
          }),
          initializers: { tsort: () => [] },
        },
      };
      await buildAutoload();
      const meta = await import(File.expandPath(".trails/compiled/config/initializers/meta.ts"));
      const metaExports = await meta.default();
      expect(File.realpath(metaExports.here)).toBe(
        File.realpath(File.expandPath("config/initializers")),
      );
      expect(metaExports.sibling).toBe(
        new URL("sibling.ts", `file://${File.expandPath("config/initializers")}/`).href,
      );
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });

  it("renders a view from the boot map with app/views absent", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("app/views/posts");
      FileUtils.mkdirP("config");
      File.write("config/application.ts", "export {};\n");
      File.write("config/environment.ts", "export default null;\n");
      File.write("app/views/posts/index.html.tse", "<%# locals: (title:) %><h1><%= title %></h1>");
      const root = Dir.pwd();
      await buildViews({ cwd: root });
      seats.Trails = {
        application: {
          config: { root },
          paths: () => ({
            get: (key: string) => ({
              toAry: () => [key],
              extensions: () => undefined,
              existent: () => {
                const full = File.expandPath(key, root);
                return File.isExist(full) ? [full] : [];
              },
            }),
          }),
          initializers: { tsort: () => [] },
        },
      };

      await buildAutoload();

      expect(File.read(".trails/boot.generated.js")).toContain(
        '"app/views/posts/index.html.tse": async () => ({ ...(await import("./views/posts/index.html.tse.js")), source: ',
      );
      FileUtils.rmRf("app/views");
      vi.doMock("@blazetrails/trailties", () => ({ Application: { findRoot: () => root } }));
      await import(File.expandPath(".trails/boot.generated.js"));
      vi.doUnmock("@blazetrails/trailties");
      const { Base, FileSystemResolver, LookupContext } = await import("@blazetrails/actionview");

      const ctx = new LookupContext(null, {}, []);
      ctx.appendViewPaths([new FileSystemResolver(File.expandPath("app/views"))]);
      const template = ctx.findTemplate("index", ["posts"], false, ["title"]) as Template;
      const html = await template.render(new (Base.withEmptyTemplateCache())(null, {}, null), {
        title: "Posts",
      });

      expect(String(html)).toBe("<h1>Posts</h1>");
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });
  it("compiles the application's views before writing the boot map", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    const elsewhere = Dir.mktmpdir("build-autoload-cwd");
    try {
      FileUtils.mkdirP(`${tmp}/app/views/posts`);
      FileUtils.mkdirP(`${tmp}/config`);
      File.write(`${tmp}/config/application.ts`, "export {};\n");
      File.write(`${tmp}/config/environment.ts`, "export default null;\n");
      File.write(`${tmp}/app/views/posts/index.html.tse`, "<h1>Posts</h1>");
      const root = File.realpath(tmp);
      let tsorted = 0;
      const main = new Loader();
      main.tag = "trails.main";
      seats.Trails = {
        application: {
          config: { root },
          paths: () => ({
            get: (key: string) => ({
              toAry: () => [key],
              extensions: () => undefined,
              existent: () => {
                const full = File.expandPath(key, root);
                return File.isExist(full) ? [full] : [];
              },
            }),
          }),
          initializers: { tsort: () => ((tsorted += 1), []) },
          autoloaders: { main },
          isInitialized: () => true,
          reloadRoutesUnlessLoaded: async () => true,
          routes: () => ({
            namedRoutes: { helperNames: () => [] },
            mountedHelpers: () => class {},
          }),
          railties: () => [],
        },
      };
      Dir.chdir(elsewhere);

      await buildAutoload({ cwd: root, views: true });

      expect(File.isExist(`${root}/.trails/views/posts/index.html.tse.js`)).toBe(true);
      expect(File.isExist(`${elsewhere}/.trails`)).toBe(false);
      expect(tsorted).toBe(0);
      expect(File.read(`${root}/.trails/autoload/install.generated.js`)).toContain(
        '"trails.main": [imports0, manifest0],',
      );
      expect(File.read(`${root}/.trails/boot.generated.js`)).toContain(
        '"app/views/posts/index.html.tse": async () => ({ ...(await import("./views/posts/index.html.tse.js")), source: ',
      );
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
      FileUtils.rmRf(elsewhere);
    }
  });

  it("rewrites the constant table when a file under a root is added or removed", async () => {
    const tmp = Dir.mktmpdir("build-autoload");
    Dir.chdir(tmp);
    try {
      FileUtils.mkdirP("app/models/admin");
      File.write("app/models/post.ts", "export class Post {}");
      File.write("app/models/admin/user.ts", "export class User {}");
      const main = new Loader();
      main.tag = "main";
      await main.pushDir(File.join(Dir.pwd(), "app/models"));
      const [dir] = await buildAutoload();
      const table = File.join(dir, "constants.generated.d.ts");
      expect(File.read(table)).toContain(
        '"Post": typeof import("../../../app/models/post.js").Post;',
      );
      expect(File.read(table)).toContain('"Admin": object;');

      const past = new Date(2000, 0, 1);
      await File.utimeAsync(past, past, table);
      await buildAutoload();
      expect(File.mtime(table).getTime()).toBe(past.getTime());

      const watcher = await watchAutoload();
      try {
        File.write("app/models/comment.ts", "export class Comment {}");
        await vi.waitFor(() => expect(File.read(table)).toContain('"Comment": typeof import('), {
          timeout: 5000,
        });
        FileUtils.mkdirP("app/models/log");
        File.write("app/models/log/entry.ts", "export class Entry {}");
        await vi.waitFor(() => expect(File.read(table)).toContain('"Log::Entry": typeof import('), {
          timeout: 5000,
        });
        File.delete("app/models/post.ts");
        await vi.waitFor(() => expect(File.read(table)).not.toContain('"Post"'), {
          timeout: 5000,
        });
      } finally {
        await watcher.close();
      }
    } finally {
      Dir.chdir(pwd);
      FileUtils.rmRf(tmp);
    }
  });
});
