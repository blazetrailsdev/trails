import { Distributed } from "@blazetrails/redis";
import { SentinelConfig } from "@blazetrails/redis-client";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { describe, expect, it, vi } from "vitest";
import { PROTOCOL } from "../helper.js";
import { RedisMock } from "../support/redis-mock.js";

describe.runIf(process.env.REDIS_URL)("SentinelConfig", () => {
  const withSentinel = async (peers: unknown[], block: (config: SentinelConfig) => unknown) => {
    const commands: string[] = [];
    const sentinel = (command: string) => {
      commands.push(command);
      return command === "sentinels" ? peers : ["10.0.0.1", "7000"];
    };
    await RedisMock.start({ sentinel }, {}, (port) =>
      block(
        new SentinelConfig({
          name: "master1",
          protocol: PROTOCOL,
          sentinels: [{ host: "127.0.0.1", port }],
        }),
      ),
    );
    return commands;
  };

  it("resolves once for concurrent callers", async () => {
    const commands = await withSentinel([], async (config) => {
      const [a, b] = await Promise.all([config.resolve(), config.resolve()]);
      expect(a).toBe(b);
    });
    expect(commands).toEqual(["get-master-addr-by-name", "sentinels"]);
  });

  it("reports the resolved master until it is reset", async () => {
    await withSentinel([], async (config) => {
      expect(config.isResolved()).toBe(false);
      expect(() => config.host).toThrow(globalThis.TypeError);
      expect(() => config.port).toThrow(globalThis.TypeError);
      await config.resolve();
      expect([config.isResolved(), config.host, config.port]).toEqual([true, "10.0.0.1", 7000]);
      await config.reset();
      expect(config.isResolved()).toBe(false);
      expect(() => config.host).toThrow(globalThis.TypeError);
    });
  });

  it("hashes the resolved master of each Distributed node", async () => {
    const sentinel = (command: string, name: string) =>
      command === "sentinels" ? [] : ["10.0.0.1", name === "master1" ? "7000" : "7001"];
    await RedisMock.start({ sentinel }, { concurrent: true }, async (port) => {
      const options = { protocol: PROTOCOL, sentinels: [{ host: "127.0.0.1", port }] };
      const distributed = await Distributed.new(["redis://master1", "redis://master2"], options);
      const resolved = await Distributed.new(["redis://10.0.0.1:7000", "redis://10.0.0.1:7001"]);

      expect(distributed.nodes.map((node) => node.id)).toEqual([
        "redis://10.0.0.1:7000",
        "redis://10.0.0.1:7001",
      ]);
      expect(distributed.ring.sortedKeys).toEqual(resolved.ring.sortedKeys);
    });
  });

  it("adds a node with an id of its own without resolving it", async () => {
    const commands = await withSentinel([], async (config) => {
      const [{ host, port }] = config.sentinels;
      const node = { name: "master1", id: "node", sentinels: [{ host: host!, port: port! }] };
      const distributed = Distributed.new([node]);
      expect(distributed).toBeInstanceOf(Distributed);
      expect((distributed as Distributed).ring.nodes[0].id).toBe("node");
    });
    expect(commands).toEqual([]);
  });

  it("connects when a concurrent reset lands before the address is read", async () => {
    let address: string[] = [];
    const sentinel = (command: string) => (command === "sentinels" ? [] : address);
    await RedisMock.start(
      { sentinel, role: () => ["master"], ping: () => "+PONG" },
      { concurrent: true },
      async (port) => {
        address = ["127.0.0.1", String(port)];
        const config = new SentinelConfig({
          name: "master1",
          protocol: PROTOCOL,
          reconnectAttempts: 0,
          sentinels: [{ host: "127.0.0.1", port }],
        });
        const client = config.newClient();
        const { get } = Object.getOwnPropertyDescriptor(SentinelConfig.prototype, "serverKey")!;
        const resets: Promise<void>[] = [];
        vi.spyOn(config, "serverKey", "get").mockImplementation(() => {
          const serverKey = get!.call(config) as Promise<readonly unknown[]>;
          if (resets.length === 0) resets.push(config.reset());
          return serverKey;
        });
        expect(await client.callV(["ping"])).toBe("PONG");
        expect(resets).toHaveLength(1);
        await resets[0];
        client.close();
      },
    );
  });

  it("resolves again to revalidate a connection after a reset", async () => {
    let address: string[] = [];
    const resolutions: string[] = [];
    const sentinel = (command: string) => {
      if (command === "sentinels") return [];
      resolutions.push(command);
      return address;
    };
    await RedisMock.start(
      { sentinel, role: () => ["master"] },
      { concurrent: true },
      async (port) => {
        address = ["127.0.0.1", String(port)];
        const config = new SentinelConfig({
          name: "master1",
          protocol: PROTOCOL,
          sentinels: [{ host: "127.0.0.1", port }],
        });
        const client = config.newClient();
        await client.callV(["ping"]);
        expect(resolutions).toHaveLength(1);

        await config.reset();
        expect(await client.isConnected()).toBe(true);
        expect(resolutions).toHaveLength(2);

        address = ["127.0.0.1", "1"];
        await config.reset();
        expect(await client.isConnected()).toBe(false);
      },
    );
  });

  it("raises KeyError for a sentinel without an address", async () => {
    await withSentinel([{ port: "26381" }], async (config) => {
      await expect(config.resolve()).rejects.toThrow(KeyError);
      expect(config.sentinels).toHaveLength(1);
      await expect(config.newClient().callV(["ping"])).rejects.toThrow(KeyError);
    });
  });
});
