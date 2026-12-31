import { spawn, type ChildProcess } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "..");
const trailties = join(pkg, "../trailties");

const CONFIG = (options: string) => `import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
globalThis.__viteConfigs = (globalThis.__viteConfigs ?? 0) + 1;
export default {
  plugins: [trailsPlugin(${options})],
  test: { include: ["autoload.test.ts"], server: { deps: { external: [/\\/packages\\/[^/]+\\/(dist|node_modules)\\//] } } },
};
`;

let root = "";
let child: ChildProcess | undefined;

afterEach(async () => {
  if (child !== undefined && child.exitCode === null && child.signalCode === null) {
    const closed = new Promise((resolve) => child!.on("close", resolve));
    child.kill("SIGKILL");
    await closed;
  }
  child = undefined;
  await rm(root, { recursive: true, force: true });
});

async function app(options: string, files: Record<string, string> = {}): Promise<void> {
  root = join(trailties, "tmp", `server-mode-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  await cp(join(trailties, "test/fixtures/boot-app"), root, { recursive: true });
  await mkdir(join(root, "node_modules/@blazetrails"), { recursive: true });
  await symlink(pkg, join(root, "node_modules/@blazetrails/vite-plugin-trails"));
  for (const name of ["@blazetrails/vite-trails", "vite-plugin-ruby"])
    await symlink(join(pkg, "node_modules", name), join(root, "node_modules", name));
  for (const [rel, body] of Object.entries({
    "vite.config.ts": CONFIG(options),
    "config/database.ts": `const sqlite = (env) => ({ adapter: "sqlite3", database: \`storage/\${env}.sqlite3\` });
export default { development: sqlite("development"), test: sqlite("test"), production: sqlite("production") };
`,
    "config/environments/development.ts": `import { Trails } from "@blazetrails/trailties";
Trails.application.configure(function () { this.config.enableReloading = true; });
`,
    "config/master.key": "secret",
    ...files,
  })) {
    await mkdir(join(root, rel, ".."), { recursive: true });
    await writeFile(join(root, rel), body);
  }
  await mkdir(join(root, "storage"), { recursive: true });
}

function run(command: string[], env: Record<string, string> = {}) {
  const { TRAILS_ENV: _trails, RACK_ENV: _rack, NODE_ENV: _node, ...inherited } = process.env;
  for (const name of Object.keys(inherited)) if (/^VITEST/.test(name)) delete inherited[name];
  child = spawn(process.execPath, command, { cwd: root, env: { ...inherited, ...env } });
  const result = { output: "", code: new Promise<number | null>(() => {}) };
  const append = (chunk: unknown) => (result.output += String(chunk));
  child.stdout!.on("data", append);
  child.stderr!.on("data", append);
  result.code = new Promise((resolve) => child!.on("close", resolve));
  return result;
}

async function serve(...args: string[]) {
  const server = run(["bin/trails", "server", "-b", "127.0.0.1", "-p", "0", ...args], {
    SECRET_KEY_BASE: "secret",
  });
  let exited = false;
  await Promise.race([
    server.code.then(() => (exited = true)),
    until(() => /Listening on/.test(server.output) || exited, 60_000),
  ]);
  const port = /Listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(server.output)?.[1];
  expect(port, server.output).toBeDefined();
  return { server, port: Number(port), origin: `http://127.0.0.1:${port}` };
}

async function until(predicate: () => boolean, timeout = 10_000): Promise<void> {
  const deadline = Date.now() + timeout;
  while (!predicate() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
}

function upgrade(port: number, protocol?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.write(
        `GET ${protocol ? "/" : "/setting"} HTTP/1.1\r\n` +
          "Host: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n" +
          "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n" +
          (protocol ? `Sec-WebSocket-Protocol: ${protocol}\r\n` : "") +
          "\r\n",
      );
    });
    let received = "";
    socket.on("data", (chunk) => {
      received += chunk.toString();
      if (protocol && received.includes("\r\n\r\n")) socket.destroy();
    });
    socket.on("close", () => resolve(received));
    socket.on("error", reject);
  });
}

const graph = (ext: string) => ({
  "config/initializers/graph.ts": `import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Post } from "../../app/models/post.${ext}";
globalThis.__initializerPost = Post;
console.log("in vite", import.meta.env !== undefined);
Trails.application.config.afterInitialize(() => {
  console.log("seated", TopLevel.Post === Post, TopLevel.ActionMailbox.InboundEmail.name);
  console.log("reloading", Trails.application.config.isReloadingEnabled());
});
`,
});

