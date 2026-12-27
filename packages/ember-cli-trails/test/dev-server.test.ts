import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildError } from "@blazetrails/ember-cli-trails/errors";
import { DevServer, type DevServerOptions } from "@blazetrails/ember-cli-trails/dev-server";
import type { PathSet } from "@blazetrails/ember-cli-trails/path-set";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { TCPServer } from "@blazetrails/ruby-compat/socket";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

describe("EmberCli::DevServer", () => {
  describe("#origin", () => {
    it("defaults to the loopback interface", async () => {
      const devServer = buildDevServer({ options: { port: 4200 } });

      const origin = await devServer.origin();

      expect(origin).toBe("http://127.0.0.1:4200");
    });

    it("honors a configured host and port", async () => {
      const devServer = buildDevServer({ options: { host: "0.0.0.0", port: 1234 } });

      const origin = await devServer.origin();

      expect(origin).toBe("http://0.0.0.0:1234");
    });

    it("accepts string keys", async () => {
      const devServer = buildDevServer({ options: { ["host"]: "0.0.0.0", ["port"]: 1234 } });

      const origin = await devServer.origin();

      expect(origin).toBe("http://0.0.0.0:1234");
    });

    it("honors a configured origin", async () => {
      const devServer = buildDevServer({
        options: { host: "0.0.0.0", port: 4200, origin: "http://localhost:4200" },
      });

      const origin = await devServer.origin();

      expect(origin).toBe("http://localhost:4200");
    });

    it("strips a trailing slash from a configured origin", async () => {
      const devServer = buildDevServer({ options: { origin: "http://localhost:4200/" } });

      const origin = await devServer.origin();

      expect(origin).toBe("http://localhost:4200");
    });
  });

  describe("#port", () => {
    it("allocates an available port when none is configured", async () => {
      const devServer = buildDevServer();

      const port = await devServer.port();

      expect(port).toBeGreaterThan(0);
      expect(await devServer.port()).toBe(port);
    });
  });

  describe("#start", () => {
    it("boots the development server and waits for it to listen", async () => {
      const server = nullServer();
      const shell = new FakeShell({ onStart: (host, port) => server.listen(host, port) });
      const devServer = buildDevServer({ shell });

      const started = await devServer.start();

      expect(started).toBe(true);
      expect(shell.startedWith).toEqual({ host: "127.0.0.1", port: await devServer.port() });
    });

    it("reuses a development server that is already listening", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0);
      const shell = new FakeShell();
      const devServer = buildDevServer({ shell, options: { port: server.port } });

      const started = await devServer.start();

      expect(started).toBe(true);
      expect(shell.startedWith).toBeNull();
    });

    it("connects through the loopback interface when bound to every interface", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0);
      const shell = new FakeShell();
      const devServer = buildDevServer({
        shell,
        options: { host: "0.0.0.0", port: server.port },
      });

      const started = await devServer.start();

      expect(started).toBe(true);
      expect(shell.startedWith).toBeNull();
    });

    it("raises when the development server exits before it listens", async () => {
      const shell = new FakeShell({ running: false });
      const devServer = buildDevServer({ shell });

      await expectBuildError(devServer.start(), /failed to start its development server/);
    });

    it("raises when the development server does not listen in time", async () => {
      const devServer = buildDevServer({ options: { timeout: 0 } });

      await expectBuildError(devServer.start(), /timed out after 0 seconds/);
    });
  });

  describe("#index_html", () => {
    it("returns the document served by the development server", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0, { body: "<html></html>" });
      const devServer = buildDevServer({ options: { port: server.port } });

      const indexHtml = await devServer.indexHtml();

      expect(indexHtml).toBe("<html></html>");
      expect(server.requestedPaths).toEqual(["/"]);
    });

    it("raises when the development server fails to render the document", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0, { status: 500, body: "Internal Server Error" });
      const devServer = buildDevServer({ options: { port: server.port } });

      await expectBuildError(devServer.indexHtml(), /responded with 500/);
    });
  });

  describe("#get", () => {
    it("requests a path from the development server", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0, { body: "png-bytes" });
      const devServer = buildDevServer({ options: { port: server.port } });

      const response = await devServer.get("/assets/logo.png?v=1");

      expect(stringValue(response.body)).toBe("png-bytes");
      expect(server.requestedPaths).toEqual(["/assets/logo.png?v=1"]);
    });

    it("requests the development server itself, not the configured origin", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0, { body: "ok" });
      const devServer = buildDevServer({
        options: {
          host: "0.0.0.0",
          port: server.port,
          origin: "http://origin.invalid:9999",
        },
      });

      const response = await devServer.get("/");

      expect(stringValue(response.body)).toBe("ok");
    });

    it("ignores a configured HTTP proxy", async () => {
      const server = nullServer();
      await server.listen("127.0.0.1", 0, { body: "ok" });
      const devServer = buildDevServer({ options: { port: server.port } });

      const response = await withEnv({ http_proxy: "http://proxy.invalid:3128" }, () =>
        devServer.get("/"),
      );

      expect(stringValue(response.body)).toBe("ok");
    });

    it("raises when the development server is unreachable", async () => {
      const devServer = buildDevServer({ options: { port: await unusedPort() } });
      vi.spyOn(devServer, "start").mockResolvedValue(true);

      await expectBuildError(devServer.get("/"), /could not reach its development server/);
    });
  });

  class FakeShell {
    startedWith: { host: string; port: number } | null = null;
    private readonly running: boolean;
    private readonly onStart?: (host: string, port: number) => Promise<unknown>;

    constructor({
      running = true,
      onStart,
    }: {
      running?: boolean;
      onStart?: (host: string, port: number) => Promise<unknown>;
    } = {}) {
      this.running = running;
      this.onStart = onStart;
    }

    async startDevServer({ host, port }: { host: string; port: number }): Promise<number> {
      this.startedWith = { host, port };
      await this.onStart?.(host, port);
      return 0;
    }

    isDevServerRunning(): boolean {
      return this.running;
    }
  }

  class NullServer {
    port = 0;
    readonly requestedPaths: string[] = [];
    private server: Server | null = null;

    async listen(
      host: string,
      port: number,
      { status = 200, body = "" }: { status?: number; body?: string } = {},
    ): Promise<number> {
      const server = createServer((request, response) => {
        this.requestedPaths.push(request.url!);
        response.statusCode = status;
        response.end(body);
      });
      this.server = server;
      await new Promise<void>((resolve) => server.listen(port, host, resolve));
      this.port = (server.address() as AddressInfo).port;

      return this.port;
    }

    async shutdown(): Promise<void> {
      const server = this.server;
      if (server == null) return;
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  const servers: NullServer[] = [];

  function nullServer(): NullServer {
    const server = new NullServer();
    servers.push(server);
    return server;
  }

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const server of servers.splice(0)) await server.shutdown();
  });

  async function unusedPort(): Promise<number> {
    const server = await TCPServer.new("127.0.0.1", 0);

    try {
      return server.addr()[1];
    } finally {
      server.close();
    }
  }

  async function withEnv<T>(
    variables: Record<string, string>,
    block: () => Promise<T>,
  ): Promise<T> {
    const original = Object.fromEntries(Object.keys(variables).map((key) => [key, ENV[key]]));
    for (const [key, value] of Object.entries(variables)) setEnv(key, value);

    try {
      return await block();
    } finally {
      for (const [key, value] of Object.entries(original)) setEnv(key, value);
    }
  }

  async function expectBuildError(promise: Promise<unknown>, message: RegExp): Promise<void> {
    const error = await promise.catch((error: unknown) => error);
    expect(error).toBeInstanceOf(BuildError);
    expect((error as Error).message).toMatch(message);
  }

  function buildDevServer({
    shell = new FakeShell(),
    options = {},
  }: { shell?: FakeShell; options?: DevServerOptions } = {}): DevServer {
    return new DevServer({
      name: "my-app",
      paths: { log: () => "log/ember-my-app.development.log" } as unknown as PathSet,
      shell,
      options,
    });
  }
});
