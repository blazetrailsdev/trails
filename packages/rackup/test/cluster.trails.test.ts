import { describe, expect, it } from "vitest";
import { createServer } from "node:net";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Process, rbFSleep, setEnv } from "@blazetrails/ruby-compat";
import { Cluster } from "../lib/cluster.js";
import { Plugin, type Launcher } from "../lib/plugin.js";

const entry = `${import.meta.dirname}/fixtures/cluster-worker.mjs`;

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function servingPids(port: number, requests = 40): Promise<Set<string>> {
  const pids = new Set<string>();
  for (let i = 0; i < requests; i++) {
    const res = await fetch(`http://127.0.0.1:${port}/`, { headers: { connection: "close" } });
    pids.add(await res.text());
  }
  return pids;
}

async function until(check: () => boolean): Promise<void> {
  while (!check()) await new Promise((resolve) => setTimeout(resolve, 20));
}

function livePids(cluster: Cluster): number[] {
  return cluster.workers.map((worker) => worker.pid!);
}

describe("Cluster", () => {
  it("forks workers on one socket, re-forks an exited one, restarts on USR1 and USR2, and drains on TERM", async () => {
    const port = await freePort();
    setEnv("PORT", String(port));
    const pidfile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cluster-")), "server.pid");
    const cluster = new Cluster(entry, { workers: 2, pidfile });
    const running = cluster.run();
    await until(() => cluster.workers.length === 2);
    await Promise.all(cluster.workers.map((worker) => worker.listening));

    expect(fs.readFileSync(pidfile, "utf8")).toEqual(String(Process.pid));
    const first = livePids(cluster);
    expect(await servingPids(port)).toEqual(new Set(first.map(String)));

    Process.kill("KILL", first[0]);
    await until(() => cluster.workers[0].pid !== first[0]);
    await cluster.workers[0].listening;
    expect(livePids(cluster)[1]).toEqual(first[1]);

    const beforePhased = livePids(cluster);
    await cluster.phasedRestart();
    expect(livePids(cluster).some((pid) => beforePhased.includes(pid))).toBe(false);
    expect(await servingPids(port)).toEqual(new Set(livePids(cluster).map(String)));

    const beforeRestart = livePids(cluster);
    await cluster.restart();
    expect(livePids(cluster)).toHaveLength(2);
    expect(livePids(cluster).some((pid) => beforeRestart.includes(pid))).toBe(false);

    await cluster.stop();
    await running;
    expect(cluster.workers).toHaveLength(0);
    expect(fs.existsSync(pidfile)).toBe(false);
  }, 30000);

  it("reboots plugins on USR2 as Puma's exec does", async () => {
    const log: string[] = [];
    const ticks: number[] = [];
    class Counting extends Plugin {
      override start(launcher: Launcher): void {
        log.push("start");
        const generation = ticks.push(0) - 1;
        this.inBackground(async () => {
          for (;;) {
            await rbFSleep(0.01);
            ticks[generation] += 1;
          }
        });
        launcher.events.afterBooted(() => log.push("booted"));
        launcher.events.beforeRestart(() => log.push("restart"));
        launcher.events.afterStopped(() => log.push("stopped"));
      }
    }
    Plugin.create("counting", Counting);
    setEnv("PORT", String(await freePort()));
    const cluster = new Cluster(entry, { workers: 1, plugins: ["counting"] });
    const running = cluster.run();
    await until(() => log.includes("booted"));

    await cluster.restart();
    await until(() => log.filter((entry) => entry === "booted").length === 2);
    expect(log).toEqual(["start", "booted", "restart", "stopped", "start", "booted"]);
    const firstTicks = ticks[0];
    await rbFSleep(0.1);
    expect(ticks[0]).toEqual(firstTicks);
    expect(ticks[1]).toBeGreaterThan(0);

    await cluster.stop();
    await running;
    expect(log.at(-1)).toEqual("stopped");
    expect(log.filter((entry) => entry === "stopped")).toHaveLength(2);
    const lastTicks = ticks[1];
    await rbFSleep(0.1);
    expect(ticks[1]).toEqual(lastTicks);
  }, 30000);

  it("re-reads the config file on USR2 as Puma's exec does", async () => {
    setEnv("PORT", String(await freePort()));
    const config = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cluster-")), "puma.mjs");
    fs.writeFileSync(config, "export default function () { this.workers(1); }\n");
    const cluster = new Cluster(entry, { workers: 1, configFiles: [config] });
    const running = cluster.run();
    await until(() => cluster.workers.length === 1);
    await cluster.workers[0].listening;

    fs.writeFileSync(config, "export default function () { this.workers(2); }\n");
    await cluster.restart();
    expect(cluster.workers).toHaveLength(2);
    expect(cluster.options.workers).toBe(2);

    await cluster.stop();
    await running;
  }, 30000);

  it("worker timeout", async () => {
    const port = await freePort();
    setEnv("PORT", String(port));
    const cluster = new Cluster(entry, { workers: 1, workerCheckInterval: 0.2, workerTimeout: 1 });
    const running = cluster.run();
    await until(() => cluster.workers.length === 1);
    await cluster.workers[0].listening;
    const hung = cluster.workers[0].pid;

    await rbFSleep(1.5);
    expect(cluster.workers[0].pid).toEqual(hung);

    await fetch(`http://127.0.0.1:${port}/block`, { signal: AbortSignal.timeout(500) }).catch(
      () => null,
    );
    await until(() => cluster.workers[0].pid !== hung);
    await cluster.workers[0].listening;
    expect(await servingPids(port, 3)).toEqual(new Set([String(cluster.workers[0].pid)]));

    await cluster.stop();
    await running;
  }, 30000);

  it("worker boot timeout", async () => {
    setEnv("PORT", String(await freePort()));
    setEnv("CLUSTER_WORKER_NEVER_LISTENS", "1");
    try {
      const cluster = new Cluster(entry, {
        workers: 1,
        workerCheckInterval: 0.2,
        workerBootTimeout: 0.5,
      });
      const running = cluster.run();
      await until(() => cluster.workers.length === 1);
      const first = cluster.workers[0].pid;
      await until(() => cluster.workers[0].pid !== first);
      expect(cluster.workers[0].pid).not.toEqual(first);
      await cluster.stop();
      await running;
    } finally {
      setEnv("CLUSTER_WORKER_NEVER_LISTENS", undefined);
    }
  }, 30000);

  it("replaces a worker that exits before listening", async () => {
    setEnv("PORT", String(await freePort()));
    const crashed = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cluster-")), "crashed");
    setEnv("CLUSTER_WORKER_CRASHES_ONCE", crashed);
    let booted = 0;
    class CountsBoots extends Plugin {
      override start(launcher: Launcher): void {
        launcher.events.afterBooted(() => (booted += 1));
      }
    }
    Plugin.create("counts_boots", CountsBoots);
    try {
      const cluster = new Cluster(entry, { workers: 1, plugins: ["counts_boots"] });
      const running = cluster.run();
      await until(() => cluster.workers.length === 1);
      const first = cluster.workers[0].pid;
      await until(() => cluster.workers[0].pid !== first);
      expect(await cluster.workers[0].listening).toBe(true);
      await until(() => booted === 1);

      const old = cluster.workers[0].pid;
      fs.rmSync(crashed);
      await cluster.phasedRestart();
      await until(() => cluster.workers[0].pid === old);
      await rbFSleep(0.1);
      expect(livePids(cluster)).toEqual([old]);

      await cluster.stop();
      await running;
    } finally {
      setEnv("CLUSTER_WORKER_CRASHES_ONCE", undefined);
    }
  }, 30000);

  it("hears and stops the worker a phased restart is still replacing", async () => {
    setEnv("PORT", String(await freePort()));
    try {
      const cluster = new Cluster(entry, { workers: 1, workerCheckInterval: 0.2 });
      const running = cluster.run();
      await until(() => cluster.workers.length === 1);
      const old = cluster.workers[0];
      await old.listening;
      setEnv("CLUSTER_WORKER_NEVER_LISTENS", "1");
      const restarting = cluster.phasedRestart();
      await until(() => cluster.workers[0] !== old);
      const checkin = old.lastCheckin;
      await until(() => old.lastCheckin > checkin);

      await cluster.stop();
      await running;
      await restarting;
      expect(() => Process.kill(0, old.pid!)).toThrow();
    } finally {
      setEnv("CLUSTER_WORKER_NEVER_LISTENS", undefined);
    }
  }, 10000);

  it.each(["phasedRestart", "restart"] as const)(
    "waits on stop for the request of a worker %s is stopping",
    async (restart) => {
      const port = await freePort();
      const slow = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cluster-")), "slow");
      setEnv("PORT", String(port));
      setEnv("CLUSTER_WORKER_SLOW", slow);
      try {
        const cluster = new Cluster(entry, { workers: 1 });
        const running = cluster.run();
        await until(() => cluster.workers.length === 1);
        const old = cluster.workers[0];
        await old.listening;
        const response = fetch(`http://127.0.0.1:${port}/slow`).then(
          (res) => res.text(),
          (error: unknown) => String(error),
        );
        await until(() => fs.existsSync(slow));
        const restarting = cluster[restart]();
        await until(() => old.isTerm());

        await cluster.stop();
        await running;
        expect(old.hasExited).toBe(true);
        expect(await response).toBe(String(old.pid));
        await restarting;
      } finally {
        setEnv("CLUSTER_WORKER_SLOW", undefined);
      }
    },
    15000,
  );

  it.each(["phasedRestart", "restart", "stop"] as const)(
    "kills a worker that traps TERM once worker_shutdown_timeout has passed on %s",
    async (stops) => {
      const port = await freePort();
      setEnv("PORT", String(port));
      const cluster = new Cluster(entry, { workers: 1, workerShutdownTimeout: 1 });
      const running = cluster.run();
      await until(() => cluster.workers.length === 1);
      const old = cluster.workers[0];
      await old.listening;
      await (await fetch(`http://127.0.0.1:${port}/trap`)).text();

      const start = performance.now();
      await cluster[stops]();
      expect(performance.now() - start).toBeGreaterThan(1000);
      expect([old.hasExited, old.signal]).toEqual([true, "KILL"]);

      await cluster.stop();
      await running;
    },
    15000,
  );

  it("puma stats clustered", async () => {
    const port = await freePort();
    setEnv("PORT", String(port));
    const cluster = new Cluster(entry, {
      workers: 1,
      workerCheckInterval: 0.2,
    });
    const running = cluster.run();
    await until(() => cluster.workers.length === 1);
    await cluster.workers[0].listening;
    await servingPids(port, 3);
    await until(() => cluster.workers[0].lastStatus["requestsCount"] === 3);

    const iso8601 = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(cluster.stats()).toEqual({
      startedAt: iso8601,
      workers: 1,
      phase: 0,
      bootedWorkers: 1,
      oldWorkers: 0,
      workerStatus: [
        {
          startedAt: iso8601,
          pid: cluster.workers[0].pid,
          index: 0,
          phase: 0,
          booted: true,
          lastCheckin: iso8601,
          lastStatus: {
            backlog: 0,
            running: 1,
            poolCapacity: 5,
            busyThreads: 0,
            ioThreads: 0,
            backlogMax: expect.any(Number),
            maxThreads: 5,
            requestsCount: 3,
          },
        },
      ],
      versions: {
        rackup: expect.any(String),
        ruby: { engine: "ruby", version: expect.any(String), patchlevel: expect.any(Number) },
      },
    });

    await cluster.phasedRestart();
    expect(cluster.stats()).toMatchObject({
      phase: 1,
      oldWorkers: 0,
      workerStatus: [{ phase: 1 }],
    });

    await cluster.stop();
    await running;
  }, 30000);

  it("worker check interval", async () => {
    setEnv("PORT", String(await freePort()));
    const cluster = new Cluster(entry, { workers: 1, workerCheckInterval: 0.2 });
    const running = cluster.run();
    await until(() => cluster.workers.length === 1);
    await cluster.workers[0].listening;
    const checkin1 = cluster.workers[0].lastCheckin;
    await rbFSleep(0.5);
    const checkin2 = cluster.workers[0].lastCheckin;
    expect(checkin2).toBeGreaterThan(checkin1);

    await cluster.stop();
    await running;
  }, 30000);

  it("stops background threads before the before_restart hooks run", async () => {
    let ticks = 0;
    let moved: boolean | null = null;
    class Watchdog extends Plugin {
      override start(launcher: Launcher): void {
        this.inBackground(async () => {
          for (;;) {
            await rbFSleep(0.01);
            ticks += 1;
          }
        });
        launcher.events.beforeRestart(async () => {
          if (moved != null) return;
          const snapshot = ticks;
          await rbFSleep(0.05);
          moved = ticks !== snapshot;
        });
      }
    }
    Plugin.create("watchdog", Watchdog);
    setEnv("PORT", String(await freePort()));
    const cluster = new Cluster(entry, { workers: 1, plugins: ["watchdog"] });
    const running = cluster.run();
    await until(() => ticks > 0);

    await cluster.restart();
    expect(moved).toBe(false);

    await cluster.stop();
    await running;
  }, 30000);

  it("finishes a restart requested from a background thread", async () => {
    const log: string[] = [];
    class SelfRestarting extends Plugin {
      override start(launcher: Launcher): void {
        if (log.includes("booted")) return;
        this.inBackground(async () => {
          await until(() => log.includes("booted"));
          await launcher.restart();
        });
        launcher.events.afterBooted(() => log.push("booted"));
        launcher.events.beforeRestart(async () => {
          await rbFSleep(0.05);
          log.push("restart");
        });
      }
    }
    Plugin.create("self_restarting", SelfRestarting);
    setEnv("PORT", String(await freePort()));
    const cluster = new Cluster(entry, { workers: 1, plugins: ["self_restarting"] });
    const running = cluster.run();
    await until(() => log.includes("restart"));
    await until(() => cluster.workers.length === 1);
    await cluster.workers[0].listening;
    expect(log).toEqual(["booted", "restart"]);

    await cluster.stop();
    await running;
  }, 30000);

  it("abandons a restart stopped during the before_restart hooks", async () => {
    let booted = 0;
    class StopsOnRestart extends Plugin {
      override start(launcher: Launcher): void {
        launcher.events.afterBooted(() => (booted += 1));
        launcher.events.beforeRestart(() => cluster.stop());
      }
    }
    Plugin.create("stops_on_restart", StopsOnRestart);
    setEnv("PORT", String(await freePort()));
    const cluster = new Cluster(entry, { workers: 1, plugins: ["stops_on_restart"] });
    const running = cluster.run();
    await until(() => booted === 1);

    await cluster.restart();
    await running;
    expect(cluster.workers).toHaveLength(0);
    expect(booted).toEqual(1);
  }, 30000);
});
