import { Redis } from "@blazetrails/redis";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("TestUrlParam", () => {
  const opened: Redis[] = [];
  const build = (...args: ConstructorParameters<typeof Redis>) => {
    const redis = new Redis(...args);
    opened.push(redis);
    return redis;
  };

  beforeEach(() => {
    vi.stubEnv("REDIS_URL", undefined);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    for (const redis of opened.splice(0)) await redis.close();
  });

  it("url defaults to localhost", () => {
    const redis = build();

    expect(redis._client.host).toBe("localhost");
    expect(redis._client.port).toBe(6379);
    expect(redis._client.db).toBe(0);
    expect(redis._client.password).toBeNull();
  });

  it("allows to pass in a url", () => {
    const redis = build({ url: "redis://:secr3t@foo.com:999/2" });

    expect(redis._client.host).toBe("foo.com");
    expect(redis._client.port).toBe(999);
    expect(redis._client.db).toBe(2);
    expect(redis._client.password).toBe("secr3t");
  });

  it("unescape password from url", () => {
    const redis = build({ url: "redis://:secr3t%3A@foo.com:999/2" });

    expect(redis._client.password).toBe("secr3t:");
  });

  it("does not unescape password when explicitly passed", () => {
    const redis = build({ url: "redis://:secr3t%3A@foo.com:999/2", password: "secr3t%3A" });

    expect(redis._client.password).toBe("secr3t%3A");
  });

  it("override url if path option is passed", () => {
    const redis = build({ url: "redis://:secr3t@foo.com/2", path: "/tmp/redis.sock" });

    expect(redis._client.path).toBe("/tmp/redis.sock");
    expect(redis._client.host).toBeNull();
    expect(redis._client.port).toBeNull();
  });

  it("overrides url if another connection option is passed", () => {
    const redis = build({ url: "redis://:secr3t@foo.com:999/2", port: 1000 });

    expect(redis._client.host).toBe("foo.com");
    expect(redis._client.port).toBe(1000);
    expect(redis._client.db).toBe(2);
    expect(redis._client.password).toBe("secr3t");
  });

  it("does not overrides url if a nil option is passed", () => {
    const redis = build({ url: "redis://:secr3t@foo.com:999/2", port: null as never });

    expect(redis._client.host).toBe("foo.com");
    expect(redis._client.port).toBe(999);
    expect(redis._client.db).toBe(2);
    expect(redis._client.password).toBe("secr3t");
  });

  it("does not modify the passed options", () => {
    const options = { url: "redis://:secr3t@foo.com:999/2" };

    build(options);

    expect(rbEqual(options, { url: "redis://:secr3t@foo.com:999/2" })).toBeTruthy();
  });

  it("uses redis url over default if available", () => {
    vi.stubEnv("REDIS_URL", "redis://:secr3t@foo.com:999/2");

    const redis = build();

    expect(redis._client.host).toBe("foo.com");
    expect(redis._client.port).toBe(999);
    expect(redis._client.db).toBe(2);
    expect(redis._client.password).toBe("secr3t");

    vi.unstubAllEnvs();
  });

  it("defaults to localhost", () => {
    const redis = build({ url: "redis://" });

    expect(redis._client.host).toBe("localhost");
  });

  it("ipv6 url", () => {
    const redis = build({ url: "redis://[::1]" });

    expect(redis._client.host).toBe("::1");
  });

  it("user and password", () => {
    const redis = build({ url: "redis://johndoe:mysecret@foo.com:999/2" });

    expect(redis._client.username).toBe("johndoe");
    expect(redis._client.password).toBe("mysecret");
    expect(redis._client.host).toBe("foo.com");
    expect(redis._client.port).toBe(999);
    expect(redis._client.db).toBe(2);
  });
});