const RECORD = (edits: number) => `import { Base } from "@blazetrails/activerecord";
export class ApplicationRecord extends Base {
  static edits = ${edits};
}
`;

const RELOADING: Record<string, string> = {
  "storage/plain.txt": "secret",
  "log/plain.txt": "secret",
  "config/plain.yml": "secret",
  "vite.config.ts": CONFIG("{ server: true }").replace(
    "plugins: [",
    `root: import.meta.dirname + "-linked", plugins: [{ name: "log", hotUpdate({ file }) {
      if (this.environment.name === "ssr") setTimeout(() => console.log("saw", file.slice(import.meta.dirname.length + 1)), 50);
    } }, `,
  ),
  "app/models/application-record.ts": RECORD(0),
  "app/models/post.ts": `import { ApplicationRecord } from "./application-record.ts";
export class Post extends ApplicationRecord {}
`,
  "config/initializers/graph.ts": `import { Trails } from "@blazetrails/trailties";
const { main } = Trails.autoloaders;
console.log("initialized");
globalThis.__generation = 1;
main.onUnload("ApplicationRecord", () => { globalThis.__generation += 1; });
for (const name of ["ApplicationRecord", "Post"]) {
  main.onLoad(name, (klass) => console.log("load", name, klass.edits));
  main.onUnload(name, (klass) => console.log("unload", name, klass.edits));
}
`,
  "config/routes.ts": `import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
Trails.application.routes().draw(function () {
  this.get("/state", { to: async () => {
    const { Post, ApplicationRecord, Tag } = TopLevel;
    return [200, {}, [JSON.stringify({
      generation: globalThis.__generation,
      edits: Post.edits,
      isCurrent: Object.getPrototypeOf(Post) === ApplicationRecord,
      tag: Tag !== undefined,
      stamped: globalThis.__resolved.some((url) => url.includes("zeitwerk=")),
    })]];
  } });
});
`,
  "config.ts": `import { registerHooks } from "node:module";
import { Trails } from "@blazetrails/trailties";
import "./config/environment.ts";
globalThis.__resolved = [];
registerHooks({ resolve(specifier, context, next) {
  const resolved = next(specifier, context);
  globalThis.__resolved.push(resolved.url);
  return resolved;
} });
export const Config = (env) => Trails.application.call(env);
`,
};

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const viteApp = (options: string) => ({
  "vite.config.ts": CONFIG(options)
    .replace("plugins: [", "plugins: [RubyPlugin(), ")
    .replace(/^/, 'import RubyPlugin from "vite-plugin-ruby";\n'),
  "config/vite.json": JSON.stringify({
    all: { sourceCodeDir: "app/javascript" },
    development: { autoBuild: true, skipProxy: true, publicOutputDir: "vite-dev", port: 3036 },
  }),
  "app/javascript/entrypoints/application.js": "console.log('entrypoint');\n",
  "app/javascript/entrypoints/application.css":
    "body { color: red; background: url('~/images/dot.svg'); }\n",
  "app/javascript/images/dot.svg": `<svg xmlns="http://www.w3.org/2000/svg">${"<g/>".repeat(2000)}</svg>`,
  "config/application.ts": `import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/all";
import "@blazetrails/vite-trails";
export class BootApp extends Application {
  static {
    Application.register(this, import.meta.dirname);
    this.config.x.boot.setting = "set at boot";
  }
}
`,
  "app/controllers/dashboard-controller.ts": `import { htmlSafe } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "./application-controller.ts";
export class DashboardController extends ApplicationController {
  async show() {
    const stack = [];
    Trails.configuration.middleware.each((middleware) => stack.push(middleware.inspect()));
    console.log("stack", stack.join(" "));
    const view = this.helpers();
    const tags = [
      await view.viteClientTag(),
      await view.viteJavascriptTag("application"),
      await view.viteStylesheetTag("application"),
    ];
    await this.render({ html: htmlSafe("<head>" + tags.join("") + "</head><body>dashboard</body>") });
  }
}
`,
});

