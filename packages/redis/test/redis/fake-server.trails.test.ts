import { createServer, type Server, type Socket } from "node:net";
import { ConnectionError, OutOfMemoryError, Redis, TimeoutError } from "@blazetrails/redis";
import type { Pipeline } from "@blazetrails/redis/client";
import { afterEach, describe, expect, it } from "vitest";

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
    const [reply] = await r.pipelined({ exception: false }, (p) => p.get("a"));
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

  let drop: () => void;

  async function watched(
    replies: Record<string, string | null>,
    block: (transaction: Pipeline) => unknown,
  ): Promise<[unknown, string[]]> {
    const sent: string[] = [];
    const port = await serve((command, socket) => {
      const name = command[0].toLowerCase();
      sent.push(name);
      drop = () => socket.destroy();
      const reply = name in replies ? replies[name] : "+OK\r\n";
      if (reply == null) socket.destroy();
      return reply;
    });
    const result = await client(port)
      ._client.multi({ watch: ["k"] }, block)
      .catch((error: unknown) => error);
    return [result, sent];
  }

  it("runs a watched MULTI on the connection that sent WATCH", async () => {
    const [result, sent] = await watched({ get: "+QUEUED\r\n", exec: "*1\r\n$1\r\n1\r\n" }, (t) =>
      t.callV(["get", "a"]),
    );
    expect(result).toEqual(["1"]);
    expect(sent).toEqual(["watch", "multi", "get", "exec"]);
    expect(connections).toBe(1);
  });

  it("does not reconnect when a watched MULTI loses its connection", async () => {
    const [result] = await watched({ multi: null }, (t) => t.callV(["get", "a"]));
    expect(result).toBeInstanceOf(ConnectionError);
    expect(connections).toBe(1);
  });

  it("does not reconnect when the connection drops inside the watched block", async () => {
    const [result, sent] = await watched({}, async (t) => {
      const r = clients.at(-1)!;
      drop();
      while (r.isConnected()) await new Promise((resolve) => setTimeout(resolve, 5));
      t.callV(["get", "a"]);
    });
    expect(result).toBeInstanceOf(ConnectionError);
    expect(sent).toEqual(["watch"]);
    expect(connections).toBe(1);
  });

  it("sends MULTI and EXEC for an empty watched transaction", async () => {
    const [result, sent] = await watched({ exec: "*0\r\n" }, () => {});
    expect(result).toEqual([]);
    expect(sent).toEqual(["watch", "multi", "exec"]);
  });

  it("answers nil for an empty watched transaction whose key changed", async () => {
    const [result] = await watched({ exec: "*-1\r\n" }, () => {});
    expect(result).toBeNull();
  });

  it("unwatches after the watched block raises", async () => {
    const error = new Error("boom");
    const [result, sent] = await watched({}, () => Promise.reject(error));
    expect(result).toBe(error);
    expect(sent).toEqual(["watch", "unwatch"]);
  });
});
