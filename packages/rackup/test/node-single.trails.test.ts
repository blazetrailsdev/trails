import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect } from "node:net";
import { describe, expect, it } from "vitest";

async function boot(env: Record<string, string> = {}) {
  const child = spawn(
    process.execPath,
    ["--no-warnings", `${import.meta.dirname}/fixtures/node-run-single.mjs`],
    { env: { ...process.env, ...env, PORT: "0" } },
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

  it("answers a request queued behind hijacked ones that fill the pool", async () => {
    const { child, port, exited } = await boot();
    try {
      for (let i = 0; i < 5; i++) {
        const socket = connect(port, "127.0.0.1").on("error", () => {});
        socket.write("GET /partial HTTP/1.1\r\nHost: x\r\n\r\n");
        await once(socket, "data");
      }
      const slow = fetch(`http://127.0.0.1:${port}/slow`).then(
        (res) => res.text(),
        (error: unknown) => String(error),
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      child.kill("SIGTERM");
      expect(await slow).toBe("finished");
      expect(await exited).toBe(0);
    } finally {
      child.kill("SIGKILL");
    }
  }, 10_000);

  it("answers every pipelined request, then closes on a client that does not", async () => {
    const { child, port, exited, output } = await boot();
    const socket = connect({ port, host: "127.0.0.1", allowHalfOpen: true });
    try {
      let received = "";
      socket.on("error", () => {});
      socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
      socket.write("GET /slow HTTP/1.1\r\nHost: x\r\n\r\n".repeat(2));
      await expect.poll(() => output().split("slow").length).toBe(3);
      child.kill("SIGTERM");
      expect(await exited).toBe(0);
      expect(received.split("finished")).toHaveLength(3);
    } finally {
      socket.destroy();
      child.kill("SIGKILL");
    }
  }, 10_000);

  it("closes a queued upgrade it answers without a hijack", async () => {
    const { child, port, exited } = await boot();
    const upgrade = connect({ port, host: "127.0.0.1", allowHalfOpen: true });
    try {
      for (let i = 0; i < 5; i++) {
        const socket = connect(port, "127.0.0.1").on("error", () => {});
        socket.write("GET /partial HTTP/1.1\r\nHost: x\r\n\r\n");
        await once(socket, "data");
      }
      let received = "";
      upgrade.on("error", () => {});
      upgrade.on("data", (chunk: Buffer) => (received += chunk.toString()));
      upgrade.write(
        "GET /plain HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: probe\r\n\r\n",
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      child.kill("SIGTERM");
      expect(await exited).toBe(0);
      expect(received).toContain("plain");
    } finally {
      upgrade.destroy();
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

  it("exits after force_shutdown_after with a request that is never answered", async () => {
    const { child, port, exited, output } = await boot({ FORCE_SHUTDOWN_AFTER: "1" });
    try {
      const never = Promise.allSettled([fetch(`http://127.0.0.1:${port}/never`)]);
      await expect.poll(output).toContain("never");
      child.kill("SIGTERM");
      expect(await exited).toBe(0);
      expect((await never)[0].status).toBe("rejected");
      expect(output()).toContain("after_stopped");
    } finally {
      child.kill("SIGKILL");
    }
  }, 15_000);

  it.each([
    ["nothing", "", "", 0],
    ["part of its headers", "GET /pl", "", 1],
    [
      "part of its body",
      "POST /plain HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\nhe",
      "408",
      1,
    ],
  ])(
    "exits after first_data_timeout with a client that has sent %s",
    async (_, sent, why, min) => {
      const { child, port, exited } = await boot({ FIRST_DATA_TIMEOUT: "1" });
      const socket = connect(port, "127.0.0.1");
      try {
        let received = "";
        socket.on("error", () => {});
        socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
        await once(socket, "connect");
        if (sent !== "") socket.write(sent);
        await new Promise((resolve) => setTimeout(resolve, 100));
        const start = performance.now();
        child.kill("SIGTERM");
        expect(await exited).toBe(0);
        expect(performance.now() - start).toBeGreaterThan(min * 800);
        expect(received.slice(9, 12)).toBe(why);
      } finally {
        socket.destroy();
        child.kill("SIGKILL");
      }
    },
    10_000,
  );

  it.each([
    ["headers", "GET /pl", "ain HTTP/1.1\r\nHost: x\r\n\r\n"],
    ["body", "POST /plain HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\nhe", "llo"],
  ])(
    "answers a request whose %s arrive in time after SIGTERM",
    async (_, first, rest) => {
      const { child, port, exited } = await boot({ FIRST_DATA_TIMEOUT: "3" });
      const socket = connect(port, "127.0.0.1");
      try {
        let received = "";
        socket.on("error", () => {});
        socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
        socket.write(first);
        await new Promise((resolve) => setTimeout(resolve, 100));
        child.kill("SIGTERM");
        await new Promise((resolve) => setTimeout(resolve, 300));
        socket.write(rest);
        expect(await exited).toBe(0);
        expect(received).toMatch(/^HTTP\/1.1 200 .*plain/s);
      } finally {
        socket.destroy();
        child.kill("SIGKILL");
      }
    },
    10_000,
  );

  it("closes a hijacked upgrade whose body arrived after its headers", async () => {
    const { child, port, exited, output } = await boot();
    const socket = connect(port, "127.0.0.1").on("error", () => {});
    try {
      socket.write(
        "GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: probe\r\n" +
          "Content-Length: 5\r\n\r\nhe",
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      socket.write("llo");
      await once(socket, "data");
      child.kill("SIGTERM");
      expect(await exited).toBe(0);
      expect(output()).toContain("after_stopped");
    } finally {
      socket.destroy();
      child.kill("SIGKILL");
    }
  }, 10_000);

  it("gives up an upgrade whose body stops arriving without logging an error", async () => {
    const { child, port, output } = await boot({ FIRST_DATA_TIMEOUT: "1" });
    const socket = connect(port, "127.0.0.1").on("error", () => {});
    try {
      let received = "";
      socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
      socket.write(
        "GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: probe\r\n" +
          "Content-Length: 5\r\n\r\nhe",
      );
      await once(socket, "close");
      expect(received).toMatch(/^HTTP\/1.1 408 Request Timeout\r\n/);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(output()).not.toContain("EOFError");
    } finally {
      socket.destroy();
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
