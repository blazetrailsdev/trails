import { describe, it, expect, beforeEach } from "vitest";
import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { PoolManager } from "../../../lib/connection-adapters/pool-manager.js";
import { PoolConfig } from "../../../lib/connection-adapters/pool-config.js";
import { ConnectionDescriptor } from "../../../lib/connection-adapters/abstract/connection-handler.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";

function makePoolConfig(name: string, opts: { role?: string; shard?: string } = {}): PoolConfig {
  const role = opts.role ?? "writing";
  const shard = opts.shard ?? "default";
  const dbConfig = new HashConfig("default", name, {
    adapter: "sqlite3",
    database: ":memory:",
  });
  return new PoolConfig(new ConnectionDescriptor(name), dbConfig, role, shard);
}

describe("PoolManager", () => {
  let manager: PoolManager;

  beforeEach(() => {
    manager = new PoolManager();
  });

  describe("constructor", () => {
    it("initializes with no pool configs", () => {
      expect(manager.roleNames).toEqual([]);
      expect(manager.shardNames).toEqual([]);
    });
  });

  describe("setPoolConfig / getPoolConfig", () => {
    it("stores and retrieves a pool config by role and shard", () => {
      const config = makePoolConfig("primary");
      manager.setPoolConfig("writing", "default", config);
      expect(manager.getPoolConfig("writing", "default")).toBe(config);
    });

    it("returns undefined for missing role/shard", () => {
      expect(manager.getPoolConfig("writing", "default")).toBeUndefined();
    });

    it("throws ArgumentError when pool config is null", () => {
      expect(() => {
        manager.setPoolConfig("writing", "default", null as any);
      }).toThrow(/poolConfig.*:writing.*:default.*null/);
    });

    it("overwrites existing config for same role/shard", () => {
      const config1 = makePoolConfig("primary");
      const config2 = makePoolConfig("replica");
      manager.setPoolConfig("writing", "default", config1);
      manager.setPoolConfig("writing", "default", config2);
      expect(manager.getPoolConfig("writing", "default")).toBe(config2);
    });
  });

  describe("roleNames", () => {
    it("returns all registered roles", () => {
      manager.setPoolConfig("writing", "default", makePoolConfig("primary"));
      manager.setPoolConfig("reading", "default", makePoolConfig("replica"));
      expect(manager.roleNames.sort()).toEqual(["reading", "writing"]);
    });
  });

  describe("shardNames", () => {
    it("returns unique shard names across all roles", () => {
      manager.setPoolConfig("writing", "shard_one", makePoolConfig("s1"));
      manager.setPoolConfig("writing", "shard_two", makePoolConfig("s2"));
      manager.setPoolConfig("reading", "shard_one", makePoolConfig("s1r"));
      expect(manager.shardNames.sort()).toEqual(["shard_one", "shard_two"]);
    });
  });

  describe("poolConfigs", () => {
    it("returns all pool configs when no role specified", () => {
      const c1 = makePoolConfig("primary");
      const c2 = makePoolConfig("replica");
      manager.setPoolConfig("writing", "default", c1);
      manager.setPoolConfig("reading", "default", c2);
      expect(manager.poolConfigs()).toEqual(expect.arrayContaining([c1, c2]));
      expect(manager.poolConfigs()).toHaveLength(2);
    });

    it("returns pool configs for a specific role", () => {
      const c1 = makePoolConfig("primary");
      const c2 = makePoolConfig("replica");
      manager.setPoolConfig("writing", "default", c1);
      manager.setPoolConfig("reading", "default", c2);
      expect(manager.poolConfigs("writing")).toEqual([c1]);
    });

    it("returns empty array for unknown role", () => {
      expect(manager.poolConfigs("unknown")).toEqual([]);
    });
  });

  describe("eachPoolConfig", () => {
    it("iterates all pool configs when no role specified", () => {
      const c1 = makePoolConfig("primary");
      const c2 = makePoolConfig("replica");
      manager.setPoolConfig("writing", "default", c1);
      manager.setPoolConfig("reading", "default", c2);
      const collected: PoolConfig[] = [];
      manager.eachPoolConfig(null, (pc) => collected.push(pc));
      expect(collected).toEqual(expect.arrayContaining([c1, c2]));
      expect(collected).toHaveLength(2);
    });

    it("iterates pool configs for a specific role", () => {
      const c1 = makePoolConfig("primary");
      const c2 = makePoolConfig("replica");
      manager.setPoolConfig("writing", "default", c1);
      manager.setPoolConfig("reading", "default", c2);
      const collected: PoolConfig[] = [];
      manager.eachPoolConfig("writing", (pc) => collected.push(pc));
      expect(collected).toEqual([c1]);
    });

    it("does nothing for unknown role", () => {
      const collected: PoolConfig[] = [];
      manager.eachPoolConfig("unknown", (pc) => collected.push(pc));
      expect(collected).toEqual([]);
    });

    it("answers the role's pool configs when no block is given", () => {
      const c1 = makePoolConfig("primary");
      manager.setPoolConfig("writing", "default", c1);
      const enumerator = manager.eachPoolConfig("writing");
      expect(enumerator).toBeInstanceOf(Enumerator);
      expect([...(enumerator as Enumerator<PoolConfig>)]).toEqual([c1]);
    });
  });

  describe("removePoolConfig", () => {
    it("removes and returns the pool config", () => {
      const config = makePoolConfig("primary");
      manager.setPoolConfig("writing", "default", config);
      const removed = manager.removePoolConfig("writing", "default");
      expect(removed).toBe(config);
      expect(manager.getPoolConfig("writing", "default")).toBeUndefined();
    });

    it("returns undefined for missing entries", () => {
      expect(manager.removePoolConfig("writing", "default")).toBeNull();
      expect(manager.roleNames).toEqual(["writing"]);
    });
  });

  describe("removeRole", () => {
    it("removes all shards for a role", () => {
      manager.setPoolConfig("writing", "shard_one", makePoolConfig("s1"));
      manager.setPoolConfig("writing", "shard_two", makePoolConfig("s2"));
      manager.removeRole("writing");
      expect(manager.roleNames).toEqual([]);
      expect(manager.poolConfigs("writing")).toEqual([]);
    });

    it("returns undefined for unknown role", () => {
      expect(manager.removeRole("unknown")).toBeNull();
    });

    it("returns the removed shard map when the role existed", () => {
      const config = makePoolConfig("primary");
      manager.setPoolConfig("writing", "default", config);
      expect(manager.removeRole("writing")).toEqual(new Map([["default", config]]));
    });
  });
});