describe("trailsPlugin under vitest", () => {
  it("boots, reloads and loads the application in Vite's graph", async () => {
    await app("", {
      ...graph("js"),
      "lib/counter.ts": "globalThis.__evaluations = (globalThis.__evaluations ?? 0) + 1;\n",
      "autoload.test.ts": await readFile(join(pkg, "test/fixtures/autoload.inner.ts"), "utf8"),
      "config/environments/test.ts": `import { Trails } from "@blazetrails/trailties";
Trails.application.configure(function () { this.config.enableReloading = true; });
`,
    });
    const vitest = run([join(pkg, "../../node_modules/vitest/vitest.mjs"), "run"], {
      TRAILS_ENV: "test",
    });
    expect(await vitest.code, vitest.output).toBe(0);
    expect(vitest.output).toContain("4 passed");
  }, 120_000);
});

function hmr(origin: string, token: string): Promise<{ messages: string[]; socket: WebSocket }> {
  const socket = new WebSocket(`${origin.replace("http", "ws")}/vite-dev/?token=${token}`, [
    "vite-hmr",
  ]);
  const messages: string[] = [];
  socket.addEventListener("message", ({ data }) => messages.push(String(data)));
  return new Promise((resolve, reject) => {
    socket.addEventListener("open", () => resolve({ messages, socket }));
    socket.addEventListener("error", () => reject(new Error("the HMR socket did not open")));
  });
}

