import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { Socket } from "node:net";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "../../../lib/adapters/http/client.js";
import { Submitter } from "../../../lib/cloud/telemetry/submitter.js";
import { type CloudConfiguration, Telemetry } from "../../../lib/cloud/telemetry.js";
import { Feature } from "../../../lib/feature.js";
import { Typecast } from "../../../lib/typecast.js";
import { FakeBackoffPolicy } from "../../support/fake-backoff-policy.js";

const lib = (file: string) =>
  JSON.stringify(new URL(`../../../lib/${file}`, import.meta.url).pathname);
const PAYLOAD = { operation: "enabled?", feature_name: "foo", result: true };

let server: Server;
let url: string;
let posts: { headers: IncomingHttpHeaders; metrics: Record<string, unknown>[] }[];
let status: number;
let headers: Record<string, string>;
let hang: boolean;

beforeEach(async () => {
  posts = [];
  status = 200;
  headers = {};
  hang = false;
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Typecast.fromJson(Typecast.fromGzip(Buffer.concat(chunks))) as {
        enabled_metrics: Record<string, unknown>[];
      };
      posts.push({ headers: req.headers, metrics: body.enabled_metrics });
      if (!hang) res.writeHead(status, headers).end("{}");
    });
  });
  server.on("connect", (_req, socket: Socket) => {
    socket.write("HTTP/1.1 200 OK\r\n\r\n");
    server.emit("connection", socket);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/adapter`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function cloudConfiguration(logs: string[] = []): CloudConfiguration {
  return {
    telemetry: null as never,
    endpointKey: () => [url, "asdf"],
    httpClient: () => new Client({ url, headers: { "flipper-cloud-token": "asdf" } }),
    log: (message) => void logs.push(message),
    instrument: () => null,
  };
}

async function run(
  body: string,
  signal?: NodeJS.Signals,
  env: Record<string, string> = {},
  to = url,
): Promise<[string, unknown, number]> {
  const script = `
    import ${lib("flipper.ts")};
    import { exit } from "@blazetrails/ruby-compat/process-adapter";
    import { Client } from ${lib("adapters/http/client.ts")};
    import { Telemetry } from ${lib("cloud/telemetry.ts")};
    const telemetry = new Telemetry({
      endpointKey: () => ["url", "asdf"],
      httpClient: () => new Client({ url: ${JSON.stringify(to)}, headers: { "flipper-cloud-token": "asdf" } }),
      log: (message, { level } = {}) => level === "error" && console.log(message),
      instrument: (name, { exception }) => console.log(name, exception.constructor.name),
    });
    const record = () => telemetry.record("feature_operation.flipper", ${JSON.stringify(PAYLOAD)});
    await record();
    await record();
    ${body}
    console.log("up");
  `;
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "--no-warnings", "--input-type=module", "-e", script],
    { env: { ...process.env, ...env } },
  );
  let out = "";
  let up = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    out += chunk.toString();
    if (out.includes("up\n") && up === 0) {
      up = performance.now();
      if (signal) child.kill(signal);
    }
  });
  child.stderr.on("data", (chunk: Buffer) => (out += chunk.toString()));
  const [code, signalCode] = (await once(child, "close")) as [number | null, string | null];
  return [out, signalCode ?? code, performance.now() - up];
}

describe("Flipper::Cloud::Telemetry", () => {
  it("does not keep the process alive, and posts what is left when it ends", async () => {
    const [out, code, elapsed] = await run("");
    expect([out, code]).toEqual(["up\n", 0]);
    expect(elapsed).toBeLessThan(10_000);
    expect(posts.map(({ metrics }) => metrics)).toEqual([
      [{ key: "foo", time: expect.any(Number), result: true, value: 2 }],
    ]);
    expect(posts[0].headers).toMatchObject({
      "content-encoding": "gzip",
      "content-type": "application/json",
      "flipper-cloud-token": "asdf",
      "schema-version": "V1",
      "client-language": "typescript",
    });
  }, 60_000);

  it("posts what is left on exit and on a signal nothing traps", async () => {
    const results = await Promise.all([
      run('console.log("up"); exit(3);'),
      run("setInterval(() => {}, 1000);", "SIGTERM"),
    ]);
    expect(results.map(([out, code]) => [out, code])).toEqual([
      ["up\n", 3],
      ["up\n", "SIGTERM"],
    ]);
    expect(posts.map(({ metrics }) => metrics[0].value)).toEqual([2, 2]);
  }, 60_000);

  it("posts nothing at exit once stopped", async () => {
    const [out, code] = await run("await telemetry.stop(); await record();");
    expect([out, code]).toEqual(["up\n", 0]);
    expect(posts.map(({ metrics }) => metrics[0].value)).toEqual([2]);
  }, 60_000);

  it("posts at exit through the proxy the client uses", async () => {
    const proxy = { http_proxy: new URL(url).origin, no_proxy: "other.test" };
    const [out, code] = await run("", undefined, proxy, "http://flipper.invalid/adapter");
    expect([out, code]).toEqual(["up\n", 0]);
    expect(posts.map(({ metrics }) => metrics[0].value)).toEqual([2]);
  }, 60_000);

  it("posts nothing at exit when the submitter was replaced", async () => {
    const [out, code] = await run("telemetry.submitter = async () => null;");
    expect(out).toContain("action=stop error=a custom submitter cannot run at exit");
    expect([code, posts]).toEqual([0, []]);
  }, 60_000);

  it("reads the status past what a NODE_OPTIONS preload prints", async () => {
    const preload = "data:text/javascript,console.log(%22preload%22);setInterval(()=>{},1000)";
    const env = { NODE_OPTIONS: `--import=${preload}` };
    const [out, code] = await run('console.log("up"); exit(0);', undefined, env);
    expect([out, code]).toEqual(["preload\nup\n", 0]);
    expect(posts.map(({ metrics }) => metrics[0].value)).toEqual([2]);
  }, 60_000);

  it("logs a post the server rejects at exit", async () => {
    status = 500;
    const [out, code] = await run("");
    expect(out).toMatch(
      /action=post_to_cloud attempts_remaining=0 error=.*Unexpected response code=500 request_id=/,
    );
    expect(out).toContain("telemetry_retry.flipper Error\n");
    expect(code).toBe(0);
  }, 60_000);

  it("logs metrics it cannot encode at exit", async () => {
    const [out, code] = await run(
      'telemetry.metricStorage.increment({ asJson() { throw new Error("boom"); } });',
    );
    expect(out).toMatch(/action=to_body request_id=.* error=.*boom/);
    expect([code, posts]).toEqual([0, []]);
  }, 60_000);

  it("logs a subscriber that raises at exit and keeps the exit code", async () => {
    status = 500;
    const raising = `telemetry.cloudConfiguration.instrument = async () => { throw new Error("sub"); };`;
    const results = await Promise.all([
      run(raising),
      run(
        `${raising} telemetry.metricStorage.increment({ asJson() { throw new Error("boom"); } });`,
      ),
    ]);
    for (const [out, code] of results) {
      expect(out).toMatch(/action=post_to_cloud error=.*sub/);
      expect(code).toBe(0);
    }
  }, 60_000);

  it("logs why the post failed at exit, whatever a preload does with rejections", async () => {
    const preload = "data:text/javascript,process.on(%22unhandledRejection%22,()=>{})";
    const [out, code] = await run(
      "",
      undefined,
      { NODE_OPTIONS: `--import=${preload}` },
      "http://127.0.0.1:1/adapter",
    );
    expect(out).toMatch(/attempts_remaining=0 error=#<RuntimeError: fetch failed: .+>/);
    expect(out).not.toContain("triggerUncaughtException");
    expect(code).toBe(0);
  }, 60_000);

  it("waits no longer than the shutdown timeout for a server that does not answer", async () => {
    hang = true;
    const [out, code, elapsed] = await run("telemetry.shutdownTimeout = 1;");
    expect(out).toMatch(/action=post_to_cloud attempts_remaining=0 error=.*ETIMEDOUT/);
    expect(code).toBe(0);
    expect(elapsed).toBeLessThan(5_000);
  }, 60_000);

  it("posts the batches still queued in the pool at exit", async () => {
    status = 500;
    const [, code] = await run(`
      telemetry.postToPool();
      await new Promise((resolve) => setTimeout(resolve, 500));
      await record();
      telemetry.postToPool();
      await record();
    `);
    expect(code).toBe(0);
    const totals = posts.map(({ metrics }) =>
      metrics.reduce((sum, { value }) => sum + (value as number), 0),
    );
    expect(totals).toEqual([2, 2]);
  }, 60_000);

  it("does not start an executable that is not node or bun", () => {
    const adapter = getProcessAdapter() as { execPath(): string };
    const execPath = vi.spyOn(adapter, "execPath").mockReturnValue("/opt/app/server");
    try {
      const client = new Client({ url });
      expect(() => client.postSync("/telemetry", new Uint8Array(1), 1)).toThrow(
        '"/opt/app/server" is not node or bun',
      );
    } finally {
      execPath.mockRestore();
    }
  });

  it("does not hold the process open while it waits to retry", async () => {
    status = 500;
    const [out, code, elapsed] = await run(
      "telemetry.postToPool(); await new Promise((resolve) => setTimeout(resolve, 500));",
    );
    expect(out).toContain("attempts_remaining=4");
    expect(code).toBe(0);
    expect(elapsed).toBeLessThan(10_000);
  }, 60_000);

  it("stops without a deadlock when the server asks for it during a stop", async () => {
    headers = { "telemetry-shutdown": "true" };
    const logs: string[] = [];
    const telemetry = Telemetry.instanceFor(cloudConfiguration(logs));
    await telemetry.record(Feature.InstrumentationName, PAYLOAD);
    await telemetry.stop();
    await telemetry.stop();
    expect(posts).toHaveLength(1);
    expect(logs.filter((message) => message === "action=stop")).toHaveLength(3);
    expect(logs).toContain("action=pool_shutdown_end result=true");
  });

  it("kills a post that waits to retry past the shutdown timeout, which no rescue catches", async () => {
    status = 500;
    const logs: string[] = [];
    const telemetry = Telemetry.instanceFor(cloudConfiguration(logs));
    telemetry.shutdownTimeout = 0.5;
    await telemetry.record(Feature.InstrumentationName, PAYLOAD);
    await telemetry.stop();
    expect(posts).toHaveLength(1);
    expect(logs).toContain("action=pool_shutdown_end result=false");
    expect(logs.filter((message) => message.startsWith("action=post_to_cloud error="))).toEqual([]);
  });

  it("takes the interval from an error response after five attempts", async () => {
    status = 500;
    headers = { "telemetry-interval": "120" };
    const configuration = cloudConfiguration();
    const telemetry = Telemetry.instanceFor(configuration);
    const backoffPolicy = new FakeBackoffPolicy();
    telemetry.submitter = async (drained) =>
      await new Submitter(configuration, { backoffPolicy }).call(drained);
    await telemetry.record(Feature.InstrumentationName, PAYLOAD);
    await telemetry.stop();
    expect(posts).toHaveLength(5);
    expect(backoffPolicy.retries).toBe(4);
    expect([telemetry.interval, telemetry.timer.executionInterval]).toEqual([120, 120]);
  });

  it("records through the instrumenter and restarts once after a fork", async () => {
    const configuration = cloudConfiguration();
    const telemetry = Telemetry.instanceFor(configuration);
    const instrumenter = new Telemetry.Instrumenter(
      { ...configuration, telemetry },
      { instrument: async (_name, payload, block) => await block!(payload) },
    );
    const { pool } = telemetry;
    Object.assign(telemetry, { _pid: -1 });
    const results = await Promise.all(
      [1, 2, 3].map(
        async (value) =>
          await instrumenter.instrument(Feature.InstrumentationName, { ...PAYLOAD }, () => value),
      ),
    );
    expect(results).toEqual([1, 2, 3]);
    expect(telemetry.pool).not.toBe(pool);
    expect([...telemetry.metricStorage.drain().values()]).toEqual([3]);
  });
});
