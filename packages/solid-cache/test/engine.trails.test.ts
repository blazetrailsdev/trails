import { afterEach, describe, expect, it, vi } from "vitest";
import { Task } from "@blazetrails/rake";
import "@blazetrails/trailties";
import { Engine } from "../lib/engine.js";
import { Record } from "../lib/record.js";
import { SolidCache } from "../lib/solid-cache.js";

describe("SolidCache::Engine", () => {
  afterEach(() => vi.restoreAllMocks());

  it("loads lib/tasks/solid_cache_tasks.rake from its tasks path", async () => {
    await Engine.instance().runTasksBlocks({});

    expect(Task.isTaskDefined("solid-cache:install")).toBe(true);
  });

  it("leaves connects_to until the databases are configured", async () => {
    const configuration = SolidCache.configuration;
    const connectsTo = vi.spyOn(Record, "connectsTo").mockResolvedValue([]);
    const paths = { add: vi.fn(), get: () => ({ first: () => "config/missing.ts" }) };
    Engine.instance().config.solidCache.connectsTo = { database: { writing: ":cache" } };
    try {
      const initializer = Engine.initializers.find(({ name }) => name === "solid_cache.config")!;
      await initializer.bind(Engine).run({ paths: () => paths, config: { paths: () => paths } });

      expect(SolidCache.configuration.connectsTo).toEqual({ database: { writing: ":cache" } });
      expect(connectsTo).not.toHaveBeenCalled();

      const hooks = Engine.instance().config.afterInitialize(() => {});
      const [afterInitialize] = hooks.find(([hook]) => String(hook).includes("setupBang"))!;
      await afterInitialize(Engine.instance());
      expect(connectsTo).toHaveBeenCalledExactlyOnceWith({ database: { writing: ":cache" } });
    } finally {
      Engine.instance().config.solidCache.connectsTo = undefined;
      SolidCache.configuration = configuration;
    }
  });

  it("treats a config file with no entry for the environment as empty options", async () => {
    const configuration = SolidCache.configuration;
    const paths = { add: vi.fn(), get: () => ({ first: () => import.meta.filename }) };
    try {
      const initializer = Engine.initializers.find(({ name }) => name === "solid_cache.config")!;
      await initializer.bind(Engine).run({
        paths: () => paths,
        config: { paths: () => paths },
        configFor: async () => null,
      });

      expect(SolidCache.configuration.connectsTo).toBeUndefined();
    } finally {
      SolidCache.configuration = configuration;
    }
  });
});
