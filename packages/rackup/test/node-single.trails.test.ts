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

async function hijack(port: number): Promise<void> {
  const upgrade = "Connection: Upgrade\r\nUpgrade: probe\r\n";
  for (const path of ["/", "/partial"]) {
    for (const headers of ["", upgrade]) {
      const socket = connect(port, "127.0.0.1").on("error", () => {});
      socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\n${headers}\r\n`);
      await once(socket, "data");
    }
  }
}

describe("Node.run without workers", () => {
  it.each(["SIGTERM", "SIGINT"] as const)(
    "fires after_stopped and exits on %s with hijacked sockets open",
    async (signal) => {
      const { child, port, exited, output } = await boot();
      try {
        await hijack(port);
        child.kill(signal);
        expect(await exited).toBe(0);
        expect(output()).toContain("after_stopped");
      } finally {
        child.kill("SIGKILL");
      }
    },
    30_000,
  );

  it("finishes the running request however often it is told to stop", async () => {
    const { child, port, exited, output } = await boot();
    try {
      const slow = fetch(`http://127.0.0.1:${port}/slow`).then(
        (res) => res.text(),
        (error: unknown) => String(error),
      );
      await expect.poll(output).toContain("slow");
      child.kill("SIGTERM");
      await new Promise((resolve) => setTimeout(resolve, 200));
      child.kill("SIGTERM");
      expect(await slow).toBe("finished");
      expect(await exited).toBe(0);
      expect(output().split("after_stopped")).toHaveLength(2);
    } finally {
      child.kill("SIGKILL");
    }
  }, 10_000);

  it("abandons a request that hijacks after shutdown starts", async () => {
    const { child, port, exited, output } = await boot();
    try {
      connect(port, "127.0.0.1")
        .on("error", () => {})
        .write("GET /late HTTP/1.1\r\nHost: x\r\n\r\n");
      await expect.poll(output).toContain("late");
      child.kill("SIGTERM");
      expect(await exited).toBe(0);
      expect(output()).toContain("after_stopped");
    } finally {
      child.kill("SIGKILL");
    }
  }, 10_000);

  it("restarts with hijacked sockets open", async () => {
    const { child, port, listening } = await boot();
    try {
      await hijack(port);
      await (await fetch(`http://127.0.0.1:${port}/restart`)).text();
      await listening(2);
    } finally {
      child.kill("SIGKILL");
    }
  }, 30_000);
});
