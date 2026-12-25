import { Config, RedisClient } from "@blazetrails/redis-client";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { describe, expect, it } from "vitest";
import { assertRaises } from "../support/client-test-helper.js";

describe("RedisClient", () => {
  describe("ConfigTest", () => {
    it("simple uri", () => {
      const config = new Config({ url: "redis://example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("default");
      expect(config.password).toBeNull();
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeFalsy();
    });

    it("unix uri", () => {
      let config = new Config({ url: "/run/redis/test.sock?db=1" });
      expect(config.path).toBe("/run/redis/test.sock");
      expect(config.host).toBeNull();
      expect(config.port).toBeNull();
      expect(config.db).toBe(1);

      config = new Config({ url: "run/redis/test.sock?db=1" });
      expect(config.path).toBe("run/redis/test.sock");
      expect(config.host).toBeNull();
      expect(config.port).toBeNull();
      expect(config.db).toBe(1);

      config = new Config({ url: "unix:///run/redis/test.sock?db=1" });
      expect(config.path).toBe("/run/redis/test.sock");
      expect(config.host).toBeNull();
      expect(config.port).toBeNull();
      expect(config.db).toBe(1);

      config = new Config({ url: "unix://run/redis/test.sock?db=1" });
      expect(config.path).toBe("run/redis/test.sock");
      expect(config.host).toBeNull();
      expect(config.port).toBeNull();
      expect(config.db).toBe(1);
    });

    it("uri instance", () => {
      const config = new Config({ url: URI.parse("redis://example.com") });
      expect(config.host).toBe("example.com");
    });

    it("invalid url", async () => {
      let error: Error = await assertRaises(
        [ArgumentError],
        {},
        () => new Config({ url: "http://example.com" }),
      );
      expect(error.message).toContain("Unknown URL scheme");
      expect(error.message).toContain("example.com");

      error = await assertRaises(
        [ArgumentError],
        {},
        () => new Config({ url: "redsi://:s3cret@redis:6379/0" }),
      );
      expect(error.message).toContain("redsi://:REDACTED@redis:6379/0");

      error = await assertRaises(
        [InvalidURIError],
        {},
        () => new Config({ url: "redis://:s3cr^t@redis:6379/0" }),
      );
      expect(error.message).not.toContain("s3cr^t");
      expect(error.message).toContain("redis://REDACTED@redis:6379/0");
    });

    it("defaults to localhost", () => {
      const config = new Config({ url: "redis://" });

      expect(config.host).toBe("localhost");
    });

    it("ipv6 uri", () => {
      const config = new Config({ url: "redis://[::1]" });
      expect(config.host).toBe("::1");
    });

    it("resp2 user password uri", () => {
      const config = new Config({ protocol: 2, url: "redis://username:password@example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("username");
      expect(config.password).toBe("password");
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeFalsy();
      expect(config.connectionPrelude()).toEqual([["AUTH", "username", "password"]]);
    });

    it("resp3 user password uri", () => {
      const config = new Config({ url: "redis://username:password@example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("username");
      expect(config.password).toBe("password");
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeFalsy();
      expect(config.connectionPrelude()).toEqual([["HELLO", "3", "AUTH", "username", "password"]]);
    });

    it("hide password", () => {
      const config = new Config({ password: "PASSWORD" });
      expect(rbInspect(config)).not.toMatch("PASSWORD");
      expect(rbObjAsString(config)).not.toMatch("PASSWORD");
    });

    it("hide password in uri", () => {
      const config = new Config({ url: "redis://username:PASSWORD@example.com" });
      expect(rbInspect(config)).not.toMatch("PASSWORD");
      expect(rbObjAsString(config)).not.toMatch("PASSWORD");
    });

    it("resp2 frozen prelude", () => {
      const config = new Config({ protocol: 2, url: "redis://username:password@example.com" });
      const prelude = config.connectionPrelude();

      expect(prelude).toEqual([["AUTH", "username", "password"]]);
      expect(Object.isFrozen(prelude)).toBe(true);
      expect(prelude.every((commands) => Object.isFrozen(commands))).toBe(true);

      prelude.forEach((commands) => {
        expect(commands.every((arg) => Object.isFrozen(arg))).toBe(true);
      });
    });

    it("resp3 frozen prelude", () => {
      const config = new Config({ url: "redis://username:password@example.com" });
      const prelude = config.connectionPrelude();

      expect(prelude).toEqual([["HELLO", "3", "AUTH", "username", "password"]]);
      expect(Object.isFrozen(prelude)).toBe(true);
      expect(prelude.every((commands) => Object.isFrozen(commands))).toBe(true);

      prelude.forEach((commands) => {
        expect(commands.every((arg) => Object.isFrozen(arg))).toBe(true);
      });
    });

    it("resp2 simple password uri", () => {
      const config = new Config({ protocol: 2, url: "redis://password@example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("default");
      expect(config.password).toBe("password");
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeFalsy();
      expect(config.connectionPrelude()).toEqual([["AUTH", "password"]]);
    });

    it("resp3 simple password uri", () => {
      const config = new Config({ url: "redis://password@example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("default");
      expect(config.password).toBe("password");
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeFalsy();
      expect(config.connectionPrelude()).toEqual([["HELLO", "3", "AUTH", "default", "password"]]);
    });

    it("simple password uri empty user", () => {
      const config = new Config({ url: "redis://:password@example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("default");
      expect(config.password).toBe("password");
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeFalsy();
      expect(config.connectionPrelude()).toEqual([["HELLO", "3", "AUTH", "default", "password"]]);
    });

    it("percent encoded password uri", () => {
      const config = new Config({ url: "redis://p%40ssw0rd@redis-16379.hosted.com:16379/12" });
      expect(config.host).toBe("redis-16379.hosted.com");
      expect(config.port).toBe(16379);
      expect(config.username).toBe("default");
      expect(config.password).toBe("p@ssw0rd");
      expect(config.db).toBe(12);
      expect(config.isSsl()).toBeFalsy();
      expect(config.connectionPrelude()).toEqual([
        ["HELLO", "3", "AUTH", "default", "p@ssw0rd"],
        ["SELECT", "12"],
      ]);
    });

    it("rediss url", () => {
      const config = new Config({ url: "rediss://example.com" });
      expect(config.host).toBe("example.com");
      expect(config.port).toBe(6379);
      expect(config.username).toBe("default");
      expect(config.password).toBeNull();
      expect(config.db).toBe(0);
      expect(config.isSsl()).toBeTruthy();
      expect(config.connectionPrelude()).toEqual([["HELLO", "3"]]);
    });

    it("trailing slash url", () => {
      let config = new Config({ url: "redis://example.com/" });
      expect(config.db).toBe(0);
      expect(config.connectionPrelude()).toEqual([["HELLO", "3"]]);
      config = new Config({ url: "redis://[::1]/" });
      expect(config.db).toBe(0);
      expect(config.connectionPrelude()).toEqual([["HELLO", "3"]]);
    });

    it("overriding", () => {
      const config = new Config({
        url: "redis://p%40ssw0rd@redis-16379.hosted.com:16379/12",
        ssl: true,
        username: "george",
        password: "hunter2",
        host: "example.com",
        port: 12,
        db: 5,
      });

      expect(config.host).toBe("example.com");
      expect(config.port).toBe(12);
      expect(config.username).toBe("george");
      expect(config.password).toBe("hunter2");
      expect(config.db).toBe(5);
      expect(config.isSsl()).toBeTruthy();
      expect(config.connectionPrelude()).toEqual([
        ["HELLO", "3", "AUTH", "george", "hunter2"],
        ["SELECT", "5"],
      ]);
    });

    it("overriding nil", () => {
      const config = new Config({
        url: "redis://p%40ssw0rd@redis-16379.hosted.com:16379/12",
        username: null,
        password: null,
        host: null,
        port: null,
        db: null,
      });

      expect(config.host).toBe("redis-16379.hosted.com");
      expect(config.port).toBe(16379);
      expect(config.username).toBe("default");
      expect(config.password).toBe("p@ssw0rd");
      expect(config.db).toBe(12);
    });

    it("server url", () => {
      const serverUrl = (options?: ConstructorParameters<typeof Config>[0]) =>
        new Config(options).serverUrl;
      expect(serverUrl()).toBe("redis://localhost:6379");
      expect(serverUrl({ username: "george", password: "hunter2" })).toBe("redis://localhost:6379");
      expect(serverUrl({ db: 5 })).toBe("redis://localhost:6379/5");
      expect(serverUrl({ host: "192.168.0.1", port: 6379 })).toBe("redis://192.168.0.1:6379");
      expect(serverUrl({ host: "192.168.0.1", port: 6379, db: 5 })).toBe(
        "redis://192.168.0.1:6379/5",
      );
      expect(serverUrl({ host: "example.com", port: 8080 })).toBe("redis://example.com:8080");
      expect(serverUrl({ ssl: true })).toBe("rediss://localhost:6379");
      expect(serverUrl({ host: "::1", port: 6379 })).toBe("redis://[::1]:6379");
      expect(serverUrl({ host: "::1", port: 6379, db: 2 })).toBe("redis://[::1]:6379/2");
      expect(serverUrl({ url: "redis://[::1]:6379/2" })).toBe("redis://[::1]:6379/2");
      expect(serverUrl({ host: "ffff:aaaa:1111::fcf", port: 6379 })).toBe(
        "redis://[ffff:aaaa:1111::fcf]:6379",
      );
      expect(serverUrl({ host: "ffff:aaaa:1111::fcf", port: 6379, db: 2 })).toBe(
        "redis://[ffff:aaaa:1111::fcf]:6379/2",
      );

      expect(serverUrl({ path: "/var/redis/redis.sock", db: 5 })).toBe(
        "unix:///var/redis/redis.sock?db=5",
      );
    });

    it("custom field", () => {
      const config = new Config({ custom: { foo: "bar" } });
      expect(config.custom).toEqual({ foo: "bar" });
    });

    it("callable password", () => {
      let called = 0;
      let argument: string | null = null;
      const passwordCallable = (username: string): string => {
        called += 1;
        argument = username;
        return [...username.toUpperCase()].reverse().join("");
      };
      const config = new Config({ username: "george", password: passwordCallable });

      expect(config.connectionPrelude()).toEqual([["HELLO", "3", "AUTH", "george", "EGROEG"]]);
      expect(called).toBe(1);
      expect(argument).toBe("george");
    });

    it("connection prelude with driver info", () => {
      const config = new Config({ driverInfo: "rails_v7.0.0" });
      const prelude = config.connectionPrelude();

      expect(prelude).toEqual([
        ["HELLO", "3"],
        ["CLIENT", "SETINFO", "LIB-NAME", "redis-client(rails_v7.0.0)"],
        ["CLIENT", "SETINFO", "LIB-VER", RedisClient.VERSION],
      ]);
    });

    it("connection prelude with multiple upstream drivers string", () => {
      const config = new Config({ driverInfo: "rails_v7.0.0;sidekiq_v7.1.0" });
      const prelude = config.connectionPrelude();

      expect(prelude).toEqual([
        ["HELLO", "3"],
        ["CLIENT", "SETINFO", "LIB-NAME", "redis-client(rails_v7.0.0;sidekiq_v7.1.0)"],
        ["CLIENT", "SETINFO", "LIB-VER", RedisClient.VERSION],
      ]);
    });

    it("connection prelude with driver info array", () => {
      const config = new Config({ driverInfo: ["rails_v7.0.0", "sidekiq_v7.1.0"] });
      const prelude = config.connectionPrelude();

      expect(prelude).toEqual([
        ["HELLO", "3"],
        ["CLIENT", "SETINFO", "LIB-NAME", "redis-client(rails_v7.0.0;sidekiq_v7.1.0)"],
        ["CLIENT", "SETINFO", "LIB-VER", RedisClient.VERSION],
      ]);
    });

    it("driver info attribute", () => {
      const config = new Config({ driverInfo: "sidekiq_v7.1.0" });

      expect(config.driverInfo).toBe("sidekiq_v7.1.0");
      expect(config.buildLibName()).toBe("redis-client(sidekiq_v7.1.0)");
    });

    it("build lib name with empty string", () => {
      const config = new Config({ driverInfo: "" });

      expect(config.buildLibName()).toBe("redis-client");
    });

    it("build lib name with invalid type", () => {
      const config = new Config({ driverInfo: 123 as never });

      expect(() => config.buildLibName()).toThrow(ArgumentError);
    });
  });
});
