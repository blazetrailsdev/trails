import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function boot(env: Record<string, string>) {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    ["--no-warnings", `${import.meta.dirname}/fixtures/node-run-cluster.mjs`],
    { env: { ...process.env, ...env, PORT: String(port) } },
  );
  let out = "";
  let err = "";
  let dead = false;
  child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
  const exited = new Promise((resolve) => child.on("exit", resolve));
  await Promise.race([
    exited.then(() => (dead = true)),
    (async () => {
      while (!dead && !out.includes("Listening on")) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    })(),
  ]);
  if (dead) throw new Error(`cluster exited before listening\n${out}${err}`);
  return { child, port, exited, output: () => out };
}

describe("Node.run with workers", () => {
  it("execs into the cluster master in the same process, whose worker serves the rackup config", async () => {
    const { child, port, exited, output } = await boot({});

    expect(output()).toContain(`* Cluster master PID: ${child.pid}\n`);
    const res = await fetch(`http://127.0.0.1:${port}/`);
    expect(res.headers.get("keep-alive")).toEqual("timeout=30");
    expect(await res.text()).toEqual("ts");

    child.kill("SIGTERM");
    await exited;
  }, 30_000);

  it("keeps a worker that is still serving requests past one event-loop turn longer than worker_timeout", async () => {
    const { child, port, exited, output } = await boot({ BUSY: "1" });

    const bodies = await Promise.all(
      Array.from({ length: 6 }, async () => (await fetch(`http://127.0.0.1:${port}/`)).text()),
    );
    expect(bodies).toEqual(Array(6).fill("ts"));
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(output()).not.toContain("failed to check in");

    child.kill("SIGTERM");
    await exited;
  }, 30_000);

  it("gives the worker the threads the config file sets", async () => {
    const { child, port, exited } = await boot({ THREADS: "1" });

    const bodies = await Promise.all(
      Array.from({ length: 20 }, async () => (await fetch(`http://127.0.0.1:${port}/`)).text()),
    );
    expect(bodies).toEqual(Array(20).fill("met"));

    child.kill("SIGTERM");
    await exited;
  }, 30_000);

  it("removes rackup's pid file when the exec'd master stops", async () => {
    const pidfile = join(mkdtempSync(join(tmpdir(), "rackup-pid-")), "server.pid");
    const { child, exited } = await boot({ PIDFILE: pidfile });

    expect(readFileSync(pidfile, "utf8")).toEqual(String(child.pid));

    child.kill("SIGTERM");
    await exited;
    expect(existsSync(pidfile)).toBe(false);
  }, 30_000);

  it("starts a cluster of WEB_CONCURRENCY workers without a config file", async () => {
    const { child, port, exited, output } = await boot({
      NO_CONFIG_FILE: "1",
      WEB_CONCURRENCY: "2",
    });

    expect(output()).toContain(`* Cluster master PID: ${child.pid}\n* Workers: 2\n`);
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toEqual("ts");

    child.kill("SIGTERM");
    await exited;
  }, 30_000);

  it("keeps the config file's workers over WEB_CONCURRENCY", async () => {
    const { child, exited, output } = await boot({ WEB_CONCURRENCY: "3" });

    expect(output()).toContain("* Workers: 1\n");

    child.kill("SIGTERM");
    await exited;
  }, 30_000);
});