describe("trails server with vite-plugin-ruby", () => {
  it("serves the application, its client assets and HMR from one origin", async () => {
    await app("{ server: true }", viteApp("{ server: true }"));
    const port = String(await freePort());
    const { server, origin } = await serve("-p", port);
    expect(origin).toBe(`http://127.0.0.1:${port}`);

    const page = await fetch(`${origin}/dashboard`, { headers: { accept: "text/html" } });
    const html = await page.text();
    expect(page.status, server.output).toBe(200);
    const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
    expect(urls).toEqual([
      "/vite-dev/@vite/client",
      "/vite-dev/entrypoints/application.js",
      "/vite-dev/entrypoints/application.css",
    ]);
    await until(() => /^stack .*\n/m.test(server.output));
    expect(server.output).toMatch(/^stack /m);
    expect(server.output).not.toContain("DevServerProxy");

    const [client, script, style] = await Promise.all(
      urls.map(async (url) => {
        const accept = url.endsWith(".css") ? "text/css" : "*/*";
        const response = await fetch(`${origin}${url}`, { headers: { accept } });
        expect(response.status, url).toBe(200);
        return response.text();
      }),
    );
    expect(script).toContain("entrypoint");
    expect(style).toContain("color: red");
    expect(style).toContain("url('/vite-dev/images/dot.svg')");
    expect((await fetch(`${origin}/vite-dev/images/dot.svg`)).status).toBe(200);
    expect(client).toContain("const hmrPort = null;");

    expect(await (await fetch(`${origin}/setting`)).text()).toBe("set at boot");
    expect((await fetch(`${origin}/vite-dev/setting`)).status).toBe(404);
    expect((await fetch(`${origin}/entrypoints/application.js`)).status).toBe(404);
    for (let i = 0; i < 6; i++) {
      const index = await fetch(`${origin}/vite-dev/index.html`);
      expect([index.status, await index.text()]).toEqual([404, expect.stringContaining("Vite")]);
    }
    const signal = AbortSignal.timeout(10_000);
    expect((await fetch(`${origin}/vite-dev/missing?a=1`, { signal })).status).toBe(404);
    await until(() => server.output.includes('"/vite-dev/missing?a=1"'));
    expect(server.output).toContain('"/vite-dev/missing?a=1"');

    const { messages, socket } = await hmr(origin, /const wsToken = "([^"]+)"/.exec(client)![1]);
    await writeFile(join(root, "app/javascript/entrypoints/application.css"), "body { top: 0 }\n");
    await until(() => messages.some((message) => message.includes("css-update")));
    socket.close();
    expect(messages.join("\n")).toContain('"path":"/entrypoints/application.css');

    child!.kill("SIGINT");
    expect(await server.code).toBe(0);
    expect(await readdir(join(root, "tmp"))).not.toContain("vite-ruby-development.json");
  }, 120_000);

  it.each([
    ["trails server", "{ server: true }"],
    ["bin/vite dev", ""],
  ])(
    "%s serves the assets of an engine linked from outside the workspace, and no other file of it",
    async (command, options) => {
      const vitePort = await freePort();
      const engine = await realpath(await mkdtemp(join(tmpdir(), "trails-engine-")));
      try {
        await mkdir(join(engine, "lib"));
        await mkdir(join(engine, "app/assets/stylesheets"), { recursive: true });
        await writeFile(join(engine, "lib/secret.css"), ".secret {}\n");
        await writeFile(join(engine, "app/assets/stylesheets/bukkits.css"), ".bukkits {}\n");
        const files = viteApp(options);
        await app(options, {
          ...files,
          "package.json": JSON.stringify({ dependencies: { "@blazetrails/vite-trails": "*" } }),
          "config/vite.json": files["config/vite.json"].replace("3036", String(vitePort)),
          "config/application.ts": files["config/application.ts"].replace(
            "export class",
            `import { Engine } from "@blazetrails/trailties/engine";
class Bukkits extends Engine {
  static {
    Engine.register(this, ${JSON.stringify(`file://${engine}/lib/engine.js`)});
  }
}
export class`,
          ),
        });
        let origin = `http://127.0.0.1:${vitePort}`;
        let output = () => "";
        if (command === "trails server") {
          const served = await serve();
          origin = served.origin;
          output = () => served.server.output;
        } else {
          const exe = join(pkg, "../vite-assets/dist/exe/vite.js");
          const vite = run([exe, "dev"], {
            VITE_RUBY_HOST: "127.0.0.1",
            VITE_RUBY_VITE_BIN_PATH: join(pkg, "node_modules/.bin/vite"),
            VITE_RUBY_SKIP_COMPATIBILITY_CHECK: "true",
          });
          output = () => vite.output;
          await until(() => /ready in/.test(vite.output), 60_000);
        }
        const status = async (file: string) =>
          (await fetch(`${origin}/vite-dev/@fs${engine}/${file}?direct`)).status;
        expect(await status("app/assets/stylesheets/bukkits.css"), output()).toBe(200);
        expect(await status("lib/secret.css")).toBe(403);
      } finally {
        await rm(engine, { recursive: true });
      }
    },
    120_000,
  );

  it("bin/vite dev --mode takes the config of that mode, not of TRAILS_ENV", async () => {
    const vitePort = await freePort();
    const files = viteApp("");
    const config = JSON.parse(files["config/vite.json"]) as Record<string, object>;
    await app("", {
      ...files,
      "package.json": JSON.stringify({ dependencies: { "@blazetrails/vite-trails": "*" } }),
      "config/vite.json": JSON.stringify({
        ...config,
        test: { publicOutputDir: "vite-test", port: vitePort },
      }),
    });
    const vite = run([join(pkg, "../vite-assets/dist/exe/vite.js"), "dev", "--mode", "test"], {
      TRAILS_ENV: "development",
      VITE_RUBY_HOST: "127.0.0.1",
      VITE_RUBY_VITE_BIN_PATH: join(pkg, "node_modules/.bin/vite"),
      VITE_RUBY_SKIP_COMPATIBILITY_CHECK: "true",
    });
    await until(() => /ready in/.test(vite.output), 60_000);
    const client = await fetch(`http://127.0.0.1:${vitePort}/vite-test/@vite/client`);
    expect(client.status, vite.output).toBe(200);
  }, 120_000);

  it("serves client assets on a port the system chose", async () => {
    await app("{ server: true }", viteApp("{ server: true }"));
    const { origin } = await serve();

    expect(await (await fetch(`${origin}/dashboard`)).text()).toContain(
      'src="/vite-dev/@vite/client"',
    );
  }, 120_000);

  it("keeps DevServerProxy first where server mode is off", async () => {
    await app("", viteApp(""));
    const { server, origin } = await serve();

    await fetch(`${origin}/dashboard`);
    await until(() => /^stack .*\n/m.test(server.output));
    expect(server.output).toMatch(/^stack \S*DevServerProxy/m);
  }, 120_000);
});

describe("assets:precompile with target: node", () => {
  it("builds the client assets and the application", async () => {
    await app('{ target: "node" }', viteApp('{ target: "node" }'));
    const precompile = run(["bin/trails", "assets:precompile"], {
      TRAILS_ENV: "production",
      SECRET_KEY_BASE_DUMMY: "1",
    });

    expect(await precompile.code, precompile.output).toBe(0);
    const manifest = await readFile(join(root, "public/vite/.vite/manifest.json"), "utf8");
    expect(Object.keys(JSON.parse(manifest))).toContain("entrypoints/application.js");
    expect(await readdir(join(root, "dist"))).toContain("server.js");
  }, 180_000);
});

