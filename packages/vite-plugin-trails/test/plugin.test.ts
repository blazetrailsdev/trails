import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { describe, it, expect, vi } from "vitest";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseAst } from "vite";
import type { RackApp, RackMiddleware } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Handler } from "@blazetrails/rackup";
import { trailsPlugin } from "../lib/plugin.js";
import { requestToRackEnvWithBody } from "../lib/runtime.js";

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (e?: unknown) => void) => void;
type ServerHook = { configureServer(server: unknown): Promise<() => void> };

const okApp: RackApp = async () => [200, { "content-type": "text/plain" }, ["ok"]];

function createMockReq(options: {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[]>;
  body?: string;
}): IncomingMessage {
  const socket = new Socket();
  const req = new IncomingMessage(socket);
  req.method = options.method || "GET";
  req.url = options.url || "/";
  req.headers = {
    host: "localhost:3000",
    ...options.headers,
  };

  process.nextTick(() => {
    if (options.body) {
      req.push(Buffer.from(options.body));
    }
    req.push(null);
  });

  return req;
}

describe("trailsPlugin", () => {
  it("creates a plugin with name 'trails' and enforce 'post'", () => {
    const plugin = trailsPlugin({ app: okApp });
    expect(plugin.name).toBe("trails");
    expect(plugin.enforce).toBe("post");
  });

  it("raises on an unknown target, naming the known ones", () => {
    const known = "node, cloudflare-worker, serverless-lambda";
    expect(() => trailsPlugin({ target: "deno" as "node" })).toThrow(
      new ArgumentError(`Unknown trailsPlugin target "deno": expected one of ${known}`),
    );
  });

  it("rejects an import whose file or static dependency is not installed", async () => {
    const trailties = join(import.meta.dirname, "../../trailties");
    const plugin = trailsPlugin({ target: "cloudflare-worker" }) as unknown as {
      config(config: object, env: object): Promise<unknown>;
      transform(code: string, id: string): Promise<{ code: string }>;
    };
    await plugin.config(
      { root: join(trailties, "test/fixtures/boot-app") },
      { command: "build", mode: "production" },
    );
    const warn = vi.fn();
    const dir = await mkdtemp(join(tmpdir(), "trails-plugin-"));
    const service = join(dir, "s3-service.js");
    await writeFile(service, 'import "./present.js";\nimport "@aws-sdk/client-s3";\n');
    const context = {
      environment: { name: "ssr" },
      warn,
      parse: (code: string) => parseAst(code),
      resolve: async (source: string) => {
        if (/actiontext|aws-sdk/.test(source)) return { id: `__vite-optional-peer-dep:${source}` };
        return { id: source === "./s3-service.js" ? service : "/x" };
      },
    };
    const storage = "@blazetrails/activestorage/engine";
    const code = `const storage = ${JSON.stringify(storage)};
const text = "@blazetrails/actiontext/engine";
const load = [() => import(storage), () => import(text), () => import("./s3-service.js")];`;

    let result;
    try {
      result = await plugin.transform.call(context, code, join(trailties, "dist/all.js"));
    } finally {
      await rm(dir, { recursive: true });
    }

    expect(result.code).toContain(`() => import(${JSON.stringify(storage)})`);
    const table = new Function(`${result.code
      .split("\n")
      .at(-1)!
      .replace(/import\(.*?\)/, "0")}
return load;`) as () => (() => Promise<unknown>)[];
    for (const [i, missing] of [
      [1, "@blazetrails/actiontext/engine"],
      [2, "@aws-sdk/client-s3"],
    ] as const) {
      const message = `Cannot find package '${missing}' imported from @blazetrails/trailties`;
      await expect(table()[i]()).rejects.toMatchObject({ code: "ERR_MODULE_NOT_FOUND", message });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(message));
    }
  });

  it.each([
    ["export default 1;", true],
    ['export { default } from "./x.js";', true],
    ["const a = 1, b = 2;export { a, b as default };", true],
    ["const a = 1;export { a };", false],
  ])("re-exports the default of a top-level import's target from %s: %s", async (code, isThere) => {
    const dir = await mkdtemp(join(tmpdir(), "trails-facade-"));
    const file = join(dir, "target.js");
    await writeFile(file, code);
    const plugin = trailsPlugin({ target: "serverless-lambda" }) as unknown as {
      load(this: object, id: string): Promise<string>;
    };
    try {
      const facade = await plugin.load.call(
        { parse: (code: string) => parseAst(code) },
        `\0virtual:trails/facade:${file}`,
      );
      expect(facade).toContain(`export * from ${JSON.stringify(file)};`);
      expect(facade.includes("export { default }")).toBe(isThere);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("lets the dev server of a dummy application read the plugin around it", async () => {
    const plugin = trailsPlugin() as unknown as {
      config(config: object, env: object): Promise<{ server?: { fs: { allow: string[] } } }>;
    };
    const dir = await mkdtemp(join(tmpdir(), "trails-plugin-"));
    try {
      await writeFile(join(dir, "pnpm-workspace.yaml"), "packages: []\n");
      const root = join(dir, "test/dummy/app");
      await mkdir(root, { recursive: true });
      const serve = { command: "serve", mode: "development" };

      const { server } = await plugin.config({ root, viteRuby: {} }, serve);
      expect(server!.fs.allow).toEqual([dir]);
      expect((await plugin.config({ root }, serve)).server).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("warns when a client build does not know the engines", async () => {
    const plugin = trailsPlugin() as unknown as {
      config(config: object, env: object): Promise<unknown>;
    };
    const root = join(import.meta.dirname, "../../trailties/test/fixtures/boot-app");
    const build = { command: "build", mode: "production" };
    const warn = vi.fn();
    try {
      await plugin.config.call({ warn }, { root, viteRuby: {} }, build);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(/directory the application configures.*bin\/vite build/),
      );
      setEnv("TRAILS_ENGINE_ASSETS", JSON.stringify({ paths: [] }));
      await plugin.config.call({ warn }, { root, viteRuby: {} }, build);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      setEnv("TRAILS_ENGINE_ASSETS", null);
    }
  });

  it("leaves wasm-vips to the client build, and emits nothing into it", async () => {
    const plugin = trailsPlugin({ target: "serverless-lambda" }) as unknown as {
      config(config: object, env: object): Promise<unknown>;
      resolveId: { handler(source: string, importer: string, options: object): Promise<unknown> };
      generateBundle(): Promise<void>;
    };
    await plugin.config(
      { root: join(import.meta.dirname, "../../trailties/test/fixtures/boot-app") },
      { command: "build", mode: "production" },
    );
    const emitFile = vi.fn();
    const resolved = { id: "/x/node_modules/wasm-vips/lib/vips-node.mjs" };
    const context = (name: string) => ({
      environment: { name },
      emitFile,
      resolve: async () => resolved,
    });
    const resolve = (name: string) =>
      plugin.resolveId.handler.call(context(name), "wasm-vips", "/x/main.js", {});

    expect(await resolve("ssr")).toEqual({ id: "./vips-node.mjs", external: "absolute" });
    expect(await resolve("client")).not.toMatchObject({ id: "./vips-node.mjs" });
    await plugin.generateBundle.call(context("client"));
    expect(emitFile).not.toHaveBeenCalled();
  });

  it.each([
    ["cloudflare-worker", true],
    ["serverless-lambda", false],
  ] as const)("leaves wasm-vips out of %s: %s", async (target, isLeftOut) => {
    const packages = join(import.meta.dirname, "../..");
    const plugin = trailsPlugin({ target }) as unknown as {
      config(config: object, env: object): Promise<unknown>;
      transform(code: string, id: string): Promise<{ code: string } | null>;
    };
    await plugin.config(
      { root: join(packages, "trailties/test/fixtures/boot-app") },
      { command: "build", mode: "production" },
    );
    const context = {
      environment: { name: "ssr" },
      warn: vi.fn(),
      parse: (code: string) => parseAst(code),
      resolve: async (source: string) =>
        source === "wasm-vips"
          ? { id: join(packages, "image-processing/node_modules/wasm-vips/lib/vips-node.mjs") }
          : { id: "/x" },
    };

    const result = await plugin.transform.call(
      context,
      'export const load = () => import("wasm-vips");',
      join(packages, "image-processing/dist/vips.js"),
    );

    expect(result?.code.includes("ERR_MODULE_NOT_FOUND") ?? false).toBe(isLeftOut);
    expect(context.warn).toHaveBeenCalledTimes(isLeftOut ? 1 : 0);
  });

  it("hands an absent request body to Rack as bytes", async () => {
    const env = await requestToRackEnvWithBody(new Request("http://localhost/"));

    expect((env["rack.input"] as StringIO<Uint8Array>).read()).toEqual(new Uint8Array(0));
  });

  it("hands a binary request body to Rack as bytes", async () => {
    const body = new Uint8Array([0xff, 0xd8, 0, 0x80]);
    const request = new Request("http://example.com/", { method: "POST", body });
    const env = await requestToRackEnvWithBody(request);
    const input = env["rack.input"] as StringIO<Uint8Array>;
    expect([input.read(2), input.read()]).toEqual([body.slice(0, 2), body.slice(2)]);
  });

  it("registers middleware via configureServer", async () => {
    const plugin = trailsPlugin({ app: okApp });
    const middlewares: Middleware[] = [];
    const fakeServer = {
      config: { server: { port: 3000 } },
      httpServer: null,
      middlewares: { use: (fn: Middleware) => middlewares.push(fn) },
    };

    const registerFn = await (plugin as unknown as ServerHook).configureServer(fakeServer);
    expect(typeof registerFn).toBe("function");
    registerFn();
    expect(middlewares.length).toBe(1);
  });

  it("calls next(err) when app.call throws", async () => {
    const thrownError = new Error("boom");
    const explodingApp: RackApp = () => Promise.reject(thrownError);

    {
      const plugin = trailsPlugin({ app: explodingApp });
      const middlewares: Middleware[] = [];
      const fakeServer = {
        config: { server: { port: 3000 } },
        httpServer: { address: () => ({ port: 3000 }), on: () => {} },
        middlewares: { use: (fn: Middleware) => middlewares.push(fn) },
      };

      const registerFn = await (plugin as unknown as ServerHook).configureServer(fakeServer);
      registerFn();

      const req = createMockReq({ url: "/explode" });
      const socket = new Socket();
      const res = new ServerResponse(new IncomingMessage(socket));
      res.writeHead = vi.fn().mockReturnValue(res);
      res.end = vi.fn().mockReturnValue(res);
      const next = vi.fn();

      middlewares[0](req, res, next);

      await vi.waitFor(() => expect(next).toHaveBeenCalledWith(thrownError));
      expect(res.writeHead).not.toHaveBeenCalled();
    }
  });

  it("propagates body-too-large error via next()", async () => {
    {
      const plugin = trailsPlugin({ app: okApp });
      const middlewares: Middleware[] = [];
      const fakeServer = {
        config: { server: { port: 3000 } },
        httpServer: { address: () => ({ port: 3000 }), on: () => {} },
        middlewares: { use: (fn: Middleware) => middlewares.push(fn) },
      };

      const registerFn = await (plugin as unknown as ServerHook).configureServer(fakeServer);
      registerFn();

      const socket = new Socket();
      const req = new IncomingMessage(socket);
      req.method = "POST";
      req.url = "/upload";
      req.headers = { host: "localhost:3000" };

      const res = new ServerResponse(new IncomingMessage(new Socket()));
      res.writeHead = vi.fn().mockReturnValue(res);
      res.end = vi.fn().mockReturnValue(res);
      const next = vi.fn();

      const chunk = Buffer.alloc(1024 * 1024);
      process.nextTick(() => {
        for (let i = 0; i < 11; i++) {
          req.push(chunk);
        }
        req.push(null);
      });

      middlewares[0](req, res, next);

      await vi.waitFor(() => expect(next).toHaveBeenCalled());
      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain("too large");
    }
  });

  it("keeps one handler across a Vite restart", async () => {
    const service = vi.spyOn(Handler.Node.prototype, "service").mockResolvedValue(undefined);
    try {
      const plugin = trailsPlugin({ app: okApp });
      for (let i = 0; i < 2; i++) {
        const middlewares: Middleware[] = [];
        const fakeServer = {
          config: { server: { port: 3000 } },
          httpServer: null,
          middlewares: { use: (fn: Middleware) => middlewares.push(fn) },
        };
        const registerFn = await (plugin as unknown as ServerHook).configureServer(fakeServer);
        registerFn();
        const res = new ServerResponse(new IncomingMessage(new Socket()));
        middlewares[0](createMockReq({}), res, vi.fn());
      }
      const [first, second] = service.mock.contexts;
      expect(first).toBeInstanceOf(Handler.Node);
      expect(second).toBe(first);
    } finally {
      service.mockRestore();
    }
  });

  it("serves an app object that responds to call", async () => {
    const app: RackMiddleware = { call: okApp };
    const plugin = trailsPlugin({ app });
    const middlewares: Middleware[] = [];
    const fakeServer = {
      config: { server: { port: 3000 } },
      httpServer: { address: () => ({ port: 3000 }), on: () => {} },
      middlewares: { use: (fn: Middleware) => middlewares.push(fn) },
    };
    const registerFn = await (plugin as unknown as ServerHook).configureServer(fakeServer);
    registerFn();

    const res = new ServerResponse(createMockReq({}));
    res.writeHead = vi.fn().mockReturnValue(res);
    res.end = vi.fn().mockReturnValue(res);
    const next = vi.fn();

    middlewares[0](createMockReq({}), res, next);

    await vi.waitFor(() => expect(res.writeHead).toHaveBeenCalledWith(200, expect.anything()));
    expect(next).not.toHaveBeenCalled();
  });
});
