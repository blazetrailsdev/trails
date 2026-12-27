import {
  ConnectionError,
  OutOfMemoryError,
  ProtocolError,
  Redis,
  SubscriptionError,
  TimeoutError,
} from "@blazetrails/redis";
import { PubSub, RedisClient } from "@blazetrails/redis-client";
import type { Subscription } from "@blazetrails/redis/subscribe.js";
import { block } from "@blazetrails/ruby-compat/hash";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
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
        const reply = ["select", "client", "auth"].includes(name)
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

  it("names the server in the errors it raises", async () => {
    await serve(
      ([name], session) => {
        if (name === "quit") session.close();
        return name === "get" || name === "quit" ? null : "-ERR no\r\n";
      },
      async (port) => {
        const r = client(port);
        const at = `(redis://127.0.0.1:${port})`;
        await expect(r.set("a", 1)).rejects.toThrow(`ERR no ${at}`);
        await expect(r.pipelined((p) => p.set("a", 1))).rejects.toThrow(`ERR no ${at}`);
        await expect(r.multi((m) => m.set("a", 1))).rejects.toThrow(`ERR no ${at}`);
        const [reply] = await r.pipelined({ exception: false }, (p) => p.set("a", 1));
        expect((reply as Error).message).toBe(`ERR no ${at}`);
        await expect(r.get("a")).rejects.toThrow(`Waited 0.2 seconds ${at}`);
        await expect(r.call("quit")).rejects.toThrow(at);
      },
    );
    await expect(client(1).ping()).rejects.toThrow("(redis://127.0.0.1:1)");
  });

  it("connects with the prelude alone and warns once when HELLO is unknown", async () => {
    const commands: string[] = [];
    const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    onTestFinished(() => write.mockRestore());
    await serve(
      ([name]) => {
        commands.push(name.toLowerCase());
        return name.toLowerCase() === "ping" ? "+PONG\r\n" : "-ERR unknown command 'HELLO'\r\n";
      },
      async (port) => {
        const redis = new Redis({ host: "127.0.0.1", port, timeout: 0.2 });
        clients.push(redis);
        expect(await redis.ping()).toBe("PONG");
      },
    );
    expect(commands).toEqual(["hello", "ping"]);
    const lines = write.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(lines).toMatch(/^[^\n]*falling back to RESP2[^\n]*\n$/);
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
        await expect(subscribed).rejects.toBeInstanceOf(RedisClient.ProtocolError);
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
        let closer: Thread<Promise<void>> | null = null;
        const subscribed = r.subscribe(
          "a",
          block((on: Subscription) => {
            on.subscribe(() => {
              closer = new Thread(async () => {
                await rbFSleep(0.02);
                await r.close();
              });
            });
          }),
        );
        await expect(subscribed).rejects.toThrow(SubscriptionError);
        await expect(subscribed).rejects.toThrow("This client is closed");
        await closer!.join();
      },
    );
  });

  it("lets unsubscribe and close through a blocking subscribe within one slice", async () => {
    await serve(
      ([name]) =>
        name.toLowerCase() === "subscribe"
          ? "*3\r\n$9\r\nsubscribe\r\n$1\r\na\r\n:1\r\n"
          : "*3\r\n$11\r\nunsubscribe\r\n$1\r\na\r\n:0\r\n",
      async (port) => {
        for (const method of ["unsubscribe", "close"] as const) {
          const r = client(port);
          let subscribed!: () => void;
          const ready = new Promise<void>((resolve) => (subscribed = resolve));
          const loop = Promise.allSettled([
            r.subscribe(
              "a",
              block((on: Subscription) => on.subscribe(() => subscribed())),
            ),
          ]);
          await ready;
          await rbFSleep(0.12);
          const read = vi.spyOn(PubSub.prototype, "nextEvent");
          const started = performance.now();
          await r[method]();
          expect(performance.now() - started).toBeLessThan(200);
          const [result] = await loop;
          expect(performance.now() - started).toBeLessThan(200);
          expect(result.status).toBe(method === "close" ? "rejected" : "fulfilled");
          expect(read).toHaveBeenCalledTimes(method === "close" ? 0 : 1);
          read.mockRestore();
        }
      },
    );
  });

  it("reads a message arriving in two parts whole", async () => {
    await serve(
      (_command, session) => {
        session.write("*3\r\n$9\r\nsubscribe\r\n$1\r\na\r\n:1\r\n");
        session.write("*3\r\n$7\r\nmessage\r\n$1\r\na\r\n$5\r\nfi");
        setTimeout(
          () => session.write("rst\r\n*3\r\n$11\r\nunsubscribe\r\n$1\r\na\r\n:0\r\n"),
          150,
        );
        return null;
      },
      async (port) => {
        const received: unknown[] = [];
        await client(port).subscribe(
          "a",
          block((on: Subscription) => {
            on.message((_channel, message) => received.push(message));
          }),
        );
        expect(received).toEqual(["first"]);
      },
    );
  });

  it("keeps the caller's deadline across slices", async () => {
    await serve(
      () => "*3\r\n$9\r\nsubscribe\r\n$1\r\na\r\n:1\r\n",
      async (port) => {
        let started = 0;
        await client(port).subscribeWithTimeout(
          0.17,
          "a",
          block((on: Subscription) => on.subscribe(() => (started = performance.now()))),
        );
        const elapsed = performance.now() - started;
        expect(elapsed).toBeGreaterThanOrEqual(165);
        expect(elapsed).toBeLessThan(700);
      },
    );
  });

  it("answers the default driver from Redis::Connection.drivers", () => {
    expect(Redis.Connection.drivers()).toEqual([RedisClient.defaultDriver]);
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
});
