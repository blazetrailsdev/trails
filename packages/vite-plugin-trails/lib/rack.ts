import type { Connect, ViteDevServer } from "vite";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import { Handler } from "@blazetrails/rackup";
import type { HttpRequest, HttpSocket } from "@blazetrails/ruby-compat/http-adapter";

/** @noRailsEquivalent PERMANENT */
interface RackMount {
  server: boolean;
  app: RackApp | RackMiddleware | undefined;
}

/** @noRailsEquivalent PERMANENT */
export function rackMounter(mount: RackMount): (server: ViteDevServer) => Promise<() => void> {
  let handler: InstanceType<typeof Handler.Node> | undefined;
  return async (server) => {
    const node = (await Handler.get("node")) as typeof Handler.Node;
    const { hmr } = server.config.server;
    const httpServer = server.httpServer ?? (typeof hmr === "object" ? hmr.server : undefined);
    httpServer?.on("upgrade", (req, socket, head) => {
      const protocol = req.headers["sec-websocket-protocol"];
      if (protocol === "vite-hmr" || protocol === "vite-ping") return;
      if (mount.app === undefined) return;
      handler ??= new node(mount.app);
      handler
        .upgrade(req as unknown as HttpRequest, socket as unknown as HttpSocket, head as Uint8Array)
        .catch((error: unknown) => {
          server.config.logger.error(
            error instanceof Error ? (error.stack ?? error.message) : String(error),
          );
          socket.destroy();
        });
    });
    const service: Connect.NextHandleFunction = (req, res, next) => {
      if (mount.app === undefined) return next();
      handler ??= new node(mount.app);
      handler.service(req, res).catch(next);
    };
    const { base } = server.config;
    const isBaseSplit = mount.server && base !== "/";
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
  };
}
