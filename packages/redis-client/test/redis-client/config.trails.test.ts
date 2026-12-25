import { Config, RedisClient, SentinelConfig } from "@blazetrails/redis-client";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";

const sentinels = [{ host: "127.0.0.1", port: 26379 }];

describe("Config keywords", () => {
  it("raises for a keyword neither the config nor Common takes", () => {
    expect(() => new Config({ bogus: 1 } as never)).toThrow(ArgumentError);
    expect(() => new Config({ bogus: 1 } as never)).toThrow("unknown keyword: :bogus");
    expect(() => new RedisClient({ bogus: 1, other: 2 } as never)).toThrow(
      "unknown keywords: :bogus, :other",
    );
    expect(() => new SentinelConfig({ name: "cache", sentinels, bogus: 1 } as never)).toThrow(
      "unknown keyword: :bogus",
    );
  });

  it("raises for the options a sentinel config has no use for", () => {
    for (const option of ["path", "host", "port"]) {
      const build = () => new SentinelConfig({ name: "cache", sentinels, [option]: 1 });
      expect(build).toThrow(`unknown keyword: :${option}`);
    }
  });

  it("hands a client's own keywords to its config", () => {
    const config = new Config({ readTimeout: 3 });
    const client = config.newClient({ readTimeout: 4 });
    expect([config.readTimeout, client.readTimeout]).toEqual([3, 4]);
  });
});

describe("Config coercions", () => {
  it("reads db as an Integer", () => {
    expect(new Config({ db: "3" as never }).db).toBe(3);
    expect(() => new Config({ db: "x" as never })).toThrow('db: must be an Integer, got: "x"');
  });

  it("takes no protocol but 2 and 3, and no driver it does not know", () => {
    expect(() => new Config({ protocol: 4 })).toThrow(
      "Unknown protocol version 4, expected 2 or 3",
    );
    expect(() => new Config({ driver: "hiredis" })).toThrow(
      "Unknown driver :hiredis, expected one of: `[:ruby]`",
    );
  });

  it("retries as often as reconnect_attempts says, waiting as long as it lists", () => {
    const pauses = (reconnectAttempts: number | number[] | false) => {
      const config = new Config({ reconnectAttempts });
      return [0, 1, 2].map((attempt) => config.isRetriable(attempt) ?? null);
    };
    expect(pauses(2)).toEqual([0, 0, null]);
    expect(pauses([0.1, 0.5])).toEqual([0.1, 0.5, null]);
    expect(pauses(false)).toEqual([false, false, false]);
  });
});

describe("Config urls", () => {
  const config = (url: string, options = {}) => new Config({ url, ...options });

  it("reads each part of a url as URLConfig does", () => {
    expect(config("unix:///url.sock", { path: "/option.sock" }).path).toBe("/option.sock");
    expect(config("unix:///redis.sock?db=3").db).toBe(3);
    expect(config("redis://localhost?db=3").db).toBe(3);
    expect(config("unix://run/redis.sock").path).toBe("run/redis.sock");
    expect(config("/run/redis.sock").path).toBe("/run/redis.sock");
    const { username, password } = config("redis://secret@localhost");
    expect([username, password]).toEqual(["default", "secret"]);
  });
});
