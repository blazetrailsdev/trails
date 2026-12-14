import { createServer, type Server, type Socket } from "node:net";
import { ConnectionError, OutOfMemoryError, Redis, TimeoutError } from "@blazetrails/redis";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "../../lib/client.js";

type Handler = (command: string[], socket: Socket) => string | null;

function parse(buffer: string): [string[][], string] {
  const commands: string[][] = [];
  let rest = buffer;
  for (;;) {
    const lines = rest.split("\r\n");
    if (!lines[0].startsWith("*")) break;
    const count = Number(lines[0].slice(1));
    if (lines.length < 1 + count * 2 + 1) break;
    const args: string[] = [];
    for (let i = 0; i < count; i++) args.push(lines[2 + i * 2]);
    commands.push(args);
    rest = lines.slice(1 + count * 2).join("\r\n");
  }
  return [commands, rest];
}

describe("Client against a scripted server", () => {
  const servers: Server[] = [];
  const clients: Redis[] = [];
  const rawClients: Client[] = [];
  let connections = 0;

  async function serve(handler: Handler): Promise<number> {
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      connections++;
      let buffer = "";
      socket.on("data", (chunk) => {
        const [commands, rest] = parse(buffer + chunk.toString());
        buffer = rest;
        for (const command of commands) {
          const name = command[0].toLowerCase();
          const reply =
            name === "info"
              ? "$0\r\n\r\n"
              : ["select", "client", "auth"].includes(name)
                ? "+OK\r\n"
                : handler(command, socket);
          if (reply != null) socket.write(reply);
        }
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return (server.address() as { port: number }).port;
  }

  function client(port: number): Redis {
    const redis = new Redis({ host: "127.0.0.1", port, protocol: 2, timeout: 0.2 });
    clients.push(redis);
    return redis;
  }

  afterEach(async () => {
    for (const redis of clients.splice(0)) await redis.close();
    for (const raw of rawClients.splice(0)) raw.close();
    for (const server of servers.splice(0)) server.close();
    connections = 0;
  });

  it("raises a dropped connection mid-pipeline as Redis::ConnectionError", async () => {
    const port = await serve((_command, socket) => {
      socket.destroy();
      return null;
    });
    const r = client(port);
    await expect(r.pipelined((p) => p.get("a"))).rejects.toBeInstanceOf(ConnectionError);
  });

  it("reconnects after a stalled MULTI times out", async () => {
    let stalled = false;
    const port = await serve((command) => {
      const name = command[0].toLowerCase();
      if (name === "multi") return "+OK\r\n";
      if (name === "exec") {
        if (!stalled) {
          stalled = true;
          return null;
        }
        return "*1\r\n$1\r\n1\r\n";
      }
      return "+QUEUED\r\n";
    });
    const r = client(port);
    const started = Date.now();
    expect(await r.multi((m) => m.get("a"))).toEqual(["1"]);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(connections).toBe(2);
  });

  describe("Client#multi with watch:", () => {
    async function watched(onWatch?: (socket: Socket) => void) {
      const commands: string[] = [];
      let queued = 0;
      const port = await serve((command, socket) => {
        const name = command[0].toLowerCase();
        commands.push(name);
        if (name === "watch") {
          onWatch?.(socket);
          return "+OK\r\n";
        }
        if (name === "multi" || name === "unwatch") return "+OK\r\n";
        if (name === "exec") return `*${queued}\r\n` + "+OK\r\n".repeat(queued);
        queued++;
        return "+QUEUED\r\n";
      });
      const url = `redis://127.0.0.1:${port}`;
      const raw = Client.config({ url, protocol: 2, reconnectAttempts: 1 }).newClient();
      rawClients.push(raw);
      return { raw, commands };
    }

    it("runs WATCH, the block and MULTI/EXEC on one connection", async () => {
      const { raw, commands } = await watched();
      expect(await raw.multi({ watch: ["k"] }, (t) => t.callV(["set", "k", "1"]))).toEqual(["OK"]);
      expect(commands).toEqual(["watch", "multi", "set", "exec"]);
      expect(connections).toBe(1);
    });

    it("raises ConnectionError for a connection lost in the block, without reconnecting", async () => {
      let watching: Socket | undefined;
      const { raw, commands } = await watched((socket) => (watching = socket));
      await expect(
        raw.multi({ watch: ["k"] }, async (t) => {
          watching!.destroy();
          await vi.waitFor(() => expect(raw.isConnected()).toBe(false));
          t.callV(["set", "k", "1"]);
        }),
      ).rejects.toBeInstanceOf(ConnectionError);
      expect(commands).toEqual(["watch"]);
      expect(connections).toBe(1);

      expect(await raw.callV(["unwatch"])).toBe("OK");
      expect(connections).toBe(2);
    });

    it("sends MULTI and EXEC for an empty transaction, so no key stays watched", async () => {
      const { raw, commands } = await watched();
      expect(await raw.multi({ watch: ["k"] }, () => {})).toEqual([]);
      expect(commands).toEqual(["watch", "multi", "exec"]);
    });

    it("sends UNWATCH when the block raises", async () => {
      const { raw, commands } = await watched();
      const error = new Error("boom");
      await expect(raw.multi({ watch: ["k"] }, () => Promise.reject(error))).rejects.toBe(error);
      expect(commands).toEqual(["watch", "unwatch"]);
      expect(connections).toBe(1);
    });
  });

  it("raises the first queue-time error of a MULTI", async () => {
    const port = await serve((command) => {
      const name = command[0].toLowerCase();
      if (name === "multi") return "+OK\r\n";
      if (name === "exec")
        return "-EXECABORT Transaction discarded because of previous errors.\r\n";
      return "-OOM command not allowed when used memory > 'maxmemory'.\r\n";
    });
    const r = client(port);
    await expect(r.multi((m) => m.set("a", "1"))).rejects.toBeInstanceOf(OutOfMemoryError);
  });

  it("returns a connection-class error reply in place when exception is false", async () => {
    const port = await serve(() => "-MASTERDOWN Link with MASTER is down\r\n");
    const r = client(port);
    const [reply] = (await r.pipelined({ exception: false }, (p) => p.get("a"))) as unknown[];
    expect(reply).toBeInstanceOf(Error);
    expect(connections).toBe(1);
  });

  it("reconnects after a read timeout on a plain command", async () => {
    const port = await serve(() => (connections === 1 ? null : "$1\r\n1\r\n"));
    const r = client(port);
    expect(await r.get("a")).toBe("1");
    expect(connections).toBe(2);
  });

  it("does not resend a blocking command after a read timeout", async () => {
    let blpops = 0;
    const port = await serve((command) => {
      if (command[0].toLowerCase() === "blpop") blpops++;
      return null;
    });
    const r = client(port);
    await expect(r.blpop("a", { timeout: 0.1 })).rejects.toBeInstanceOf(TimeoutError);
    expect(blpops).toBe(1);
  });
});
