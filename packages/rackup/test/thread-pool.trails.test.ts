import { afterEach, describe, expect, it } from "vitest";
import { connect } from "node:net";
import { Thread } from "@blazetrails/ruby-compat/thread";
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
    await pool.shutdown();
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
    await pool.shutdown();
  });

  it("trims on a timer", async () => {
    const pool = new Node(app, { minThreads: 0, maxThreads: 3 }).threadPool;
    pool.push(turn as () => Promise<never>);
    pool.autoTrim(0.01);
    await expect.poll(() => pool.spawned).toBe(0);
    await pool.shutdown();
  });

  it("finishes its backlog on shutdown, then refuses work", async () => {
    const pool = new Node(app, { minThreads: 0, maxThreads: 1 }).threadPool;
    const done: number[] = [];
    for (const i of [1, 2, 3]) pool.push(async () => void (await turn(), done.push(i)));
    await pool.shutdown();
    expect(done).toEqual([1, 2, 3]);
    expect(pool.spawned).toBe(0);
    expect(() => pool.push(async () => {})).toThrow("Unable to add work while shutting down");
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
