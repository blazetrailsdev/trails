import { beforeEach, describe, expect, it } from "vitest";
import type { Adapter } from "../../../lib/adapter.js";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import type { Gate } from "../../../lib/gate.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Instrumented } = Flipper.Adapters;

describe("Flipper::Adapters::Instrumented", () => {
  let instrumenter: InstanceType<typeof Flipper.Instrumenters.Memory>;
  let adapter: Adapter;
  let flipper: DSL;
  let feature: Feature;
  let gate: Gate;
  let thing: InstanceType<typeof Flipper.Types.PercentageOfActors>;
  let subject: InstanceType<typeof Instrumented>;

  beforeEach(() => {
    instrumenter = new Flipper.Instrumenters.Memory();
    adapter = new Flipper.Adapters.Memory();
    flipper = Flipper.new(adapter);
    feature = flipper.get("stats");
    gate = feature.gate("percentage_of_actors")!;
    thing = new Flipper.Types.PercentageOfActors(22);
    subject = new Instrumented(adapter, { instrumenter });
  });

  aFlipperAdapter(() => subject);
  anAdapterThatStoresItsSyncVersion(() => subject);

  describe("#sync_version", () => {
    it("records the instrumentation", async () => {
      const version = new Flipper.SyncVersion("scope", 10);
      await subject.setSyncVersion(version);
      expect(await subject.syncVersion()).toEqual(version);

      const [write, read] = instrumenter.events.slice(-2);
      expect(write.payload).toInclude({
        operation: "set_sync_version",
        adapter_name: "memory",
        version,
      });
      expect(read.payload).toInclude({
        operation: "sync_version",
        adapter_name: "memory",
        result: version,
      });
    });
  });

  describe("#name", () => {
    it("is instrumented", () => {
      expect(subject.name).toBe("instrumented");
    });
  });

  describe("#get", () => {
    it("records instrumentation", async () => {
      const result = await subject.get(feature);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("get");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_name).toEqual("stats");
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#get_multi", () => {
    it("records instrumentation", async () => {
      const result = await subject.getMulti([feature]);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("get_multi");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_names).toEqual(["stats"]);
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#enable", () => {
    it("records instrumentation", async () => {
      const result = await subject.enable(feature, gate, thing);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("enable");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_name).toEqual("stats");
      expect(event!.payload.gate_name).toEqual("percentage_of_actors");
      expect(event!.payload.thing_value).toEqual(22);
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#disable", () => {
    it("records instrumentation", async () => {
      const result = await subject.disable(feature, gate, thing);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("disable");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_name).toEqual("stats");
      expect(event!.payload.gate_name).toEqual("percentage_of_actors");
      expect(event!.payload.thing_value).toEqual(22);
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#add", () => {
    it("records instrumentation", async () => {
      const result = await subject.add(feature);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("add");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_name).toEqual("stats");
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#remove", () => {
    it("records instrumentation", async () => {
      const result = await subject.remove(feature);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("remove");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_name).toEqual("stats");
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#clear", () => {
    it("records instrumentation", async () => {
      const result = await subject.clear(feature);

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("clear");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.feature_name).toEqual("stats");
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#features", () => {
    it("records instrumentation", async () => {
      const result = await subject.features();

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("features");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#import", () => {
    it("records instrumentation", async () => {
      const result = await subject.import(new Flipper.Adapters.Memory());

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("import");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.result).toBe(result);
    });
  });

  describe("#export", () => {
    it("records instrumentation", async () => {
      const result = await subject.export({ format: "json", version: 1 });

      const event = instrumenter.events.at(-1) ?? null;
      expect(event).not.toBeNull();
      expect(event!.name).toEqual("adapter_operation.flipper");
      expect(event!.payload.operation).toEqual("export");
      expect(event!.payload.adapter_name).toEqual("memory");
      expect(event!.payload.format).toBe("json");
      expect(event!.payload.version).toBe(1);
      expect(event!.payload.result).toBe(result);
    });
  });
});
