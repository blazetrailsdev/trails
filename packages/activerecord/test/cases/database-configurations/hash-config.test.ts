import { afterEach, describe, expect, it, vi } from "vitest";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { AdapterNotFound } from "../../../lib/errors.js";
import "../../../lib/connection-handling.js";
import { assertDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { deprecator } from "../../../lib/deprecator.js";

describe("DatabaseConfigurations", () => {
  describe("HashConfigTest", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("pool config works without deprecation", () => {
      const config = new HashConfig("default_env", "primary", { pool: 6, adapter: "abstract" });
      expect(config.maxConnections).toBe(6);
    });

    it("pool is deprecated", async () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      await assertDeprecated(deprecator(), async () => {
        expect(config.pool).toBe(5);
      });
    });

    it("raises when pool and max connections have different values", () => {
      expect(
        () =>
          new HashConfig("default_env", "primary", {
            pool: 6,
            maxConnections: 10,
            adapter: "abstract",
          }),
      ).toThrow(/Ambiguous configuration.*pool.*6.*max_connections.*10/);
    });

    it("allows pool and max connections when same value", () => {
      const config = new HashConfig("default_env", "primary", {
        pool: 6,
        maxConnections: 6,
        adapter: "abstract",
      });
      expect(config.maxConnections).toBe(6);
    });

    it("raises when pool and min connections are set", () => {
      expect(
        () =>
          new HashConfig("default_env", "primary", {
            pool: 6,
            minConnections: 2,
            adapter: "abstract",
          }),
      ).toThrow(/Ambiguous configuration.*min_connections.*max_connections.*instead/);
    });

    it("max age default when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        maxAge: null,
        adapter: "abstract",
      });
      expect(config.maxAge).toBe(Infinity);
    });

    it("max age overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        maxAge: "500",
        adapter: "abstract",
      });
      expect(config.maxAge).toBe(500);
    });

    it("when no max age uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.maxAge).toBe(Infinity);
    });

    it("keepalive default when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        keepalive: null,
        adapter: "abstract",
      });
      expect(config.keepalive).toBe(600);
    });

    it("keepalive overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        keepalive: "500",
        adapter: "abstract",
      });
      expect(config.keepalive).toBe(500);
    });

    it("when no keepalive uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.keepalive).toBe(600);
    });

    it("keepalive false disables it", () => {
      const config = new HashConfig("default_env", "primary", {
        keepalive: false,
        adapter: "abstract",
      });
      expect(config.keepalive).toBeNull();
    });

    it("keepalive zero disables it", () => {
      const config = new HashConfig("default_env", "primary", {
        keepalive: 0,
        adapter: "abstract",
      });
      expect(config.keepalive).toBeNull();
    });

    it("max connections unlimited when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: null,
        adapter: "abstract",
      });
      expect(config.maxConnections).toBeNull();
    });

    it("max connections unlimited when negative one", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: "-1",
        adapter: "abstract",
      });
      expect(config.maxConnections).toBeNull();
    });

    it("max connections zero means zero", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: "0",
        adapter: "abstract",
      });
      expect(config.maxConnections).toBe(0);
    });

    it("max connections overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: "10",
        adapter: "abstract",
      });
      expect(config.maxConnections).toBe(10);
    });

    it("when no max connections uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.maxConnections).toBe(5);
    });

    it("max threads fallback when unlimited connections", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: null,
        adapter: "abstract",
      });
      expect(config.maxThreads).toBe(5);
    });

    it("max threads fallback when negative connections", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: -1,
        adapter: "abstract",
      });
      expect(config.maxThreads).toBe(5);
    });

    it("min connections default when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        minConnections: null as any,
        adapter: "abstract",
      });
      expect(config.minConnections).toBe(0);
    });

    it("min connections overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        minConnections: "5",
        adapter: "abstract",
      });
      expect(config.minConnections).toBe(5);
    });

    it("when no min connections uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.minConnections).toBe(0);
    });

    it("min threads with value", () => {
      const config = new HashConfig("default_env", "primary", {
        minThreads: "1",
        adapter: "abstract",
      });
      expect(config.minThreads).toBe(1);
    });

    it("min threads default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.minThreads).toBe(0);
    });

    it("max threads with value", () => {
      const config = new HashConfig("default_env", "primary", {
        maxThreads: "10",
        adapter: "abstract",
      });
      expect(config.maxThreads).toBe(10);
    });

    it("max threads default uses max connections default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.maxConnections).toBe(5);
      expect(config.maxThreads).toBe(5);
    });

    it("max threads uses max connections when set", () => {
      const config = new HashConfig("default_env", "primary", {
        maxConnections: 1,
        adapter: "abstract",
      });
      expect(config.maxConnections).toBe(1);
      expect(config.maxThreads).toBe(1);
    });

    it("max queue is max threads multiplied by 4", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.maxThreads).toBe(5);
      expect(config.maxQueue).toBe(config.maxThreads * 4);
    });

    it("checkout timeout default when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        checkoutTimeout: null as any,
        adapter: "abstract",
      });
      expect(config.checkoutTimeout).toBe(5.0);
    });

    it("checkout timeout overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        checkoutTimeout: "0",
        adapter: "abstract",
      });
      expect(config.checkoutTimeout).toBe(0.0);
    });

    it("when no checkout timeout uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.checkoutTimeout).toBe(5.0);
    });

    it("reaping frequency default when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        reapingFrequency: null,
        adapter: "abstract",
      });
      expect(config.reapingFrequency).toBeNull();
    });

    it("reaping frequency overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        reapingFrequency: "0",
        adapter: "abstract",
      });
      expect(config.reapingFrequency).toBe(0.0);
    });

    it("when no reaping frequency uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.reapingFrequency).toBe(20.0);
    });

    it("reaping frequency is reduced for low keepalive", () => {
      const config = new HashConfig("default_env", "primary", {
        keepalive: "15",
        adapter: "abstract",
      });
      expect(config.reapingFrequency).toBe(15.0);
    });

    it("idle timeout default when nil", () => {
      const config = new HashConfig("default_env", "primary", {
        idleTimeout: null,
        adapter: "abstract",
      });
      expect(config.idleTimeout).toBeNull();
    });

    it("idle timeout overrides with value", () => {
      const config = new HashConfig("default_env", "primary", {
        idleTimeout: "1",
        adapter: "abstract",
      });
      expect(config.idleTimeout).toBe(1.0);
    });

    it("when no idle timeout uses default", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.idleTimeout).toBe(300.0);
    });

    it("idle timeout nil when less than or equal to zero", () => {
      const config = new HashConfig("default_env", "primary", {
        idleTimeout: "0",
        adapter: "abstract",
      });
      expect(config.idleTimeout).toBeNull();
    });

    it("default schema dump value", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.schemaDump()).toBe("schema.ts");
    });

    it("schema dump value set to filename", () => {
      const config = new HashConfig("default_env", "primary", {
        schemaDump: "my_schema.rb",
        adapter: "abstract",
      });
      expect(config.schemaDump()).toBe("my_schema.rb");
    });

    it("schema dump value set to nil", () => {
      const config = new HashConfig("default_env", "primary", {
        schemaDump: null,
        adapter: "abstract",
      });
      expect(config.schemaDump()).toBeNull();
    });

    it("schema dump value set to false", () => {
      const config = new HashConfig("default_env", "primary", {
        schemaDump: false,
        adapter: "abstract",
      });
      expect(config.schemaDump()).toBeNull();
    });

    it("database tasks defaults to true", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.databaseTasks()).toBe(true);
    });

    it("database tasks overrides with value", () => {
      let config = new HashConfig("default_env", "primary", {
        databaseTasks: false,
        adapter: "abstract",
      });
      expect(config.databaseTasks()).toBe(false);

      config = new HashConfig("default_env", "primary", {
        databaseTasks: "str" as any,
        adapter: "abstract",
      });
      expect(config.databaseTasks()).toBe(true);
    });

    it("schema cache path default for primary", () => {
      const config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.defaultSchemaCachePath()).toBe("db/schema_cache.yml");
    });

    it("schema cache path default for custom name", () => {
      const config = new HashConfig("default_env", "alternate", { adapter: "abstract" });
      expect(config.defaultSchemaCachePath()).toBe("db/alternate_schema_cache.yml");
    });

    it("schema cache path default for different db dir", () => {
      const config = new HashConfig("default_env", "alternate", { adapter: "abstract" });
      expect(config.defaultSchemaCachePath("my_db")).toBe("my_db/alternate_schema_cache.yml");
    });

    it("schema cache path configuration hash", () => {
      const config = new HashConfig("default_env", "primary", {
        schemaCachePath: "db/config_schema_cache.yml",
        adapter: "abstract",
      });
      expect(config.schemaCachePath).toBe("db/config_schema_cache.yml");
    });

    it("lazy schema cache path", () => {
      const config = new HashConfig("default_env", "primary", {
        schemaCachePath: "db/config_schema_cache.yml",
        adapter: "abstract",
      });
      expect(config.lazySchemaCachePath()).toBe("db/config_schema_cache.yml");
    });

    it("lazy schema cache path uses default if config is not present", () => {
      const config = new HashConfig("default_env", "alternate", { adapter: "abstract" });
      expect(config.lazySchemaCachePath()).toBe("db/alternate_schema_cache.yml");
    });

    it("validate checks the adapter exists", async () => {
      let config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.validateBang()).toBeTruthy();
      config = new HashConfig("default_env", "primary", { adapter: "potato" });
      await assertRaises([AdapterNotFound], {}, () => config.validateBang());
    });

    it("inspect does not show secrets", () => {
      const config = new HashConfig("default_env", "primary", {
        adapter: "abstract",
        password: "hunter2",
      });
      expect(config.inspect()).toBe(
        "#<ActiveRecord::DatabaseConfigurations::HashConfig env_name=default_env name=primary adapter_class=ActiveRecord::ConnectionAdapters::AbstractAdapter>",
      );
    });

    it("seeds defaults to primary", () => {
      let config = new HashConfig("default_env", "primary", { adapter: "abstract" });
      expect(config.seeds).toBe(true);

      config = new HashConfig("default_env", "primary", { adapter: "abstract", seeds: false });
      expect(config.seeds).toBe(false);

      config = new HashConfig("default_env", "primary", { adapter: "abstract", seeds: true });
      expect(config.seeds).toBe(true);

      config = new HashConfig("default_env", "secondary", { adapter: "abstract" });
      vi.spyOn(config, "isPrimary").mockReturnValue(false);
      expect(config.seeds).toBe(false);

      config = new HashConfig("default_env", "secondary", { adapter: "abstract", seeds: false });
      vi.spyOn(config, "isPrimary").mockReturnValue(false);
      expect(config.seeds).toBe(false);

      config = new HashConfig("default_env", "secondary", { adapter: "abstract", seeds: true });
      vi.spyOn(config, "isPrimary").mockReturnValue(false);
      expect(config.seeds).toBe(true);
    });
  });
});