describe("trails server in server mode", () => {
  it("loads the application through Vite's module runner", async () => {
    await app("{ server: true }", {
      ...graph("js"),
      "config.ts": `import { Trails } from "@blazetrails/trailties";
import "./config/environment.ts";
export const Config = (env) => {
  if (env.PATH_INFO === "/raise") throw new Error("raised in rack");
  if (env.PATH_INFO === "/query") return [200, {}, [env.QUERY_STRING]];
  return Trails.application.call(env);
};
`,
      "config/environment.ts": `import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { Trails } from "@blazetrails/trailties";
await import("./application.ts");
Trails.autoloaders.each((loader) => { loader.importer = (url) => import(url); });
setLoadImporter((url) => import(url));
await Trails.application.initializeBang();
`,
    });
    const { server, port, origin } = await serve("--pid", "tmp/pids/dev.pid");

    const response = await fetch(`${origin}/setting`);
    expect([response.status, await response.text()]).toEqual([200, "set at boot"]);
    expect(server.output).toContain("in vite true");
    expect(server.output).toContain("seated true InboundEmail");
    expect(server.output).toContain("reloading true");
    expect(await readdir(join(root, "tmp/pids"))).toEqual(["dev.pid"]);

    expect(await (await fetch(`${origin}/query?import&a=1`)).text()).toBe("import&a=1");
    expect((await fetch(`${origin}/raise`)).status).toBe(500);
    await until(() => server.output.includes("raised in rack"));
    expect(server.output).toContain("raised in rack");

    expect(await upgrade(port)).toContain("set at boot");
    expect(await upgrade(port, "vite-ping")).toContain("101 Switching Protocols");
    expect(await (await fetch(`${origin}/config/master.key`)).text()).not.toContain("secret");
    expect(await (await fetch(`${origin}/config/database.ts`)).text()).not.toContain("storage/");

    child!.kill("SIGINT");
    expect(await server.code).toBe(0);
    expect(await readdir(join(root, "tmp/pids"))).toEqual([]);
  }, 120_000);

  it("reloads the application on the request after a model changes", async () => {
    await app("{ server: true }", RELOADING);
    await symlink(root, `${root}-linked`);
    const { server, origin } = await serve();
    const state = async () => (await fetch(`${origin}/state`)).json();
    const edit = async (rel: string, body: string) => {
      await writeFile(join(root, rel), body);
      await utimes(join(root, rel), 1, 1);
      await until(() => server.output.includes(`saw ${rel}`));
    };

    const booted = { generation: 1, edits: 0, isCurrent: true, tag: false, stamped: false };
    expect([await state(), await state()]).toEqual([booted, booted]);
    for (const path of ["storage/plain.txt", "log/plain.txt", "config/plain.yml"])
      for (const url of [path, `@fs${root}/${path}`, `@fs${root}-linked/${path}`]) {
        const response = await fetch(`${origin}/${url}`);
        expect([url, response.status]).not.toEqual([url, 200]);
        expect(await response.text()).not.toContain("secret");
      }

    for (const rel of ["config/initializers/graph.ts", "config/application.ts"])
      await edit(rel, `${await readFile(join(root, rel), "utf8")}// edited\n`);
    expect(await state()).toEqual(booted);

    await edit("app/models/application-record.ts", RECORD(1));
    const log = server.output.length;
    const reloaded = { ...booted, generation: 2, edits: 1 };
    expect([await state(), await state()], server.output).toEqual([reloaded, reloaded]);

    await until(() => /^load Post 1\n/m.test(server.output.slice(log)));
    const callbacks = server.output.slice(log).match(/^(?:unload|load) .*$/gm);
    const unloads = ["unload ApplicationRecord 0", "unload Post 0"];
    expect(callbacks).toEqual([...unloads, "load ApplicationRecord 1", "load Post 1"]);

    await edit("app/models/tag.ts", "export class Tag {}\n");
    expect(await state()).toEqual({ ...reloaded, generation: 3, tag: true });
    expect(server.output.match(/^initialized$/gm)).toHaveLength(1);
    await rm(`${root}-linked`);
  }, 120_000);

  it("reloads on every request where reloadClassesOnlyOnChange is false", async () => {
    await app("{ server: true }", {
      ...RELOADING,
      "vite.config.ts": CONFIG("{ server: true }"),
      "config/environments/development.ts": `import { Trails } from "@blazetrails/trailties";
Trails.application.configure(function () {
  this.config.enableReloading = true;
  this.config.reloadClassesOnlyOnChange = false;
});
`,
    });
    const { server, origin } = await serve();
    const generation = async () => (await (await fetch(`${origin}/state`)).json()).generation;

    const first = await generation();
    expect([await generation(), await generation()], server.output).toEqual([first + 1, first + 2]);
  }, 120_000);

  it("raises when the runner evaluates a second copy of the framework", async () => {
    await app("{ server: true }", {
      "vite.config.ts": CONFIG("{ server: true }").replace(
        "export default {",
        "export default {\n  environments: { ssr: { resolve: { noExternal: [/@blazetrails/] } } },",
      ),
    });
    const server = run(["bin/trails", "server", "-p", "0"]);

    expect(await server.code).toBe(1);
    expect(server.output).toContain("RuntimeError: @blazetrails/trailties was loaded twice");
  }, 120_000);

  it("reports an error the application raises once, at the file's own line", async () => {
    await app("{ server: true }", {
      "config/initializers/broken.ts": 'export const a = 1;\n\nthrow new Error("broken boot");\n',
    });
    const server = run(["bin/trails", "server", "-p", "0"]);

    expect(await server.code).toBe(1);
    expect(server.output.match(/^.*Error: broken boot/gm)).toHaveLength(1);
    expect(server.output).toContain(`${root}/config/initializers/broken.ts:3:`);
  }, 120_000);

  it("serves through Node where the Vite config leaves server mode off", async () => {
    await app("", graph("ts"));
    const { server, origin } = await serve();

    expect(await (await fetch(`${origin}/setting`)).text()).toBe("set at boot");
    expect(server.output).toContain("Booting Node");
    expect(server.output).toContain("in vite false");
    expect(server.output).toContain("reloading true");
  }, 120_000);

  it.each([
    ["-u", "node"],
    ["-e", "production"],
  ])(
    "serves through Node with %s %s, without reading the Vite config",
    async (...args) => {
      await app("{ server: true }", {
        ...graph("ts"),
        "vite.config.ts": `${CONFIG("{ server: true }")}throw new Error("vite config evaluated");\n`,
      });
      const { server } = await serve(...args);

      expect(server.output).toContain("in vite false");
      expect(server.output).not.toContain("vite config evaluated");
    },
    120_000,
  );
});

