import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFSpawn } from "@blazetrails/ruby-compat/kernel-fork";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Process } from "@blazetrails/ruby-compat/process";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { TCPSocket } from "@blazetrails/ruby-compat/socket";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const NODE = new URL("../../../rackup/dist/handler/node.js", import.meta.url).href;
const PLUGIN = new URL("../../dist/puma/plugin/inertia-ssr.js", import.meta.url).href;

describe("Puma Inertia SSR plugin", { timeout: 120_000 }, () => {
  const pumaPort = 9222;
  const ssrPort = 13_799;
  const ssrUrl = `http://127.0.0.1:${ssrPort}`;
  let pumaConfigDir: string;
  let pumaPid: number | null = null;

  beforeEach(() => {
    pumaConfigDir = Dir.mktmpdir("puma_plugin_test");
  });

  afterEach(async () => {
    await stopPuma();
    FileUtils.rmRf(pumaConfigDir);
  }, 30_000);

  function writePumaConfig(extra = "") {
    File.write(
      File.join(pumaConfigDir, "puma.mjs"),
      `import ${JSON.stringify(PLUGIN)};
export default function () {
  this.plugin("inertia_ssr");
  this.threads(1, 1);
  this.workers(0);
  ${extra}
}
`,
    );
    File.write(
      File.join(pumaConfigDir, "config.mjs"),
      `export const Config = async () => [200, { "content-type": "text/plain" }, ["ok"]];\n`,
    );
    File.write(
      File.join(pumaConfigDir, "server.mjs"),
      `import { Node } from ${JSON.stringify(NODE)};
const { Config } = await import("./config.mjs");
await Node.run(Config, {
  Host: "127.0.0.1",
  Port: ${pumaPort},
  config: import.meta.dirname + "/config.mjs",
  configFiles: import.meta.dirname + "/puma.mjs",
});
`,
    );
  }

  function writeSsrBundle({ port = ssrPort } = {}): string {
    const path = File.join(pumaConfigDir, "ssr.cjs");
    File.write(
      path,
      `const http = require('http');
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({status: 'OK', timestamp: Date.now(), execArgv: process.execArgv}));
  } else if (req.url === '/render') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({body: '<div>SSR</div>', head: ['<title>SSR</title>']}));
    });
  } else if (req.url === '/shutdown') {
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({status: 'shutting down'}));
    process.exit(0);
  } else {
    res.writeHead(404);
    res.end();
  }
});
server.listen(${port}, '127.0.0.1', () => {
  console.log('Test SSR server listening on port ${port}');
});
`,
    );
    return path;
  }

  async function startPuma({ env = {} }: { env?: Record<string, string> } = {}) {
    const log = File.join(pumaConfigDir, "puma.log");
    pumaPid = await rbFSpawn(
      env,
      getProcessAdapter().execPath!(),
      File.join(pumaConfigDir, "server.mjs"),
      { out: log, err: log },
    );
    await waitForPort(pumaPort, { timeout: 35 });
  }

  async function stopPuma() {
    if (pumaPid == null) return;

    try {
      Process.kill("INT", pumaPid);
      const pid = pumaPid;
      await Timeout.timeout(10, null, null, () => Process.wait(pid));
    } catch (e) {
      if (!(e instanceof Errno.ESRCH || e instanceof Errno.ECHILD)) throw e;
    } finally {
      pumaPid = null;
    }
  }

  function pumaLog(): string {
    const logPath = File.join(pumaConfigDir, "puma.log");
    return File.isExist(logPath) ? File.read(logPath) : "";
  }

  async function isPortOpen(port: number): Promise<boolean> {
    try {
      (await TCPSocket.open("127.0.0.1", port)).close();
      return true;
    } catch (e) {
      if (!(e instanceof Errno.ECONNREFUSED || e instanceof Errno.ECONNRESET)) throw e;
      return false;
    }
  }

  async function waitForPort(port: number, { timeout = 10 } = {}): Promise<void> {
    const deadline = Date.now() + timeout * 1000;
    while (!(await isPortOpen(port))) {
      if (Date.now() > deadline) {
        throw new Error(`Port ${port} not open after ${timeout}s\nPuma log:\n${pumaLog()}`);
      }
      await rbFSleep(0.2);
    }
  }

  async function waitForPortClosed(port: number, { timeout = 10 } = {}): Promise<void> {
    const deadline = Date.now() + timeout * 1000;
    while (await isPortOpen(port)) {
      if (Date.now() > deadline) throw new Error(`Port ${port} still open after ${timeout}s`);
      await rbFSleep(0.2);
    }
  }

  async function waitForPumaLog(text: string, { timeout = 10 } = {}): Promise<void> {
    const deadline = Date.now() + timeout * 1000;
    while (!pumaLog().includes(text)) {
      if (Date.now() > deadline) {
        throw new Error(`"${text}" not logged after ${timeout}s\nPuma log:\n${pumaLog()}`);
      }
      await rbFSleep(0.2);
    }
  }

  async function health(): Promise<{ code: string; body: Record<string, unknown> }> {
    const response = await HTTP.start("127.0.0.1", ssrPort, {}, (http) => http.get("/health"));
    const body = new TextDecoder().decode(response.body as Uint8Array);
    return { code: response.code, body: JSON.parse(body) as Record<string, unknown> };
  }

  const shutdown = () => HTTP.start("127.0.0.1", ssrPort, {}, (http) => http.post("/shutdown", ""));

  describe("when SSR is enabled with a valid bundle", () => {
    it("starts the SSR server alongside Puma and stops it on shutdown", async () => {
      const bundle = writeSsrBundle();
      writePumaConfig();

      await startPuma({
        env: {
          INERTIA_SSR_ENABLED: "true",
          INERTIA_SSR_URL: ssrUrl,
          INERTIA_SSR_BUNDLE: bundle,
        },
      });

      await waitForPort(ssrPort, { timeout: 35 });
      const response = await health();
      expect(response.code).toBe("200");
      expect(response.body.status).toBe("OK");

      await stopPuma();
      await waitForPortClosed(ssrPort);
    });
  });

  describe("when SSR is disabled globally", () => {
    it("starts the SSR server anyway", async () => {
      const bundle = writeSsrBundle();
      writePumaConfig();

      await startPuma({
        env: {
          INERTIA_SSR_ENABLED: "false",
          INERTIA_SSR_URL: ssrUrl,
          INERTIA_SSR_BUNDLE: bundle,
        },
      });

      await waitForPort(ssrPort, { timeout: 35 });
    });
  });

  describe("when SSR bundle does not exist", () => {
    it("does not start the SSR server", async () => {
      writePumaConfig();

      await startPuma({
        env: {
          INERTIA_SSR_ENABLED: "true",
          INERTIA_SSR_URL: ssrUrl,
          INERTIA_SSR_BUNDLE: "/nonexistent/ssr.js",
        },
      });

      await rbFSleep(2);
      expect(await isPortOpen(ssrPort)).toBe(false);
    });
  });

  describe("when the SSR process crashes", () => {
    it("restarts the SSR server automatically", async () => {
      const bundle = writeSsrBundle();
      writePumaConfig();

      await startPuma({
        env: {
          INERTIA_SSR_ENABLED: "true",
          INERTIA_SSR_URL: ssrUrl,
          INERTIA_SSR_BUNDLE: bundle,
        },
      });

      await waitForPort(ssrPort, { timeout: 35 });
      await waitForPumaLog("Inertia SSR: server ready");

      await shutdown();

      await waitForPortClosed(ssrPort);
      await waitForPort(ssrPort, { timeout: 15 });

      expect((await health()).code).toBe("200");
    });
  });

  describe("when Puma runs in cluster mode and reaps the SSR process", () => {
    it("restarts the SSR server after it exits", async () => {
      writePumaConfig("this.workers(2);");
      await startPuma({
        env: { INERTIA_SSR_URL: ssrUrl, INERTIA_SSR_BUNDLE: writeSsrBundle() },
      });
      await waitForPort(ssrPort, { timeout: 35 });
      await waitForPumaLog("Inertia SSR: server ready");

      await shutdown();

      await waitForPortClosed(ssrPort);
      await waitForPort(ssrPort, { timeout: 15 });
      expect(pumaLog()).not.toContain("ECHILD");
    });
  });

  describe("when the runtime setting has arguments", () => {
    it("passes the arguments to the runtime", async () => {
      writePumaConfig();
      await startPuma({
        env: {
          INERTIA_SSR_URL: ssrUrl,
          INERTIA_SSR_BUNDLE: writeSsrBundle(),
          INERTIA_SSR_RUNTIME: "node --max-old-space-size=128 --no-warnings",
        },
      });
      await waitForPort(ssrPort, { timeout: 35 });

      expect((await health()).body.execArgv).toEqual(["--max-old-space-size=128", "--no-warnings"]);
    });
  });
});
