import {
  createRunnableDevEnvironment,
  mergeConfig,
  normalizePath,
  type BuildEnvironmentOptions,
  type Connect,
  type Plugin,
  type RunnableDevEnvironment,
  type ViteDevServer,
} from "vite";
import { Handler } from "@blazetrails/rackup";
import { File } from "@blazetrails/ruby-compat/file";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import type { HttpRequest, HttpSocket } from "@blazetrails/ruby-compat/http-adapter";
import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import { autoloadPlugin } from "./autoload.js";

export interface TrailsPluginOptions {
  app?: RackApp | RackMiddleware;
  server?: boolean;
  target?: "node";
  entry?: string;
}

/** @noRailsEquivalent PERMANENT */
export interface TrailsPluginApi {
  server: boolean;
  app: RackApp | RackMiddleware | undefined;
  load(server: ViteDevServer, path: string): Promise<void>;
}

const FRAMEWORK = "virtual:trails/framework";
const FRAMEWORK_FILE = "/.trails/framework.virtual.js";
const INSTALL_FILE = "/.trails/autoload/install.generated.js";
const RACKUP_FILE = /^\/config\.[jt]s$/;
const ENVIRONMENT_FILE = /^\/config\/environment\.[jt]s$/;
const EXTERNAL = "trails-external:";
const EXTERNAL_IMPORT = /(["'])[./]*trails-external:(.+?)\1/g;
const TRAILTIES = "@blazetrails/trailties";
/** @noRailsEquivalent PERMANENT */
const WORKSPACE_EXTERNAL = {
  test: { server: { deps: { external: [/\/packages\/[^/]+\/dist\//] } } },
};
const UNWATCHED = ["log", "tmp", "storage", ".trails"];
const VITE_DENY = [".env", ".env.*", "*.{crt,pem}", "**/.git/**"];
const UNSERVED = ["config", "db", "log", "storage", "tmp", ".trails"];

/** @noRailsEquivalent PERMANENT */
async function applicationRoot(viteRoot: string): Promise<string> {
  const path = getPath();
  const root = path.resolve(viteRoot);
  for (let dir = root; ; dir = path.dirname(dir)) {
    for (const ext of ["ts", "js"]) {
      if (await getFs().exists(path.join(dir, "config", `environment.${ext}`))) return dir;
    }
    if (path.dirname(dir) === dir) return root;
  }
}

/** @noRailsEquivalent PERMANENT */
function isWorkspaceLinked(): boolean {
  return !import.meta.resolve(`${TRAILTIES}/trails`).includes("/node_modules/");
}

/** @noRailsEquivalent PERMANENT */
export function trailsPlugin(options: TrailsPluginOptions = {}): Plugin<TrailsPluginApi> {
  const autoload = autoloadPlugin(applicationRoot);
  let handler: InstanceType<typeof Handler.Node> | undefined;
  let root = "";
  let isBuilding = false;
  let entry = "";
  let ownBuild: BuildEnvironmentOptions = {};
  let restartNoticed = false;

  const api: TrailsPluginApi = {
    server: options.server ?? false,
    app: options.app,

    async load(server, path) {
      const { runner } = server.environments.ssr as RunnableDevEnvironment;
      const { Trails } = await import("@blazetrails/trailties/trails");
      const framework = await runner.import<{ Trails: unknown }>(FRAMEWORK);
      if (framework.Trails !== Trails) {
        throw new RuntimeError(
          `${TRAILTIES} was loaded twice: the copy Vite's module runner evaluates is not the one \`trails server\` runs. Keep ${TRAILTIES} external to the ssr environment`,
        );
      }
      const graph = `${getPath().pathToFileURL!(root).href}/`;
      setLoadImporter((url) =>
        url.startsWith(graph) && !url.slice(graph.length).includes("node_modules/")
          ? runner.import(url)
          : import(url),
      );
      await runner.import(path);
      Trails.application!.config.beforeInitialize((app) => {
        app.config.enableReloading = false;
        const { middleware } = app.config;
        type Middleware = Parameters<typeof middleware.delete>[0];
        const { ViteAssets } = TopLevel as { ViteAssets?: { DevServerProxy: Middleware } };
        if (ViteAssets !== undefined) middleware.delete(ViteAssets.DevServerProxy);
      });
    },
  };

  return {
    ...autoload,
    name: "trails",
    enforce: "post",
    api,

    async config(config, { command }) {
      const base = autoload.config(config);
      isBuilding = options.target === "node" && command === "build" && !config.build?.ssr;
      if (isBuilding) {
        root = normalizePath(await File.realpathAsync(await applicationRoot(config.root ?? ".")));
        const isTyped = await getFs().exists(getPath().join(root, "config.ts"));
        entry = normalizePath(
          getPath().join(root, options.entry ?? (isTyped ? "config.ts" : "config.js")),
        );
        ownBuild = config.environments?.ssr?.build ?? {};
        return {
          ...base,
          builder: {},
          environments: {
            ssr: isWorkspaceLinked() ? { resolve: { external: true } } : {},
          },
        };
      }
      if (!api.server) return isWorkspaceLinked() ? mergeConfig(base, WORKSPACE_EXTERNAL) : base;
      root = await applicationRoot(config.root ?? ".");
      const pattern = root.replace(/[\\*?[\]{}()!+@|]/g, "\\$&");
      const unwatched = UNWATCHED.map((dir) => getPath().join(root, dir));
      return {
        ...base,
        environments: {
          ssr: {
            ...(isWorkspaceLinked() ? { resolve: { external: true } } : {}),
            dev: {
              createEnvironment: (name, config) =>
                createRunnableDevEnvironment(name, config, {
                  runnerOptions: { hmr: { logger: false } },
                }),
            },
          },
        },
        server: {
          fs: { deny: [...VITE_DENY, "*.key", ...UNSERVED.map((dir) => `${pattern}/${dir}/**`)] },
          watch: {
            ignored: [
              (file: string) => unwatched.some((dir) => file === dir || file.startsWith(`${dir}/`)),
            ],
          },
        },
      };
    },

    configEnvironment(name, config) {
      if (!isBuilding || name !== "ssr") return;
      const external = config.build?.rollupOptions?.external ?? [];
      const isBundled = config.resolve?.noExternal === true;
      config.build = mergeConfig<{ build: BuildEnvironmentOptions }, object>(
        {
          build: {
            outDir: getPath().join(root, "dist"),
            emptyOutDir: true,
            copyPublicDir: false,
            target: "esnext",
            minify: false,
            rollupOptions: {
              input: entry,
              output: {
                format: "es",
                entryFileNames: ({ name }) => (name === "config" ? "server.js" : "[name].js"),
                preserveModules: true,
                preserveModulesRoot: root,
                paths: (id) => (getPath().isAbsolute!(id) ? `${EXTERNAL}${id}` : id),
              },
            },
          },
        },
        { build: ownBuild },
      ).build;
      config.build!.rollupOptions!.external = (id, importer, isResolved) => {
        const isExternal =
          typeof external === "function"
            ? external(id, importer, isResolved)
            : [external]
                .flat()
                .some((own) => (typeof own === "string" ? own === id : own.test(id)));
        if (isExternal) return true;
        if (isBundled || !isResolved || !getPath().isAbsolute!(id)) return false;
        const file = normalizePath(id);
        return (
          /\.[cm]?js$/.test(file) &&
          (file.includes("/node_modules/") || !file.startsWith(`${root}/`))
        );
      };
    },

    async buildStart() {
      if (!isBuilding || this.environment.name !== "ssr") return;
      const { buildAutoload } = await import("@blazetrails/trails-tsc");
      await buildAutoload({ cwd: root, views: true });
    },

    transform(code, id) {
      if (!isBuilding || this.environment.name !== "ssr") return autoload.transform(code, id);
      const file = id.replace(/\?.*$/, "");
      if (!file.startsWith(`${root}/`)) return null;
      const path = file.slice(root.length);
      if (file === entry && RACKUP_FILE.test(path)) {
        return { code: `${code}\nexport { Config as Server };`, map: null };
      }
      if (!ENVIRONMENT_FILE.test(path)) return null;
      return { code: `import ${JSON.stringify(`${root}${INSTALL_FILE}`)};${code}`, map: null };
    },

    renderChunk(code, { fileName }, { dir }) {
      if (!code.includes(EXTERNAL)) return null;
      const from = getPath().dirname(getPath().join(dir!, fileName));
      const rendered = code.replace(EXTERNAL_IMPORT, (_match, _quote, id: string) =>
        JSON.stringify(normalizePath(getPath().relative!(from, id))),
      );
      return { code: rendered, map: null };
    },

    resolveId(source, importer) {
      if (source === FRAMEWORK) return `${root}${FRAMEWORK_FILE}`;
      return autoload.resolveId(source, importer);
    },

    load(id) {
      if (id.endsWith(FRAMEWORK_FILE)) return `export { Trails } from "${TRAILTIES}/trails";\n`;
      return autoload.load(id);
    },

    async hotUpdate({ file, server }) {
      if (!api.server || this.environment.name !== "ssr") return;
      if (restartNoticed) return [];
      const { Trails } = await import("@blazetrails/trailties/trails");
      if (Trails.application != null) {
        const { main, once } = Trails.autoloaders;
        const dirs = [main, once].flatMap((loader) => loader.dirs() as readonly string[]);
        if (dirs.some((dir) => file.startsWith(`${dir}/`))) {
          restartNoticed = true;
          server.config.logger.warn(
            `${file} changed. Reloading is off under @blazetrails/vite-server-trails: restart \`trails server\` to load it`,
          );
        }
      }
      return [];
    },

    async configureServer(server: ViteDevServer) {
      if (!api.server && api.app === undefined) return;
      const node = (await Handler.get("node")) as typeof Handler.Node;
      if (api.server) {
        server.restart = async () => {
          server.config.logger.warn("Restart `trails server` to apply the Vite config change");
        };
      }
      const { hmr } = server.config.server;
      const httpServer = server.httpServer ?? (typeof hmr === "object" ? hmr.server : undefined);
      httpServer?.on("upgrade", (req, socket, head) => {
        const protocol = req.headers["sec-websocket-protocol"];
        if (protocol === "vite-hmr" || protocol === "vite-ping") return;
        if (api.app === undefined) return;
        handler ??= new node(api.app);
        handler
          .upgrade(
            req as unknown as HttpRequest,
            socket as unknown as HttpSocket,
            head as Uint8Array,
          )
          .catch((error: unknown) => {
            server.config.logger.error(
              error instanceof Error ? (error.stack ?? error.message) : String(error),
            );
            socket.destroy();
          });
      });
      const service: Connect.NextHandleFunction = (req, res, next) => {
        if (api.app === undefined) return next();
        handler ??= new node(api.app);
        handler.service(req, res).catch(next);
      };
      const { base } = server.config;
      const isBaseSplit = api.server && base !== "/";
      if (isBaseSplit) {
        server.middlewares.use((req, res, next) =>
          req.url!.startsWith(base) ? next() : service(req, res, next),
        );
      }
      return () => {
        server.middlewares.use((req, res, next) => {
          if (res.writableEnded) return;
          if (isBaseSplit) req.url = req.originalUrl;
          service(req, res, next);
        });
      };
    },
  };
}
