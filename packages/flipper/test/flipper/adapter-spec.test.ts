import { include } from "@blazetrails/ruby-compat/include";
import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it } from "vitest";
import type { Adapter, AdapterClassMethods } from "../../lib/adapter.js";
import type { DSL } from "../../lib/dsl.js";
import { Flipper } from "../../lib/flipper.js";
import "../spec-helper.js";
import { buildFlipper } from "../support/spec-helpers.js";

describe("Flipper::Adapter", () => {
  let sourceFlipper: DSL;
  let destinationFlipper: DSL;
  const defaultConfig = {
    boolean: null,
    groups: new Set(),
    actors: new Set(),
    expression: null,
    percentage_of_actors: null,
    percentage_of_time: null,
  };

  beforeEach(() => {
    sourceFlipper = buildFlipper();
    destinationFlipper = buildFlipper();
  });

  describe(".default_config", () => {
    it("returns default config", () => {
      class AdapterClass {
        declare static defaultConfig: AdapterClassMethods["defaultConfig"];
        static {
          include(this, Flipper.Adapter);
        }
      }
      expect(AdapterClass.defaultConfig()).toEqualRuby(defaultConfig);
    });
  });

  describe("#default_config", () => {
    it("returns default config", () => {
      class AdapterClass {
        declare defaultConfig: Adapter["defaultConfig"];
        static {
          include(this, Flipper.Adapter);
        }
      }
      expect(new AdapterClass().defaultConfig()).toEqualRuby(defaultConfig);
    });
  });

  describe("#import", () => {
    it("returns true", async () => {
      const result = await destinationFlipper.import(sourceFlipper);
      expect(result).toBe(true);
    });

    it("can import from one adapter to another", async () => {
      await sourceFlipper.enable("search");
      await destinationFlipper.import(sourceFlipper);
      expect(await destinationFlipper.get("search").booleanValue()).toEqual(true);
      expect([...(await destinationFlipper.features())].map((f) => f.key).sort()).toEqual([
        "search",
      ]);
    });

    it("can import features that have been added but their state is off", async () => {
      await sourceFlipper.add("search");
      await destinationFlipper.import(sourceFlipper);
      expect([...(await destinationFlipper.features())].map((f) => f.key)).toEqual(["search"]);
    });

    it("can import multiple features", async () => {
      await sourceFlipper.enable("yep");
      await sourceFlipper.enableGroup("preview_features", "developers");
      await sourceFlipper.enableGroup("preview_features", "marketers");
      await sourceFlipper.enableGroup("preview_features", "company");
      await sourceFlipper.enableGroup("preview_features", "early_access");
      await sourceFlipper.enableActor("preview_features", new Flipper.Actor("1"));
      await sourceFlipper.enableActor("preview_features", new Flipper.Actor("2"));
      await sourceFlipper.enableActor("preview_features", new Flipper.Actor("3"));
      await sourceFlipper.enablePercentageOfActors("issues_next", 25);
      await sourceFlipper.enablePercentageOfTime("verbose_logging", 5);

      await destinationFlipper.import(sourceFlipper);

      let feature = destinationFlipper.get("yep");
      expect(await feature.booleanValue()).toBe(true);
      expect(await feature.groupsValue()).toEqualRuby(new Set([]));
      expect(await feature.actorsValue()).toEqualRuby(new Set([]));
      expect(await feature.percentageOfActorsValue()).toBe(0);
      expect(await feature.percentageOfTimeValue()).toBe(0);

      feature = destinationFlipper.get("preview_features");
      expect(await feature.booleanValue()).toBe(false);
      expect(await feature.actorsValue()).toEqualRuby(new Set(["1", "2", "3"]));
      const expectedGroups = new Set(["developers", "marketers", "company", "early_access"]);
      expect(await feature.groupsValue()).toEqualRuby(expectedGroups);
      expect(await feature.percentageOfActorsValue()).toBe(0);
      expect(await feature.percentageOfTimeValue()).toBe(0);

      feature = destinationFlipper.get("issues_next");
      expect(await feature.booleanValue()).toEqual(false);
      expect(await feature.actorsValue()).toEqualRuby(new Set());
      expect(await feature.groupsValue()).toEqualRuby(new Set());
      expect(await feature.percentageOfActorsValue()).toBe(25);
      expect(await feature.percentageOfTimeValue()).toBe(0);

      feature = destinationFlipper.get("verbose_logging");
      expect(await feature.booleanValue()).toEqual(false);
      expect(await feature.actorsValue()).toEqualRuby(new Set());
      expect(await feature.groupsValue()).toEqualRuby(new Set());
      expect(await feature.percentageOfActorsValue()).toBe(0);
      expect(await feature.percentageOfTimeValue()).toBe(5);
    });

    it("wipes existing enablements for adapter", async () => {
      await destinationFlipper.enable("stats");
      await destinationFlipper.enablePercentageOfTime("verbose_logging", 5);
      await sourceFlipper.enablePercentageOfTime("stats", 5);
      await sourceFlipper.enablePercentageOfActors("verbose_logging", 25);

      await destinationFlipper.import(sourceFlipper);

      let feature = destinationFlipper.get("stats");
      expect(await feature.booleanValue()).toBe(false);
      expect(await feature.percentageOfTimeValue()).toBe(5);

      feature = destinationFlipper.get("verbose_logging");
      expect(await feature.percentageOfTimeValue()).toBe(0);
      expect(await feature.percentageOfActorsValue()).toBe(25);
    });

    it("wipes existing features for adapter", async () => {
      await destinationFlipper.add("stats");
      await destinationFlipper.import(sourceFlipper);
      expect([...(await destinationFlipper.features())].map((f) => f.key)).toEqual([]);
    });

    it("can import an export", async () => {
      await sourceFlipper.enable("search");
      await sourceFlipper.enable("google_analytics", new Flipper.Actor("User;1"));

      await destinationFlipper.import(await sourceFlipper.export());

      let feature = destinationFlipper.get("search");
      expect(await feature.booleanValue()).toBe(true);

      feature = destinationFlipper.get("google_analytics");
      expect(await feature.actorsValue()).toEqualRuby(new Set(["User;1"]));
    });
  });

  describe("#export", () => {
    it("exports features", async () => {
      await sourceFlipper.enable("search");
      const export_ = await sourceFlipper.export();
      expect(export_.features().search?.boolean).toEqual("true");
    });

    it("exports with arguments", async () => {
      await sourceFlipper.enable("search");
      const export_ = await sourceFlipper.export({ format: "json", version: 1 });
      expect(export_.features().search?.boolean).toEqual("true");
    });
  });

  describe("#adapter_stack", () => {
    it("returns the adapter name for a simple adapter", () => {
      const adapter = new Flipper.Adapters.Memory();
      expect(adapter.adapterStack()).toEqual("memory");
    });

    it("returns the chain for wrapped adapters", () => {
      const memory = new Flipper.Adapters.Memory();
      const memoizable = new Flipper.Adapters.Memoizable(memory);
      expect(memoizable.adapterStack()).toEqual("memoizable -> memory");
    });

    it("returns the chain for deeply nested adapters", () => {
      const memory = new Flipper.Adapters.Memory();
      const strict = new Flipper.Adapters.Strict(memory);
      const memoizable = new Flipper.Adapters.Memoizable(strict);
      expect(memoizable.adapterStack()).toEqual("memoizable -> strict -> memory");
    });
  });
});
