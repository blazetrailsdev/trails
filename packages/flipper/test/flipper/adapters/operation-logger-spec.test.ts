import { beforeEach, describe, expect, it } from "vitest";
import type { Adapter } from "../../../lib/adapter.js";
import { type Operation, OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import type { Gate } from "../../../lib/gate.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

describe("Flipper::Adapters::OperationLogger", () => {
  let operations: Operation[];
  let adapter: Adapter;
  let flipper: DSL;
  let subject: OperationLogger;

  beforeEach(() => {
    operations = [];
    adapter = new Flipper.Adapters.Memory();
    flipper = Flipper.new(adapter);
    subject = new OperationLogger(adapter, operations);
  });

  aFlipperAdapter(() => subject);
  anAdapterThatStoresItsSyncVersion(() => subject);

  it("shows itself when inspect", async () => {
    await subject.features();
    const output = subject.inspect();
    expect(output).toMatch(/OperationLogger/);
    expect(output).toMatch(/operation_logger/);
    expect(output).toMatch(/@type="?:?features/);
    expect(output).toMatch(/@adapter=#<Flipper::Adapters::Memory/);
  });

  describe("#get", () => {
    let feature: Feature;
    let result: unknown;

    beforeEach(async () => {
      feature = flipper.get("stats");
      result = await subject.get(feature);
    });

    it("logs operation", () => {
      expect(subject.count("get")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqual(await adapter.get(feature));
    });
  });

  describe("#enable", () => {
    let feature: Feature;
    let gate: Gate;
    let thing: InstanceType<typeof Flipper.Types.Boolean>;
    let result: unknown;

    beforeEach(async () => {
      feature = flipper.get("stats");
      gate = feature.gate("boolean")!;
      thing = new Flipper.Types.Boolean();
      result = await subject.enable(feature, gate, thing);
    });

    it("logs operation", () => {
      expect(subject.count("enable")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqual(await adapter.enable(feature, gate, thing));
    });
  });

  describe("#disable", () => {
    let feature: Feature;
    let gate: Gate;
    let thing: InstanceType<typeof Flipper.Types.Boolean>;
    let result: unknown;

    beforeEach(async () => {
      feature = flipper.get("stats");
      gate = feature.gate("boolean")!;
      thing = new Flipper.Types.Boolean();
      result = await subject.disable(feature, gate, thing);
    });

    it("logs operation", () => {
      expect(subject.count("disable")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqual(await adapter.disable(feature, gate, thing));
    });
  });

  describe("#features", () => {
    let result: Set<string>;

    beforeEach(async () => {
      await flipper.get("stats").enable();
      result = await subject.features();
    });

    it("logs operation", () => {
      expect(subject.count("features")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqual(await adapter.features());
    });
  });

  describe("#add", () => {
    let feature: Feature;
    let result: unknown;

    beforeEach(async () => {
      feature = flipper.get("stats");
      result = await subject.add(feature);
    });

    it("logs operation", () => {
      expect(subject.count("add")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqual(await adapter.add(feature));
    });
  });

  describe("#import", () => {
    let source: Adapter;
    let result: unknown;

    beforeEach(async () => {
      source = new Flipper.Adapters.Memory();
      result = await subject.import(source);
    });

    it("logs operation", () => {
      expect(subject.count("import")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqual(await adapter.import(source));
    });
  });

  describe("#export", () => {
    let result: unknown;

    beforeEach(async () => {
      result = await subject.export({ format: "json", version: 1 });
    });

    it("logs operation", () => {
      expect(subject.count("export")).toBe(1);
    });

    it("returns result", async () => {
      expect(result).toEqualRuby(await adapter.export({ format: "json", version: 1 }));
    });
  });
});
