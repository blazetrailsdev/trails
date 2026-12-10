import type { Plugin, ViteDevServer } from "vite";
import { Handler } from "@blazetrails/rackup";
import type { HttpRequest, HttpSocket } from "@blazetrails/ruby-compat/http-adapter";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";

export interface TrailsPluginOptions {
  app?: RackApp | RackMiddleware;
}

const AUTOLOAD = "virtual:trails/autoload";
const AUTOLOAD_FILE = "/.trails/autoload.virtual.js";
const ENVIRONMENT = /\/config\/environment\.[jt]s$/;
const SKIPPED = [
  "node_modules",
  "dist",
  ".trails",
  "tmp",
  "log",
  "storage",
  "public",
  "config/environment.*",
];

/** @noRailsEquivalent PERMANENT */
export function trailsPlugin(options: TrailsPluginOptions = {}): Plugin {
  let handler!: InstanceType<typeof Handler.Node>;

  return {
    name: "trails",
    enforce: "post",

    resolveId(source, importer) {
      if (source !== AUTOLOAD || importer === undefined) return null;
      const environment = importer.replace(/\?.*$/, "");
      return `${environment.slice(0, environment.lastIndexOf("/config/"))}${AUTOLOAD_FILE}`;
    },

    load(id) {
      if (!id.endsWith(AUTOLOAD_FILE)) return null;
      const patterns = [
        "../**/*.{ts,js}",
        "!../**/*.d.ts",
        "!../**/*.test.{ts,js}",
        "!../**/node_modules/**",
        "!../*.config.{ts,js}",
        ...SKIPPED.map((dir) => `!../${dir.includes("*") ? dir : `${dir}/**`}`),
      ];
      return [
        'import { registerCompiledFiles, setLoadImporter } from "@blazetrails/ruby-compat/load";',
        "setLoadImporter((url) => import(/* @vite-ignore */ url));",
        `registerCompiledFiles(${JSON.stringify(id.slice(0, id.lastIndexOf("/")))}, import.meta.glob(${JSON.stringify(patterns)}));`,
        "",
      ].join("\n");
    },

    transform(code, id) {
      const file = id.replace(/\?.*$/, "");
      if (!ENVIRONMENT.test(file) || file.includes("/node_modules/")) return null;
      return { code: `import ${JSON.stringify(AUTOLOAD)};${code}`, map: null };
    },

    async configureServer(server: ViteDevServer) {
      if (options.app === undefined) return;
      const app = options.app;
      const node = (await Handler.get("node")) as typeof Handler.Node;
      handler = new node(app);
      server.httpServer?.on("upgrade", (req, socket, head) => {
        const protocol = req.headers["sec-websocket-protocol"];
        if (protocol === "vite-hmr" || protocol === "vite-ping") return;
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
          handler.service(req, res).catch(next);
        });
      };
    },
  };
}
