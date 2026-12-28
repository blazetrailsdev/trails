import { afterEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { createServer, type ViteDevServer, type UserConfig } from "vite";
import { autoloadPlugin } from "../lib/autoload.js";
import { trailsPlugin } from "../lib/plugin.js";

const fs = () => getFs();
const join = (...parts: string[]) => getPath().join(...parts);

type Registered = {
  root: string;
  files: Record<string, () => Promise<unknown>>;
  load(url: string): Promise<unknown> | undefined;
};

describe("virtual:trails/autoload", () => {
  let dir: string | undefined;
  let server: ViteDevServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
    if (dir) await fs().rm!(dir, { recursive: true, force: true });
    dir = undefined;
  });

  async function app(): Promise<string> {
    dir = await fs().mkdtemp!(join(Dir.tmpdir(), "trails-autoload-"));
    const files: Record<string, string> = {
      "config/application.ts": "export const application = true;\n",
      "config/environment.ts": "export const environment = true;\n",
      "config/initializers/inflections.ts": "export {};\n",
      "app/models/post.ts": "export class Post {}\n",
      "extras/money.ts": "export class Money {}\n",
      "app/models/post.test.ts": "export {};\n",
      "app/views/pwa/service-worker.js": "self.skipWaiting();\n",
      "test/models/post.ts": "export {};\n",
      "node_modules/pkg/index.js": "export {};\n",
      "load-stub.js": [
        "export function registerCompiledFiles(root, files, load) {",
        "  globalThis.__trailsAutoload = { root, files, load };",
        "}",
      ].join("\n"),
    };
    for (const [rel, body] of Object.entries(files)) {
      await fs().mkdir!(join(dir, rel, ".."), { recursive: true });
      await fs().writeFile!(join(dir, rel), body);
    }
    return dir;
  }

  it.each(["environment", "application"])(
    "registers the application's files from config/%s",
    async (entry) => {
      delete (globalThis as { __trailsAutoload?: Registered }).__trailsAutoload;
      const root = await app();
      server = await createServer({
        root,
        configFile: false,
        logLevel: "silent",
        server: { middlewareMode: true, hmr: false },
        resolve: {
          alias: {
            "@blazetrails/ruby-compat/load": join(root, "load-stub.js"),
            "@blazetrails/ruby-compat/fs-adapter": join(
              import.meta.dirname,
              "../../ruby-compat/lib/fs-adapter.ts",
            ),
          },
        },
        plugins: [trailsPlugin()],
      });
      await server.ssrLoadModule(`/config/${entry}.ts`);

      const {
        root: base,
        files,
        load,
      } = (globalThis as { __trailsAutoload?: Registered }).__trailsAutoload!;
      expect(base).toBe(join(root, ".trails"));
      const keys = Object.keys(files).sort();
      expect(keys).toEqual([
        "../app/models/post.ts",
        "../config/application.ts",
        "../config/initializers/inflections.ts",
        "../extras/money.ts",
        "../load-stub.js",
        "../test/models/post.ts",
      ]);
      const post = (await files["../app/models/post.ts"]()) as { Post: unknown };
      expect(post.Post).toBe(
        ((await server.ssrLoadModule("/app/models/post.ts")) as typeof post).Post,
      );

      const url = (rel: string) => getPath().pathToFileURL!(join(root, rel)).href;
      const fresh = (await load(`${url("app/models/post.ts")}?1`)) as typeof post;
      expect(fresh.Post).toBeDefined();
      expect(fresh.Post).not.toBe(post.Post);
      expect(load(url("../engine/app/models/post.ts"))).toBeUndefined();
      expect(load(url("node_modules/pkg/index.js"))).toBeUndefined();
    },
  );

  it("keeps the id of an application outside the Vite root and restores a root-relative one", async () => {
    const plugin = autoloadPlugin(() => "/site");
    await (plugin.configResolved as (config: object) => Promise<void>)({
      root: "/site/app",
      command: "build",
    });
    const id = plugin.resolveId("virtual:trails/autoload", "/engine/config/environment.ts")!;
    expect(id).toBe("/engine/.trails/autoload.virtual.js");
    expect(plugin.resolveId(id, undefined)).toBe(id);
    expect(plugin.resolveId("/.trails/autoload.virtual.js", undefined)).toBe(
      "/site/app/.trails/autoload.virtual.js",
    );
  });

  it("tables the files of the engine whose dummy application boots", async () => {
    const plugin = autoloadPlugin(() => "/bukkits");
    await (plugin.configResolved as (config: object) => Promise<void>)({
      root: "/bukkits",
      command: "build",
    });
    const code = plugin.load("/bukkits/test/dummy/.trails/autoload.virtual.js");
    expect(code).toContain('"../../../**/*.{ts,js}"');
    expect(code).toContain('"!../../../tmp/**"');
    expect(code).toContain('"!../tmp/**"');
  });

  it("leaves a module other than the boot files untouched", () => {
    const plugin = trailsPlugin() as unknown as { transform(code: string, id: string): unknown };
    expect(plugin.transform("x", "/app/config/routes.ts")).toBeNull();
    expect(plugin.transform("x", "/app/node_modules/a/config/environment.ts")).toBeNull();
  });

  it("hands vitest workers the application root as TRAILS_AUTOLOAD_TABLE", async () => {
    const plugin = trailsPlugin() as unknown as {
      config(config: object, env: object): Promise<{ test: { env: object } }>;
    };
    const env = { command: "serve" };
    expect((await plugin.config({ test: { root: "/app" } }, env)).test.env).toEqual({
      TRAILS_AUTOLOAD_TABLE: "/app",
    });
    expect((await plugin.config({ root: "/site" }, env)).test.env).toEqual({
      TRAILS_AUTOLOAD_TABLE: "/site",
    });
  });

  it("keeps test.root under vitest when another plugin moved the Vite root", async () => {
    const plugin = trailsPlugin() as unknown as {
      config(config: object, env: object): Promise<{ root?: string }>;
    };
    const config = { root: "/app/app/javascript", test: { root: "/app" } };
    const vitest = { ...config, plugins: [{ name: "vitest" }] };
    expect((await plugin.config(vitest, { command: "serve" })).root).toBe("/app");
    expect((await plugin.config(config, { command: "build" })).root).toBeUndefined();
  });

  it("seats the resolved root for an in-process server and clears it on close", async () => {
    const key = Symbol.for("@blazetrails/vite-plugin-trails:autoload-root");
    const root = await app();
    server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false },
      plugins: [trailsPlugin()],
    });
    expect((globalThis as Record<symbol, unknown>)[key]).toBe(root);
    await server.close();
    server = undefined;
    expect((globalThis as Record<symbol, unknown>)[key]).toBeUndefined();
  });

  it("marks no application root when it is given no way to resolve one", async () => {
    const key = Symbol.for("@blazetrails/vite-plugin-trails:autoload-root");
    const root = await app();
    const plugin = autoloadPlugin();
    expect(plugin.config({ test: { root } } as UserConfig)).toEqual({});
    server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false },
      plugins: [plugin],
    });
    expect((globalThis as Record<symbol, unknown>)[key]).toBeUndefined();
    expect(plugin.transform("x", `${root}/config/application.ts`)).not.toBeNull();
  });
});
