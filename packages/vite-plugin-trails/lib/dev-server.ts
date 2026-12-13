import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { getHttpAsync, type HttpServer } from "@blazetrails/ruby-compat/http-adapter";
import { Process } from "@blazetrails/ruby-compat/process";
import { atExit, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Handler } from "@blazetrails/rackup";
import {
  createServer,
  loadConfigFromFile,
  type Plugin,
  type PluginOption,
  type ServerOptions,
  type UserConfig,
  type ViteDevServer,
} from "vite";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import { trailsPlugin, type TrailsPluginApi } from "./plugin.js";

export interface DevServerOptions {
  port: number;
  host: string;
  cwd: string;
  app?: RackApp | RackMiddleware;
}

type HmrServer = NonNullable<Exclude<ServerOptions["hmr"], boolean>>["server"];
type ConnectRequest = Parameters<ViteDevServer["middlewares"]["handle"]>;

const WILDCARD_HOSTS = ["", "0.0.0.0", "::", "::1"];

/** @noRailsEquivalent PERMANENT */
async function viteConfigFile(cwd: string): Promise<string | false> {
  for (const name of ["vite.config.ts", "vite.config.js"]) {
    const file = getPath().join(cwd, name);
    if (await getFs().exists(file)) return file;
  }
  return false;
}

/** @noRailsEquivalent PERMANENT */
async function flattenPlugins(option: PluginOption): Promise<Plugin[]> {
  const plugin = await option;
  if (Array.isArray(plugin)) return (await Promise.all(plugin.map(flattenPlugins))).flat();
  return plugin ? [plugin] : [];
}

/** @noRailsEquivalent PERMANENT */
function serverModeApi(plugins: readonly Plugin[]): TrailsPluginApi | undefined {
  return plugins
    .filter((plugin) => plugin.name === "trails")
    .map((plugin) => plugin.api as TrailsPluginApi)
    .find((api) => api.server);
}

/** @noRailsEquivalent PERMANENT */
export class DevServer {
  /** @noRailsEquivalent PERMANENT */
  private static loaded: DevServer | null = null;

  private port: number;
  private host: string;
  private cwd: string;
  private app: RackApp | RackMiddleware | undefined;
  private server: ViteDevServer | null = null;
  private httpServer: HttpServer | null = null;
  private api: TrailsPluginApi | undefined;

  constructor(options: DevServerOptions) {
    this.port = options.port;
    this.host = options.host;
    this.cwd = options.cwd;
    this.app = options.app;
  }

