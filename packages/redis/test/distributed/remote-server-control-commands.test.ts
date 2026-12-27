import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Distributed } from "../helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestDistributedRemoteServerControlCommands", () => {
  const t = new Distributed();
  const r = () => t.r;
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());
  it("info", async () => {
    const keys = [
      "redis_version",
      "uptime_in_seconds",
      "uptime_in_days",
      "connected_clients",
      "used_memory",
      "total_connections_received",
      "total_commands_processed",
    ];

    const infos = (await r().info()) as Record<string, string>[];

    for (const info of infos) {
      for (const k of keys) {
        const msg = `expected #info to include ${k}`;
        expect(Object.keys(info).includes(k), msg).toBeTruthy();
      }
    }
  });

  it("info with multiple sections", () =>
    t.targetVersion("7.0.0", async () => {
      for (const info of (await r().info("server", "clients")) as Record<string, string>[]) {
        expect(Object.hasOwn(info, "redis_version")).toBeTruthy();
        expect(Object.hasOwn(info, "connected_clients")).toBeTruthy();
        expect(!Object.hasOwn(info, "used_memory")).toBeTruthy();
      }
    }));

  it("info commandstats", async () => {
    for (const n of r().nodes) {
      await n.config("resetstat");
      await n.get("foo");
      await n.get("bar");
    }

    for (const info of (await r().info("commandstats")) as Record<
      string,
      Record<string, string>
    >[]) {
      expect(info["get"]["calls"]).toBe("2");
    }
  });

  it("waitaof", () =>
    t.targetVersion("7.2.0", async () => {
      await r().set("foo", "bar");

      const results = await r().waitaof(0, 0, 0);

      expect(results.length).toEqual(r().nodes.length);
      for (const [local, replicas] of results as [number, number][]) {
        expect(local).toBe(0);
        expect(replicas).toBeTypeOf("number");
      }
    }));

  it("monitor", async () => {
    let ex: unknown = null;
    try {
      r().monitor();
    } catch (error) {
      ex = error;
    } finally {
      expect(ex instanceof NotImplementedError).toBeTruthy();
    }
  });

  it("hotkeys commands are not supported", async () => {
    await expect(async () => {
      await r().hotkeysStart({ metrics: "cpu" });
    }).rejects.toThrow(NotImplementedError);
    await expect(async () => {
      await r().hotkeysGet();
    }).rejects.toThrow(NotImplementedError);
    await expect(async () => {
      await r().hotkeysStop();
    }).rejects.toThrow(NotImplementedError);
    await expect(async () => {
      await r().hotkeysReset();
    }).rejects.toThrow(NotImplementedError);
  });

  it("echo", async () => {
    expect(await r().echo("foo bar baz\n")).toEqual(["foo bar baz\n"]);
  });

  it("time", async () => {
    for (const rv of (await r().time()) as [number, number][]) {
      const redisUsec = rv[0] * 1_000_000 + rv[1];
      const rubyUsec = Date.now() * 1000;

      expect(Math.abs(rubyUsec - redisUsec) < 500_000).toBeTruthy();
    }
  });
});
