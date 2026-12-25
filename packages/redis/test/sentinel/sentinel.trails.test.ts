import { SentinelConfig } from "@blazetrails/redis-client";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { describe, expect, it } from "vitest";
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
      expect([config.isResolved(), config.host]).toEqual([false, "master1"]);
      await config.resolve();
      expect([config.isResolved(), config.host, config.port]).toEqual([true, "10.0.0.1", 7000]);
      await config.reset();
      expect([config.isResolved(), config.host]).toEqual([false, "master1"]);
    });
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
