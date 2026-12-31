import { beforeEach, describe, expect, it } from "vitest";
import { DualWrite } from "../../../lib/adapters/dual-write.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Memory, Strict } = Flipper.Adapters;

describe("Flipper::Adapters::DualWrite", () => {
  let localAdapter: OperationLogger;
  let remoteAdapter: OperationLogger;
  let sync: DSL;
  let subject: DualWrite;

  beforeEach(() => {
    localAdapter = new OperationLogger(new Memory());
    remoteAdapter = new OperationLogger(new Memory());
    subject = new DualWrite(localAdapter, remoteAdapter);
    sync = Flipper.new(subject);
  });

  aFlipperAdapter(() => subject);
  anAdapterThatStoresItsSyncVersion(() => subject);

  it("keeps the sync version in the local adapter only", async () => {
    await subject.setSyncVersion(new Flipper.SyncVersion("scope", 10));
    expect(await localAdapter.syncVersion()).toEqual(await subject.syncVersion());
    expect(await remoteAdapter.syncVersion()).toBeNull();
  });

  it("only uses local for #features", async () => {
    await subject.features();
  });

  it("only uses local for #get", async () => {
    await subject.get(sync.get("search"));
  });

  it("only uses local for #get_multi", async () => {
    await subject.getMulti([sync.get("search")]);
  });

  it("only uses local for #get_all", async () => {
    await subject.getAll();
  });

  it("updates remote and local for #add", async () => {
    await subject.add(sync.get("search"));
    expect(remoteAdapter.count("add")).toBe(1);
    expect(localAdapter.count("add")).toBe(1);
  });

  it("updates remote and local for #remove", async () => {
    await subject.remove(sync.get("search"));
    expect(remoteAdapter.count("remove")).toBe(1);
    expect(localAdapter.count("remove")).toBe(1);
  });

  it("updates remote and local for #clear", async () => {
    await subject.clear(sync.get("search"));
    expect(remoteAdapter.count("clear")).toBe(1);
    expect(localAdapter.count("clear")).toBe(1);
  });

  it("updates remote and local for #enable", async () => {
    const feature = sync.get("search");
    await subject.enable(feature, feature.gate("boolean")!, new Flipper.Types.Boolean(true));
    expect(remoteAdapter.count("enable")).toBe(1);
    expect(localAdapter.count("enable")).toBe(1);
  });

  it("updates remote and local for #disable", async () => {
    const feature = sync.get("search");
    await subject.disable(feature, feature.gate("boolean")!, new Flipper.Types.Boolean(false));
    expect(remoteAdapter.count("disable")).toBe(1);
    expect(localAdapter.count("disable")).toBe(1);
  });

  describe("#adapter_stack", () => {
    it("returns the tree representation", () => {
      expect(subject.adapterStack()).toEqual(
        "dual_write(local: operation_logger -> memory, remote: operation_logger -> memory)",
      );
    });

    it("shows nested adapters in the tree", () => {
      const memory = new Memory();
      const strict = new Strict(new Memory());
      const adapter = new DualWrite(memory, strict);
      expect(adapter.adapterStack()).toEqual("dual_write(local: memory, remote: strict -> memory)");
    });
  });
});
