import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { describe, expect, it } from "vitest";

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe("Node.run with workers", () => {
  it("execs into the cluster master in the same process, whose worker serves the rackup config", async () => {
    const port = await freePort();
    const child = spawn(
      process.execPath,
      ["--no-warnings", `${import.meta.dirname}/fixtures/node-run-cluster.mjs`],
      { env: { ...process.env, PORT: String(port) } },
    );
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    const exited = new Promise((resolve) => child.on("exit", resolve));
    while (!out.includes("Listening on")) await new Promise((resolve) => setTimeout(resolve, 20));

    expect(out).toContain(`* Cluster master PID: ${child.pid}\n`);
    const res = await fetch(`http://127.0.0.1:${port}/`);
    expect(await res.text()).toEqual("ts");

    child.kill("SIGTERM");
    await exited;
  }, 30_000);
});
