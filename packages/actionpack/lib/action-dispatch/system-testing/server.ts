import type { createServer, InlineConfig, ViteDevServer } from "vite";
import { type RackMiddleware } from "@blazetrails/rack";
import { Handler } from "@blazetrails/rackup";
import type { HttpRequest, HttpSocket } from "@blazetrails/ruby-compat/http-adapter";
import { env } from "@blazetrails/ruby-compat/process-adapter";

/** @noRailsEquivalent PERMANENT */
export const vite: {
  app: RackMiddleware | undefined;
  appHost: string | undefined;
  config: InlineConfig & { server: NonNullable<InlineConfig["server"]> };
  server: ViteDevServer | undefined;
  createServer: typeof createServer | undefined;
  playwright: Record<string, unknown> | undefined;
  vitest: Pick<typeof import("vitest"), "afterAll" | "expect" | "inject"> | undefined;
  url: string | undefined;
  drivers: Record<string, (app: RackMiddleware | undefined) => Promise<unknown>>;
  currentDriver: string;
  pendingRequests: Set<{ url?: string }>;
} = {
  app: undefined,
  appHost: undefined,
  config: { server: { host: "127.0.0.1", port: 0 } },
  server: undefined,
  createServer: undefined,
  playwright: undefined,
  vitest: undefined,
  url: undefined,
  drivers: {},
  currentDriver: "rack_test",
  pendingRequests: new Set(),
};

export class Server {
  static silencePuma = false;

  /** @noRailsEquivalent PERMANENT */
  static async waitForPendingRequests(): Promise<void> {
    const expiresAt = performance.now() + 60_000;
    while (vite.pendingRequests.size > 0) {
      if (performance.now() > expiresAt) {
        const urls = [...vite.pendingRequests].map(({ url }) => url).join(", ");
        throw new Error(`Requests did not finish in 60 seconds: ${urls}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  async run(): Promise<void> {
    await this.setup();
  }

  /** @internal */
  private async setup(): Promise<void> {
    await this.setServer();
    this.setPort();
  }

  /** @internal */
  private async setServer(): Promise<void> {
    if (vite.server === undefined) {
      const node = (await Handler.get("node")) as typeof Handler.Node;
      const server = await vite.createServer!({
        configFile: false,
        appType: "custom",
        cacheDir: `node_modules/.vite/system-${env.VITEST_POOL_ID ?? "1"}`,
        optimizeDeps: {
          entries: ["app/javascript/*.{js,ts}", "app/javascript/entrypoints/**/*.{js,ts}"],
        },
        ...vite.config,
        logLevel: (this.constructor as typeof Server).silencePuma ? "silent" : "info",
        plugins: [
          ...(vite.config.plugins ?? []),
          {
            name: "trails-system-testing",
            configureServer(server: ViteDevServer) {
              server.httpServer?.on("upgrade", (req, socket, head) => {
                const protocol = req.headers["sec-websocket-protocol"];
                if (protocol === "vite-hmr" || protocol === "vite-ping") return;
                new node(vite.app!)
                  .upgrade(req as HttpRequest, socket as HttpSocket, head as Uint8Array)
                  .catch((error: unknown) => {
                    server.config.logger.error(
                      error instanceof Error ? (error.stack ?? error.message) : String(error),
                    );
                    socket.destroy();
                  });
              });
              return () => {
                server.middlewares.use((req, res, next) => {
                  vite.pendingRequests.add(req);
                  new node(vite.app!)
                    .service(req, res)
                    .finally(() => vite.pendingRequests.delete(req))
                    .catch(next);
                });
              };
            },
          },
        ],
      });
      vite.server = await server.listen();
    }
  }

  /** @internal */
  private setPort(): void {
    vite.url = vite.server!.resolvedUrls!.local[0].replace(/\/$/, "");
  }
}
