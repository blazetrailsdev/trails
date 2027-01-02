import { describe, it, expect, afterEach } from "vitest";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { load, register, resolve } from "../../../lib/connection-adapters.js";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { AdapterNotFound } from "../../../lib/errors.js";
import "../../../lib/connection-handling.js";
import { ConnectionAdapters } from "../../../lib/namespaces.js";

const adaptersPath = new URL("../../support/trails-test-adapters.ts", import.meta.url).href;
const deplessPath = new URL("../../support/trails-depless-adapter.ts", import.meta.url).href;
const brokenPath = new URL("../../support/trails-broken-adapter.ts", import.meta.url).href;

describe("DatabaseConfigurations", () => {
  describe("HashConfigTrailsTest", () => {
    afterEach(() => {
      for (const name of [
        "trails_broken_adapter",
        "trails_depless_adapter",
        "trails_inspect_adapter",
        "trails_memo_adapter",
        "trails_mispathed_adapter",
        "trails_nameless_adapter",
        "trails_refixed_adapter",
        "trails_unloaded_adapter",
        "trails_unpackaged_adapter",
      ]) {
        ConnectionAdapters.adapters.delete(name);
      }
    });

    it("adapter_class raises AdapterNotFound when no adapter is configured", () => {
      const config = new HashConfig("default_env", "primary", {});
      expect(() => config.adapterClass()).toThrow(AdapterNotFound);
      expect(() => config.adapterClass()).toThrow(
        "Database configuration specifies nonexistent '' adapter.",
      );
    });

    it("new_connection raises AdapterNotFound when no adapter is configured", () => {
      const config = new HashConfig("default_env", "primary", {});
      expect(() => config.newConnection()).toThrow(AdapterNotFound);
    });

    it("validate rejects an empty adapter string", async () => {
      const config = new HashConfig("default_env", "primary", { adapter: "" });
      expect(() => config.validateBang()).toThrow(AdapterNotFound);
    });

    it("validate reports a registered adapter whose loader failed", async () => {
      register("trails_broken_adapter", "TrailsBrokenAdapter", brokenPath);
      const config = new HashConfig("default_env", "primary", {
        adapter: "trails_broken_adapter",
      });
      await load("trails_broken_adapter");
      expect(() => config.validateBang()).toThrow(
        "Error loading the 'trails_broken_adapter' Active Record adapter. Missing a package it depends on? cannot load such file -- pg",
      );

      expect(() => resolve("trails_broken_adapter")).toThrow(
        "Error loading the 'trails_broken_adapter' Active Record adapter. Missing a package it depends on? cannot load such file -- pg",
      );
      expect(() => config.validateBang()).toThrow(
        "Error loading the 'trails_broken_adapter' Active Record adapter.",
      );
    });

    it("resolve raises AdapterNotFound when the registered class_name does not resolve", async () => {
      register(
        "trails_nameless_adapter",
        "NoSuchAdapter",
        new URL("../../../lib/database-configurations/hash-config.ts", import.meta.url).href,
      );
      await load("trails_nameless_adapter");
      expect(() => resolve("trails_nameless_adapter")).toThrow(AdapterNotFound);
      expect(() => resolve("trails_nameless_adapter")).toThrow(
        "Could not load the NoSuchAdapter Active Record adapter (uninitialized constant NoSuchAdapter).",
      );
    });

    it("validate reports a registered adapter whose own path does not resolve", async () => {
      register("trails_mispathed_adapter", "TrailsMispathedAdapter", "./no-such-adapter.js");
      await load("trails_mispathed_adapter");
      expect(() => resolve("trails_mispathed_adapter")).toThrow(
        "Error loading the 'trails_mispathed_adapter' Active Record adapter. Ensure that the path registered by the adapter package is correct.",
      );
    });

    it("validate reports a registered adapter whose package does not resolve", async () => {
      register("trails_unpackaged_adapter", "MegaDB::ActiveRecordAdapter");
      await load("trails_unpackaged_adapter");
      expect(() => resolve("trails_unpackaged_adapter")).toThrow(
        "Error loading the 'trails_unpackaged_adapter' Active Record adapter. Ensure that the path registered by the adapter package is correct.",
      );
    });

    it("validate reports a registered adapter whose own dependency does not resolve", async () => {
      register("trails_depless_adapter", "TrailsDeplessAdapter", deplessPath);
      await load("trails_depless_adapter");
      expect(() => resolve("trails_depless_adapter")).toThrow(
        "Error loading the 'trails_depless_adapter' Active Record adapter. Missing a package it depends on? Cannot find package 'mysql2'",
      );
    });

    it("adapter_class raises rather than answering a Promise before the adapter is loaded", async () => {
      register("trails_unloaded_adapter", "TrailsFirstAdapter", adaptersPath);
      const config = new HashConfig("default_env", "primary", {
        adapter: "trails_unloaded_adapter",
      });
      expect(() => config.adapterClass()).toThrow(AdapterNotFound);
      expect(() => config.adapterClass()).toThrow(
        "Could not load the TrailsFirstAdapter Active Record adapter (uninitialized constant TrailsFirstAdapter).",
      );
      await load("trails_unloaded_adapter");
      config.validateBang();
      expect(config.adapterClass().name).toBe("TrailsFirstAdapter");
    });

    it("validate! keeps a memoized adapter class and seats one read before it loaded", async () => {
      register("trails_memo_adapter", "TrailsFirstAdapter", adaptersPath);
      const config = new HashConfig("default_env", "primary", { adapter: "trails_memo_adapter" });
      await load("trails_memo_adapter");
      config.validateBang();
      expect(config.adapterClass().name).toBe("TrailsFirstAdapter");

      register("trails_memo_adapter", "TrailsSecondAdapter", adaptersPath);
      await load("trails_memo_adapter");
      config.validateBang();
      expect(config.adapterClass().name).toBe("TrailsFirstAdapter");
    });

    it("inspect renders the resolved adapter class", async () => {
      register("trails_inspect_adapter", "TrailsSecondAdapter", adaptersPath);
      const config = new HashConfig("default_env", "primary", {
        adapter: "trails_inspect_adapter",
      });
      await load("trails_inspect_adapter");
      config.validateBang();
      expect(config.inspect()).toBe(
        "#<ActiveRecord::DatabaseConfigurations::HashConfig env_name=default_env name=primary adapter_class=TrailsSecondAdapter>",
      );
    });

    it("re-registering an adapter clears the recorded load failure", async () => {
      register("trails_refixed_adapter", "TrailsRefixedAdapter", brokenPath);
      const config = new HashConfig("default_env", "primary", {
        adapter: "trails_refixed_adapter",
      });
      await load("trails_refixed_adapter");
      expect(() => resolve("trails_refixed_adapter")).toThrow(LoadError);
      expect(() => config.validateBang()).toThrow();

      register("trails_refixed_adapter", "TrailsFirstAdapter", adaptersPath);
      await load("trails_refixed_adapter");
      expect(config.validateBang()).toBe(true);
    });
  });

  it("_database= does not mutate the hash passed to the constructor", () => {
    const original = { adapter: "abstract", database: "original_db" };
    const config = new HashConfig("default_env", "primary", original);

    const hashBefore = config.configurationHash;
    config._database = "swapped_db";

    expect(original.database).toBe("original_db");
    expect(config.database).toBe("swapped_db");
    expect(config.configurationHash.adapter).toBe("abstract");
    expect(config.configurationHash).not.toBe(hashBefore);
    expect(Object.isFrozen(config.configurationHash)).toBe(true);

    config._database = "swapped_again";
    expect(config.database).toBe("swapped_again");
  });

  it("the configuration hash is a frozen copy of the hash passed to the constructor", () => {
    const original: Record<string, unknown> = { adapter: "abstract", database: "original_db" };
    const config = new HashConfig("default_env", "primary", original);

    expect(config.configurationHash).not.toBe(original);
    expect(Object.isFrozen(config.configurationHash)).toBe(true);

    original.database = "mutated_after_construction";
    expect(config.database).toBe("original_db");
  });
});
