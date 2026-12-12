import {
  createRunnableDevEnvironment,
  type Plugin,
  type RunnableDevEnvironment,
  type ViteDevServer,
} from "vite";
import { Handler } from "@blazetrails/rackup";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import type { HttpRequest, HttpSocket } from "@blazetrails/ruby-compat/http-adapter";
import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import { autoloadPlugin } from "./autoload.js";

export interface TrailsPluginOptions {
  app?: RackApp | RackMiddleware;
  server?: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface TrailsPluginApi {
  server: boolean;
  app: RackApp | RackMiddleware | undefined;
  load(server: ViteDevServer, path: string): Promise<void>;
}

const FRAMEWORK = "virtual:trails/framework";
const FRAMEWORK_FILE = "/.trails/framework.virtual.js";
const TRAILTIES = "@blazetrails/trailties";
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
async function isWorkspaceLinked(root: string): Promise<boolean> {
  const path = getPath();
  for (let dir = root; ; dir = path.dirname(dir)) {
    const linked = path.join(dir, "node_modules", TRAILTIES);
    if (await getFs().exists(linked)) {
      return !(await getFs().realpath!(linked)).includes("/node_modules/");
    }
    if (path.dirname(dir) === dir) return true;
  }
}

/** @noRailsEquivalent PERMANENT */
export function trailsPlugin(options: TrailsPluginOptions = {}): Plugin<TrailsPluginApi> {
  const autoload = autoloadPlugin(applicationRoot);
  let handler: InstanceType<typeof Handler.Node> | undefined;
  let root = "";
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
      setLoadImporter((url) => runner.import(url));
      await runner.import(path);
      Trails.application!.config.beforeInitialize((app) => {
        app.config.enableReloading = false;
      });
    },
  };

  return {
    ...autoload,
    name: "trails",
    enforce: "post",
    api,

    async config(config, env) {
      const base = (autoload.config as (...args: unknown[]) => object)(config, env);
      if (!api.server) return base;
      root = await applicationRoot(config.root ?? ".");
      const pattern = root.replace(/[\\*?[\]{}()!+@|]/g, "\\$&");
      const unwatched = UNWATCHED.map((dir) => getPath().join(root, dir));
      return {
        ...base,
        environments: {
          ssr: {
            ...((await isWorkspaceLinked(root)) ? { resolve: { external: true } } : {}),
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

    resolveId(source, importer, resolveOptions) {
      if (source === FRAMEWORK) return `${root}${FRAMEWORK_FILE}`;
      return (autoload.resolveId as (...args: unknown[]) => string | null)(
        source,
        importer,
        resolveOptions,
      );
    },

    load(id) {
      if (id.endsWith(FRAMEWORK_FILE)) return `export { Trails } from "${TRAILTIES}/trails";\n`;
      return (autoload.load as (id: string) => string | null)(id);
    },

    async hotUpdate({ file, server }) {
      if (!api.server || this.environment.name !== "ssr") return;
      const { Trails } = await import("@blazetrails/trailties/trails");
      if (!restartNoticed && Trails.application != null) {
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
      return () => {
        server.middlewares.use((req, res, next) => {
          if (api.app === undefined) return next();
          handler ??= new node(api.app);
          handler.service(req, res).catch(next);
        });
      };
    },
  };
}
