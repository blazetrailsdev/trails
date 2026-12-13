import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect } from "node:net";
import { describe, expect, it } from "vitest";

async function boot() {
  const child = spawn(
    process.execPath,
    ["--no-warnings", `${import.meta.dirname}/fixtures/node-run-single.mjs`],
    { env: { ...process.env, PORT: "0" } },
  );
  let out = "";
  child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (out += chunk.toString()));
  const exited = new Promise((resolve) => child.on("exit", resolve));
  const listening = (times: number) =>
    expect.poll(() => out.split("Listening on").length - 1, { timeout: 15_000 }).toBe(times);
  await listening(1);
  const port = Number(/Listening on http:\/\/[^:]+:(\d+)/.exec(out)![1]);
  return { child, port, exited, listening, output: () => out };
}

async function upgrade(port: number): Promise<void> {
  const socket = connect(port, "127.0.0.1");
  socket.on("error", () => {});
  socket.write("GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: probe\r\n\r\n");
  await once(socket, "data");
}

describe("Node.run without workers", () => {
  it.each(["SIGTERM", "SIGINT"] as const)(
    "fires after_stopped and exits on %s with a hijacked socket open",
    async (signal) => {
      const { child, port, exited, output } = await boot();
      try {
        await upgrade(port);
        child.kill(signal);
        expect(await exited).toBe(0);
        expect(output()).toContain("after_stopped");
      } finally {
        child.kill("SIGKILL");
      }
    },
    30_000,
  );

  it("restarts with a hijacked socket open", async () => {
    const { child, port, listening } = await boot();
    try {
      await upgrade(port);
      await (await fetch(`http://127.0.0.1:${port}/restart`)).text();
      await listening(2);
    } finally {
      child.kill("SIGKILL");
    }
  }, 30_000);
});
