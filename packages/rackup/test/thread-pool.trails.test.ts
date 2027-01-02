import { afterEach, describe, expect, it } from "vitest";
import { connect } from "node:net";
import { Thread, rbFSleep } from "@blazetrails/ruby-compat/thread";
import type { RackApp } from "@blazetrails/rack";
import { Node } from "../lib/handler/node.js";
import { Rendezvous } from "./fixtures/rendezvous.js";

const app: RackApp = async () => [200, {}, [""]];
const turn = () => new Promise((resolve) => setTimeout(resolve, 20));
const poolThreads = () => Thread.list().filter((t) => /^trails tp \d/.test(t.name ?? ""));

async function run(app: RackApp, options: object): Promise<string> {
  const server = await Node.start(app, { Port: 0, Host: "127.0.0.1", ...options });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
}

afterEach(() => Node.shutdown());

describe("Node thread pool", () => {
  it("runs as many requests at once as the config file's threads allow", async () => {
    const url = await run(Rendezvous, {
      configFiles: [`${import.meta.dirname}/fixtures/threads.mjs`],
    });
    const bodies = await Promise.all(
      Array.from({ length: 20 }, async () => (await fetch(url)).text()),
    );
    expect(bodies).toEqual(Array(20).fill("met"));
  });

  it("takes Threads over the config file, as Puma's rack handler does", async () => {
    let running = 0;
    let most = 0;
    const url = await run(
      async () => {
        most = Math.max(most, (running += 1));
        await turn();
        running -= 1;
        return [200, {}, [""]];
      },
      { Threads: "1:2", configFiles: [`${import.meta.dirname}/fixtures/threads.mjs`] },
    );
    await Promise.all(Array.from({ length: 6 }, () => fetch(url)));
    expect(most).toBe(2);
  });

  it("trims idle threads down to the minimum, and never a busy one", async () => {
    const pool = new Node(app, { minThreads: 1, maxThreads: 3 }).threadPool;
    expect(pool.spawned).toBe(1);
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    for (let i = 0; i < 3; i++) pool.push(() => finished);
    expect(pool.spawned).toBe(3);
    pool.trim();
    expect(pool.trimRequested).toBe(0);

    finish();
    await turn();
    for (let i = 0; i < 5; i++) pool.trim();
    expect(pool.trimRequested).toBe(2);
    await turn();
    expect([pool.spawned, pool.waiting, pool.trimRequested]).toEqual([1, 1, 0]);

    let isRun = false;
    pool.push(async () => void (isRun = true));
    await turn();
    expect(isRun).toBe(true);
    await pool.shutdown(-1);
  });

  it("does the work queued behind a forced trim before the thread exits", async () => {
    const pool = new Node(app, { minThreads: 0, maxThreads: 1 }).threadPool;
    const done: number[] = [];
    pool.push(async () => void (await turn(), done.push(1)));
    pool.trim(true);
    pool.push(async () => void done.push(2));
    await turn();
    await turn();
    expect(done).toEqual([1, 2]);
    expect([pool.spawned, pool.trimRequested]).toEqual([0, 0]);
    await pool.shutdown(-1);
  });

  it("trims on a timer", async () => {
    const pool = new Node(app, { minThreads: 0, maxThreads: 3 }).threadPool;
    pool.push(turn as () => Promise<never>);
    pool.autoTrimBang(0.01);
    await expect.poll(() => pool.spawned).toBe(0);
    await pool.shutdown(-1);
  });

  it("finishes its backlog on shutdown, then refuses work", async () => {
    const pool = new Node(app, { minThreads: 0, maxThreads: 1 }).threadPool;
    const done: number[] = [];
    for (const i of [1, 2, 3]) pool.push(async () => void (await turn(), done.push(i)));
    await pool.shutdown(-1);
    expect(done).toEqual([1, 2, 3]);
    expect(pool.spawned).toBe(0);
    expect(() => pool.push(async () => {})).toThrow("Unable to add work while shutting down");
  });

  it("raises in the threads inside with_force_shutdown, then kills the rest", async () => {
    const node = new Node(app, { maxThreads: 3, poolShutdownGraceTime: 0.1 });
    const pool = node.threadPool;
    const ends: string[] = [];
    pool.push(async () => {
      await pool.withForceShutdown(() => rbFSleep()).catch((e: Error) => ends.push(e.message));
    });
    pool.push(() => new Promise(() => {}));
    pool.push(async () => {
      await rbFSleep(0.1);
      ends.push("finished");
    });
    const before = poolThreads().length;
    await pool.shutdown(0.2);
    expect(ends).toHaveLength(2);
    expect(ends[0]).toBe("finished");
    expect(pool.spawned).toBe(0);
    expect(poolThreads().length).toBe(before - 3);
  });

  it("answers 503 to a request that force_shutdown_after cuts off", async () => {
    let isCalled = false;
    const url = await run(
      async () => {
        isCalled = true;
        await rbFSleep();
        return [200, {}, [""]];
      },
      { forceShutdownAfter: 0.1 },
    );
    const res = fetch(url);
    await expect.poll(() => isCalled).toBe(true);
    await Node.shutdown();
    expect((await res).status).toBe(503);
  });

  it("replaces a pool thread that is killed while the server runs", async () => {
    let thread: Thread | null = null;
    const url = await run(
      async () => {
        if (thread !== null) return [200, {}, ["ok"]];
        thread = Thread.current();
        return new Promise(() => {});
      },
      { Threads: "1:1" },
    );
    const abandoned = new AbortController();
    const first = Promise.allSettled([fetch(url, { signal: abandoned.signal })]);
    await expect.poll(() => thread).not.toBe(null);
    const second = fetch(url, { signal: AbortSignal.timeout(5000) });
    await turn();
    thread!.kill();
    expect(await (await second).text()).toBe("ok");
    abandoned.abort();
    expect((await first)[0].status).toBe("rejected");
  });

  it("reports Puma's stats", async () => {
    const node = new Node(app, { minThreads: 1, maxThreads: 2 });
    for (let i = 0; i < 4; i++) node.threadPool.push(turn as () => Promise<never>);
    await Thread.pass();
    expect(node.stats()).toEqual({
      backlog: 2,
      running: 2,
      poolCapacity: 0,
      busyThreads: 4,
      ioThreads: 0,
      backlogMax: 3,
      maxThreads: 2,
      requestsCount: 0,
    });
    await node.threadPool.shutdown(-1);
    expect(node.stats()).toMatchObject({ backlog: 0, running: 0, backlogMax: 0 });
  });

  it("closes a client whose headers stop arriving, and keeps an idle one that was answered", async () => {
    const url = await run(app, { firstDataTimeout: 0.2 });
    const clients = ["", "GET /pl", "GET / HTTP/1.1\r\nHost: x\r\n\r\n"].map((sent) => {
      const client = connect(Number(new URL(url).port), "127.0.0.1").resume();
      client.write(sent);
      return client;
    });
    await rbFSleep(0.5);
    expect(clients.map((client) => client.destroyed)).toEqual([true, true, false]);
    clients[2].destroy();
  });

  it("stops timing a pipelined request once its body has arrived", async () => {
    const url = await run(
      async (env) => {
        if (env["PATH_INFO"] === "/1") await rbFSleep(0.6);
        return [200, {}, [env["PATH_INFO"] as string]];
      },
      { firstDataTimeout: 0.2 },
    );
    const client = connect(Number(new URL(url).port), "127.0.0.1");
    let received = "";
    client.on("data", (chunk) => (received += chunk.toString()));
    client.write(
      "GET /1 HTTP/1.1\r\nHost: x\r\n\r\n" +
        "POST /2 HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\nhi",
    );
    await expect.poll(() => received, { timeout: 3000 }).toMatch(/\/1HTTP\/1.1 200 .*\/2$/s);
    client.destroy();
  });

  it.each([false, true])(
    "gives up a stalled body pipelined behind a complete one (shutting down: %s)",
    async (isShuttingDown) => {
      const url = await run(async (env) => [200, {}, [env["PATH_INFO"] as string]], {
        firstDataTimeout: 0.3,
      });
      const client = connect(Number(new URL(url).port), "127.0.0.1");
      let received = "";
      let isClosed = false;
      client.on("data", (chunk) => (received += chunk.toString()));
      client.on("close", () => (isClosed = true));
      client.write(
        "POST /1 HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\nhi" +
          "POST /2 HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\nhi",
      );
      await rbFSleep(0.05);
      const stopped = isShuttingDown ? Node.shutdown() : null;
      try {
        await expect.poll(() => isClosed, { timeout: 2000 }).toBe(true);
        expect(received).toMatch(/\/1HTTP\/1.1 408 Request Timeout\r\n/);
      } finally {
        client.destroy();
        await stopped;
      }
    },
  );

  it.each([
    ["a download the client is slow to read", ["/big"], 20_000_000, 800],
    ["a slow app and a download", ["/slow", "/big"], 300_000, 0],
    ["a download read just before the timeout", ["/big"], 20_000_000, 380],
  ] as const)(
    "answers a pipelined upload that waited behind %s",
    async (_, paths, size, readAfter) => {
      const url = await run(
        async (env) => {
          if (env["PATH_INFO"] === "/slow") await rbFSleep(1);
          return [200, {}, [env["PATH_INFO"] === "/big" ? "x".repeat(size) : "ok"]];
        },
        { firstDataTimeout: 0.3 },
      );
      const client = connect(Number(new URL(url).port), "127.0.0.1").pause();
      let tail = "";
      let answers = 0;
      client.on("data", (chunk) => {
        tail = (tail + chunk.toString("latin1")).slice(-chunk.length - 20);
        answers += tail.split("HTTP/1.1 200").length - 1;
        tail = tail.slice(-11);
      });
      client.write(paths.map((path) => `GET ${path} HTTP/1.1\r\nHost: x\r\n\r\n`).join(""));
      setTimeout(() => client.resume(), readAfter);
      await rbFSleep(0.1);
      client.write("POST /upload HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\n");
      await rbFSleep(0.05);
      client.write("hello");
      try {
        await expect.poll(() => answers, { timeout: 4000 }).toBe(paths.length + 1);
      } finally {
        client.destroy();
      }
    },
    10_000,
  );

  it("gives up a request whose body stops arriving, and answers one that goes on", async () => {
    const url = await run(async (env) => [200, {}, [env["PATH_INFO"] as string]], {
      firstDataTimeout: 0.3,
    });
    const received = ["", ""];
    const clients = ["/stalled", "/slow"].map((path, i) => {
      const client = connect(Number(new URL(url).port), "127.0.0.1");
      client.on("data", (chunk) => (received[i] += chunk.toString()));
      client.write(`POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Length: 4\r\n\r\na`);
      return client;
    });
    for (const byte of ["b", "c", "d"]) {
      await rbFSleep(0.2);
      clients[1].write(byte);
    }
    await expect.poll(() => received[1]).toMatch(/^HTTP\/1.1 200 .*\/slow/s);
    expect(received[0]).toMatch(/^HTTP\/1.1 408 Request Timeout\r\n/);
    expect(clients[0].destroyed).toBe(true);
    clients[1].destroy();
  });

  it.each(["1:2:3", "5", "0:0"])("raises for Threads=%s, as Puma does", async (Threads) => {
    await expect(Node.run(app, { Port: 0, Host: "127.0.0.1", Threads })).rejects.toThrow();
  });

  it("lists Threads among its options", () => {
    expect(Node.validOptions()["Threads=MIN:MAX"]).toBe("min:max threads to use (default 0:5)");
  });

  it.each(["destroy", "resetAndDestroy"] as const)(
    "gives up an upgrade whose client left while it was queued (%s)",
    async (leave) => {
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => (finish = resolve));
      const url = await run(
        async (env) => {
          if (env["PATH_INFO"] === "/slow") await finished;
          return [200, {}, ["ok"]];
        },
        { Threads: "1:1" },
      );
      const slow = fetch(`${url}slow`);
      await turn();
      const client = connect(Number(new URL(url).port), "127.0.0.1");
      client.on("error", () => {});
      client.write(
        "GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: x\r\nContent-Length: 5\r\n\r\nhe",
      );
      await turn();
      client[leave]();
      await turn();
      finish();
      expect(await (await slow).text()).toBe("ok");
      expect(await (await fetch(url, { signal: AbortSignal.timeout(2000) })).text()).toBe("ok");
    },
  );

  it("is shut down with the server, once the work of a client that left is done", async () => {
    const before = poolThreads().length;
    let isDone = false;
    const url = await run(
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        isDone = true;
        return [200, {}, [""]];
      },
      { minThreads: 2, maxThreads: 4 },
    );
    expect(poolThreads().length).toBe(before + 2);
    await fetch(url, { signal: AbortSignal.timeout(50) }).catch(() => null);
    expect(isDone).toBe(false);
    await Node.shutdown();
    expect(isDone).toBe(true);
    await turn();
    expect(poolThreads().length).toBe(before);
  });
});
