import {
  ConnectionError,
  OutOfMemoryError,
  ProtocolError,
  Redis,
  SubscriptionError,
  TimeoutError,
} from "@blazetrails/redis";
import type { Pipeline } from "@blazetrails/redis/client";
import type { Subscription } from "@blazetrails/redis/subscribe.js";
import { block } from "@blazetrails/ruby-compat/hash";
import { afterEach, describe, expect, it } from "vitest";
import { RedisMock, type Session } from "../support/redis-mock.js";

type Handler = (command: string[], session: Session) => string | null;

describe("Client against a scripted server", () => {
  const clients: Redis[] = [];
  let connections = 0;

  function serve(handler: Handler, block: (port: number) => unknown): Promise<unknown> {
    const session = async (session: Session) => {
      connections++;
      let line: string | null;
      while ((line = await session.gets()) != null) {
        const command: string[] = [];
        const count = parseInt(line.slice(1, -2), 10) || 0;
        for (let i = 0; i < count; i++) {
          const bytes = parseInt((await session.gets())!.slice(1, -2), 10) || 0;
          command.push((await session.read(bytes))!);
          await session.read(2);
        }
        const name = command[0].toLowerCase();
        const reply =
          name === "info"
            ? "$0\r\n\r\n"
            : ["select", "client", "auth"].includes(name)
              ? "+OK\r\n"
              : handler(command, session);
        if (reply != null) session.write(reply);
      }
    };
    return RedisMock.startWithHandler(session, { concurrent: true }, block);
  }

  function client(port: number): Redis {
    const redis = new Redis({ host: "127.0.0.1", port, protocol: 2, timeout: 0.2 });
    clients.push(redis);
    return redis;
  }

  afterEach(async () => {
    for (const redis of clients.splice(0)) await redis.close();
    connections = 0;
  });

  it("raises a dropped connection mid-pipeline as Redis::ConnectionError", async () => {
    await serve(
      (_command, session) => {
        session.close();
        return null;
      },
      async (port) => {
        const r = client(port);
        await expect(r.pipelined((p) => p.get("a"))).rejects.toBeInstanceOf(ConnectionError);
      },
    );
  });

  it("reconnects after a stalled MULTI times out", async () => {
    let stalled = false;
    await serve(
      (command) => {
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
      },
      async (port) => {
        const r = client(port);
        const started = Date.now();
        expect(await r.multi((m) => m.get("a"))).toEqual(["1"]);
        expect(Date.now() - started).toBeLessThan(1000);
        expect(connections).toBe(2);
      },
    );
  });

  it("raises the first queue-time error of a MULTI", async () => {
    await serve(
      (command) => {
        const name = command[0].toLowerCase();
        if (name === "multi") return "+OK\r\n";
        if (name === "exec")
          return "-EXECABORT Transaction discarded because of previous errors.\r\n";
        return "-OOM command not allowed when used memory > 'maxmemory'.\r\n";
      },
      async (port) => {
        const r = client(port);
        await expect(r.multi((m) => m.set("a", "1"))).rejects.toBeInstanceOf(OutOfMemoryError);
      },
    );
  });

  it("returns a connection-class error reply in place when exception is false", async () => {
    await serve(
      () => "-MASTERDOWN Link with MASTER is down\r\n",
      async (port) => {
        const r = client(port);
        const [reply] = await r.pipelined({ exception: false }, (p) => p.get("a"));
        expect(reply).toBeInstanceOf(Error);
        expect(connections).toBe(1);
      },
    );
  });

  it("raises a protocol error out of subscribe and a pipeline without exceptions", async () => {
    await serve(
      () => "foo\r\n",
      async (port) => {
        const pong = client(port).pipelined({ exception: false }, (p) => p.ping());
        await expect(pong).rejects.toThrow(ProtocolError);
        await expect(pong).rejects.toThrow(`"f" (redis://127.0.0.1:${port})`);
        expect(connections).toBe(2);
        const subscribed = client(port).subscribe(
          "a",
          block(() => {}),
        );
        await expect(subscribed).rejects.toMatchObject({ klass: "RedisClient::ProtocolError" });
        await expect(subscribed).rejects.toThrow(`"f" (redis://127.0.0.1:${port})`);
      },
    );
  });

  it("skips a connection-class error reply while subscribed", async () => {
    await serve(
      () => "-READONLY replica\r\n*3\r\n$11\r\nunsubscribe\r\n$1\r\na\r\n:0\r\n",
      async (port) => {
        const unsubscribed: unknown[] = [];
        await client(port).subscribe(
          "a",
          block((on: Subscription) => {
            on.unsubscribe((channel, total) => unsubscribed.push([channel, total]));
          }),
        );
        expect(unsubscribed).toEqual([["a", 0]]);
      },
    );
  });

  it("raises a subscription error out of a subscribe closed while waiting", async () => {
    await serve(
      () => "*3\r\n$9\r\nsubscribe\r\n$1\r\na\r\n:1\r\n",
      async (port) => {
        const r = client(port);
        const subscribed = r.subscribe(
          "a",
          block((on: Subscription) => {
            on.subscribe(() => void setTimeout(() => r.close(), 20));
          }),
        );
        await expect(subscribed).rejects.toThrow(SubscriptionError);
        await expect(subscribed).rejects.toThrow("This client is closed");
      },
    );
  });

  it("retries a failed connect on subscribe", async () => {
    let connects = 0;
    const select = () => (connects++ ? "+OK" : "close");
    await RedisMock.start({ select }, {}, async (port) => {
      (await new Redis({ port, db: 1 })._client.pubsub()).close();
    });
    expect(connects).toBe(2);
  });

  it("reconnects after a read timeout on a plain command", async () => {
    await serve(
      () => (connections === 1 ? null : "$1\r\n1\r\n"),
      async (port) => {
        const r = client(port);
        expect(await r.get("a")).toBe("1");
        expect(connections).toBe(2);
      },
    );
  });

  it("does not resend a blocking command after a read timeout", async () => {
    let blpops = 0;
    await serve(
      (command) => {
        if (command[0].toLowerCase() === "blpop") blpops++;
        return null;
      },
      async (port) => {
        const r = client(port);
        await expect(r.blpop("a", { timeout: 0.1 })).rejects.toBeInstanceOf(TimeoutError);
        expect(blpops).toBe(1);
      },
    );
  });

  let drop: () => void;

  async function watched(
    replies: Record<string, string | null>,
    block: (transaction: Pipeline) => unknown,
  ): Promise<[unknown, string[]]> {
    const sent: string[] = [];
    let result: unknown;
    await serve(
      (command, session) => {
        const name = command[0].toLowerCase();
        sent.push(name);
        drop = () => session.close();
        const reply = name in replies ? replies[name] : "+OK\r\n";
        if (reply == null) session.close();
        return reply;
      },
      async (port) => {
        result = await client(port)
          ._client.multi({ watch: ["k"] }, block)
          .catch((error: unknown) => error);
      },
    );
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