  /** @noRailsEquivalent PERMANENT */
  static async isServerMode(cwd: string): Promise<boolean> {
    const configFile = await viteConfigFile(cwd);
    if (configFile === false) return false;
    const loaded = await loadConfigFromFile(
      { command: "serve", mode: "development" },
      configFile,
      cwd,
      "warn",
    );
    return serverModeApi(await flattenPlugins(loaded?.config.plugins)) !== undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  static async load(path: string, options: { Port?: number; Host?: string } = {}): Promise<void> {
    const server = new DevServer({
      port: options.Port ?? 3000,
      host: options.Host ?? "localhost",
      cwd: Dir.pwd(),
    });
    await server.createServerMode();
    await server.api!.load(server.server!, path);
    DevServer.loaded = server;
  }

  /** @noRailsEquivalent PERMANENT */
  static async run(
    app: RackApp | RackMiddleware,
    options: { Port?: number; Host?: string } = {},
  ): Promise<void> {
    const loaded = DevServer.loaded;
    if (loaded !== null) {
      loaded.api!.app = app;
      loaded.port = options.Port ?? loaded.port;
      loaded.host = options.Host ?? loaded.host;
      const views = await loaded.api!.watchViews(loaded.server!);
      const httpServer = await loaded.listen();
      httpServer.on("close", () => views.close());
      return new Promise((resolve) => httpServer.on("close", resolve));
    }
    const server = new DevServer({
      port: options.Port ?? 3000,
      host: options.Host ?? "localhost",
      cwd: Dir.pwd(),
      app,
    });
    await server.start();
    return new Promise((resolve) => server.server!.httpServer!.on("close", resolve));
  }

  private viteRubyHost(): string {
    return WILDCARD_HOSTS.includes(this.host) ? "localhost" : this.host;
  }

  private async createServerMode(): Promise<void> {
    setEnv("VITE_RUBY_HOST", this.viteRubyHost());
    setEnv("VITE_RUBY_PORT", String(this.port));
    setEnv("VITE_RUBY_HTTPS", "false");
    setEnv("VITE_RUBY_SKIP_PROXY", "false");
    const http = await getHttpAsync();
    const httpServer = http.createServer((req, res) => {
      const [connectReq, connectRes] = [req, res] as unknown as ConnectRequest;
      this.server!.middlewares(connectReq, connectRes, () => {
        if (res.headersSent) {
          res.socket?.destroy();
          return;
        }
        res.writeHead(500, { "content-length": "0" });
        res.end();
      });
    });
    this.httpServer = httpServer;
    this.server = await createServer({
      configFile: await viteConfigFile(this.cwd),
      plugins: [
        {
          name: "trails:hmr-server",
          enforce: "post",
          config: ({ server, viteRuby }: UserConfig & { viteRuby?: { port: number } }) => {
            const hmr = server?.hmr;
            if (typeof hmr === "object" && hmr.clientPort === viteRuby?.port) delete hmr.clientPort;
            return { server: { hmr: { server: httpServer as unknown as HmrServer } } };
          },
        },
      ],
      server: { middlewareMode: true, cors: false },
      logLevel: "warn",
      appType: "custom",
    });
    this.api = serverModeApi(this.server.config.plugins);
  }

  private async listen(): Promise<HttpServer> {
    const httpServer = this.httpServer!;
    await new Promise<void>((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(this.port, this.host, () => {
        httpServer.off("error", reject);
        resolve();
      });
    });
    const address = httpServer.address();
    const port = typeof address === "object" && address !== null ? address.port : this.port;
    await this.writeDevServerMeta(port);
    console.log(`* Listening on http://${this.host}:${port}`);
    return httpServer;
  }

  private async writeDevServerMeta(port: number): Promise<void> {
    const { viteRuby } = this.server!.config as { viteRuby?: { mode: string; port: number } };
    if (viteRuby === undefined) return;
    const path = File.join(this.cwd, "tmp", `vite-ruby-${viteRuby.mode}.json`);
    const host = this.viteRubyHost();
    await FileUtils.mkdirPAsync(File.dirname(path));
    await File.writeAsync(
      path,
      JSON.stringify({
        url: `http://${host}:${port}`,
        host,
        port: viteRuby.port,
        https: false,
        pid: Process.pid,
      }),
    );
    atExit(() => FileUtils.rmF(path));
  }

  async start(): Promise<void> {
    const configFile = await viteConfigFile(this.cwd);

    this.server = await createServer({
      ...(configFile === false ? { root: this.cwd } : {}),
      configFile,
      plugins: this.app ? [trailsPlugin({ app: this.app })] : [],
      server: {
        port: this.port,
        host: this.host,
        strictPort: false,
      },
      logLevel: "warn",
      appType: "custom",
    });

    await this.server.listen();

    const address = this.server.httpServer?.address();
    const actualPort = address && typeof address === "object" ? address.port : this.port;

    console.log(
      `=> Trails application starting in development on http://${this.host}:${actualPort}`,
    );
    console.log(`=> Vite dev server with HMR enabled`);
    console.log(`=> Ctrl+C to stop`);
    console.log("");
  }

  async stop(): Promise<void> {
    if (this.server) {
      await this.server.close();
      this.server = null;
    }
  }
}

Handler.register("vite", DevServer);
