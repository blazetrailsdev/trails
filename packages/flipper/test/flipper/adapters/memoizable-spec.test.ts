import { hashAref } from "@blazetrails/ruby-compat/hash";
import { beforeEach, describe, expect, it } from "vitest";
import type { FeaturesHash, GatesHash } from "../../../lib/adapter.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Memory, Memoizable } = Flipper.Adapters;
const describedClass = Memoizable;

const gatesOf = (features: FeaturesHash, key: string) => hashAref(features, key) as GatesHash;
const keysOf = (features: FeaturesHash) => [...(features as Map<string, unknown>).keys()];

describe("Flipper::Adapters::Memoizable", () => {
  const featuresKey = "flipper_features";
  let adapter: InstanceType<typeof Memory>;
  let flipper: DSL;
  let cache: Record<string, unknown>;
  let subject: InstanceType<typeof Memoizable>;

  beforeEach(() => {
    adapter = new Memory();
    flipper = Flipper.new(adapter);
    cache = {};
    subject = new describedClass(adapter, cache);
  });

  const memoizeBeforeEach = (value: boolean) =>
    beforeEach(() => {
      subject.memoize = value;
    });

  aFlipperAdapter(() => subject);
  anAdapterThatStoresItsSyncVersion(() => subject);

  describe("#name", () => {
    it("is instrumented", () => {
      expect(subject.name).toBe("memoizable");
    });
  });

  describe("#memoize=", () => {
    it("sets value", () => {
      subject.memoize = true;
      expect(subject.isMemoizing()).toEqual(true);

      subject.memoize = false;
      expect(subject.isMemoizing()).toEqual(false);
    });

    it("clears the local cache", () => {
      subject.cache["some"] = "thing";
      subject.memoize = true;
      expect(subject.cache).toBeEmpty();
    });
  });

  describe("#memoizing?", () => {
    it("returns true if enabled", () => {
      subject.memoize = true;
      expect(subject.isMemoizing()).toEqual(true);
    });

    it("returns false if disabled", () => {
      subject.memoize = false;
      expect(subject.isMemoizing()).toEqual(false);
    });
  });

  describe("#get", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("memoizes feature", async () => {
        const feature = flipper.get("stats");
        const result = await subject.get(feature);
        expect(cache[`feature/${feature.key}`]).toBe(result);
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        const feature = flipper.get("stats");
        const result = await subject.get(feature);
        const adapterResult = await adapter.get(feature);
        expect(result).toEqual(adapterResult);
      });
    });
  });

  describe("#get_multi", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("memoizes features", async () => {
        const names = ["stats", "shiny"];
        const features = names.map((name) => flipper.get(name));
        const results = await subject.getMulti(features);
        for (const feature of features) {
          expect(cache[`feature/${feature.key}`] ?? null).not.toBeNull();
          expect(cache[`feature/${feature.key}`]).toBe(results[feature.key]);
        }
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        const names = ["stats", "shiny"];
        const features = names.map((name) => flipper.get(name));
        const result = await subject.getMulti(features);
        const adapterResult = await adapter.getMulti(features);
        expect(result).toEqual(adapterResult);
      });
    });
  });

  describe("#get_all", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("memoizes features", async () => {
        const names = ["stats", "shiny"];
        const features = names.map((name) => flipper.get(name));
        for (const feature of features) await feature.enable();
        const results = await subject.getAll();
        for (const feature of features) {
          expect(cache[`feature/${feature.key}`] ?? null).not.toBeNull();
          expect(cache[`feature/${feature.key}`]).toBe(hashAref(results, feature.key));
        }
        expect(cache[featuresKey]).toEqual(new Set(names));
      });

      it("only calls get_all once for memoized adapter", async () => {
        const adapter = new OperationLogger(new Memory());
        const cache = {};
        const instance = new describedClass(adapter, cache);
        instance.memoize = true;

        await instance.getAll();
        expect(adapter.count("getAll")).toBe(1);

        await instance.getAll();
        expect(adapter.count("getAll")).toBe(1);
      });

      it("reloads all features after adding or removing a feature", async () => {
        const first = flipper.get("first");
        const second = flipper.get("second");
        await subject.add(first);
        await subject.getAll();

        await subject.add(second);
        expect(keysOf(await subject.getAll()).sort()).toEqual(["first", "second"]);

        await subject.remove(first);
        expect(keysOf(await subject.getAll())).toEqual(["second"]);
      });

      it("reloads gate values after changing a preloaded feature", async () => {
        const feature = flipper.get("stats");
        const gate = feature.gate("boolean")!;
        await subject.add(feature);
        await subject.getAll();

        await subject.enable(feature, gate, new Flipper.Types.Boolean());
        expect(gatesOf(await subject.getAll(), feature.key).boolean).toEqual("true");

        await subject.disable(feature, gate, new Flipper.Types.Boolean());
        expect(gatesOf(await subject.getAll(), feature.key).boolean ?? null).toBeNull();

        await subject.clear(feature);
        expect(hashAref(await subject.getAll(), feature.key)).toEqual(subject.defaultConfig());
      });

      it("returns default_config for unknown feature keys", async () => {
        const first = await subject.getAll();
        expect(hashAref(first, "doesntexist")).toEqual(subject.defaultConfig());

        const second = await subject.getAll();
        expect(hashAref(second, "doesntexist")).toEqual(subject.defaultConfig());
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        const names = ["stats", "shiny"];
        for (const name of names) await flipper.get(name).enable();
        const result = await subject.getAll();
        const adapterResult = await adapter.getAll();
        expect(result).toEqual(adapterResult);
      });

      it("calls get_all every time for memoized adapter", async () => {
        const adapter = new OperationLogger(new Memory());
        const cache = {};
        const instance = new describedClass(adapter, cache);
        instance.memoize = false;

        await instance.getAll();
        expect(adapter.count("getAll")).toBe(1);

        await instance.getAll();
        expect(adapter.count("getAll")).toBe(2);
      });

      it("returns nil for unknown feature keys", async () => {
        const first = await subject.getAll();
        expect(hashAref(first, "doesntexist")).toBeNull();

        const second = await subject.getAll();
        expect(hashAref(second, "doesntexist")).toBeNull();
      });
    });
  });

  describe("#enable", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("unmemoizes feature", async () => {
        const feature = flipper.get("stats");
        const gate = feature.gate("boolean")!;
        cache[`feature/${feature.key}`] = { some: "thing" };
        await subject.enable(feature, gate, new Flipper.Types.Boolean());
        expect(cache[`feature/${feature.key}`] ?? null).toBeNull();
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        const feature = flipper.get("stats");
        const gate = feature.gate("boolean")!;
        const result = await subject.enable(feature, gate, new Flipper.Types.Boolean());
        const adapterResult = await adapter.enable(feature, gate, new Flipper.Types.Boolean());
        expect(result).toEqual(adapterResult);
      });
    });
  });

  describe("#disable", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("unmemoizes feature", async () => {
        const feature = flipper.get("stats");
        const gate = feature.gate("boolean")!;
        cache[`feature/${feature.key}`] = { some: "thing" };
        await subject.disable(feature, gate, new Flipper.Types.Boolean());
        expect(cache[`feature/${feature.key}`] ?? null).toBeNull();
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        const feature = flipper.get("stats");
        const gate = feature.gate("boolean")!;
        const result = await subject.disable(feature, gate, new Flipper.Types.Boolean());
        const adapterResult = await adapter.disable(feature, gate, new Flipper.Types.Boolean());
        expect(result).toEqual(adapterResult);
      });
    });
  });

  describe("#import", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("unmemoizes features", async () => {
        cache["foo"] = "bar";
        await flipper.get("stats").enable();
        await flipper.get("search").disable();
        await subject.import(new Memory());
        expect(cache).toBeEmpty();
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("does not unmemoize features", async () => {
        cache["foo"] = "bar";
        await flipper.get("stats").enable();
        await flipper.get("search").disable();
        await subject.import(new Memory());
        expect(cache).not.toBeEmpty();
      });
    });
  });

  describe("#features", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("memoizes features", async () => {
        await flipper.get("stats").enable();
        await flipper.get("search").disable();
        const result = await subject.features();
        expect(cache[featuresKey]).toBe(result);
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        expect(await subject.features()).toEqual(await adapter.features());
      });
    });
  });

  describe("#add", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("unmemoizes the known features", async () => {
        cache[featuresKey] = { some: "thing" };
        await subject.add(flipper.get("stats"));
        expect(cache).toBeEmpty();
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        expect(await subject.add(flipper.get("stats"))).toEqual(
          await adapter.add(flipper.get("stats")),
        );
      });
    });
  });

  describe("#remove", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("unmemoizes the known features", async () => {
        cache[featuresKey] = { some: "thing" };
        await subject.remove(flipper.get("stats"));
        expect(cache).toBeEmpty();
      });

      it("unmemoizes the feature", async () => {
        const feature = flipper.get("stats");
        cache[`feature/${feature.key}`] = { some: "thing" };
        await subject.remove(feature);
        expect(cache[`feature/${feature.key}`] ?? null).toBeNull();
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        expect(await subject.remove(flipper.get("stats"))).toEqual(
          await adapter.remove(flipper.get("stats")),
        );
      });
    });
  });

  describe("#clear", () => {
    describe("with memoization enabled", () => {
      memoizeBeforeEach(true);
      it("unmemoizes feature", async () => {
        const feature = flipper.get("stats");
        cache[`feature/${feature.key}`] = { some: "thing" };
        await subject.clear(feature);
        expect(cache[`feature/${feature.key}`] ?? null).toBeNull();
      });
    });

    describe("with memoization disabled", () => {
      memoizeBeforeEach(false);
      it("returns result", async () => {
        const feature = flipper.get("stats");
        expect(await subject.clear(feature)).toEqual(await adapter.clear(feature));
      });
    });
  });
});
