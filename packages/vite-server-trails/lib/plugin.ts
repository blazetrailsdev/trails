import type { Plugin, ViteDevServer } from "vite";
import { Handler } from "@blazetrails/rackup";
import type { HttpRequest, HttpSocket } from "@blazetrails/ruby-compat/http-adapter";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import { autoloadPlugin } from "./autoload.js";

export interface TrailsPluginOptions {
  app?: RackApp | RackMiddleware;
}

/** @noRailsEquivalent PERMANENT */
export function trailsPlugin(options: TrailsPluginOptions = {}): Plugin {
  let handler!: InstanceType<typeof Handler.Node>;

  return {
    ...autoloadPlugin(),
    name: "trails",
    enforce: "post",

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