describe("views in server mode", () => {
  it("precompiles the views in process and serves a changed one", async () => {
    await app("{ server: true }", {
      "app/models/post.ts": `import { Base } from "@blazetrails/activerecord";
export class Post extends Base {}
`,
      "app/helpers/pages-helper.ts": `export const PagesHelper = { shout(text: string) { return text.toUpperCase(); } };
`,
      "app/controllers/pages-controller.ts": `import { Post } from "../models/post.ts";
import { ApplicationController } from "./application-controller.ts";
export class PagesController extends ApplicationController {
  post = null as Post | null;
  home() { this.post = null; }
}
`,
      "app/views/pages/home.html.tse": `first <%= shout("edition") %> <%= this.post?.id %> <%= await render("note") %>`,
      "app/views/pages/_note.html.tse": "a note",
      "config/routes.ts": `import { Trails } from "@blazetrails/trailties";
Trails.application.routes().draw(function () { this.get("/pages/home", { to: "pages#home" }); });
`,
    });
    const { server, origin } = await serve();
    const home = async () => {
      const response = await fetch(`${origin}/pages/home`);
      const body = await response.text();
      expect(response.status, body + server.output).toBe(200);
      return body;
    };

    expect(await home(), server.output).toMatch(/first EDITION +a note/);

    const compiled = join(root, ".trails/views");
    const modules = (await readdir(compiled, { recursive: true })).filter((f) => f.endsWith(".js"));
    expect(modules.sort()).toEqual(
      expect.arrayContaining(["pages/_note.html.tse.js", "pages/home.html.tse.js"]),
    );
    for (const module of modules) {
      const code = await readFile(join(compiled, module), "utf8");
      const imports = [...code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)];
      expect(
        imports.map(([, specifier]) => specifier).filter((s) => !/^@blazetrails\//.test(s)),
      ).toEqual([]);
    }

    await writeFile(join(root, "app/views/pages/_note.html.tse"), "a second note");
    let html = "";
    for (const deadline = Date.now() + 30_000; Date.now() < deadline;) {
      html = await home();
      if (html.includes("second note")) break;
    }
    expect(html, server.output).toMatch(/first EDITION +a second note/);

    child!.kill("SIGINT");
    expect(await server.code).toBe(0);
    expect(server.output).not.toMatch(/LoadError|were not rebuilt/);
  }, 120_000);
});
