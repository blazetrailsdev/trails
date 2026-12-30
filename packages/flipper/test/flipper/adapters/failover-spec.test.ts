import { NetworkError } from "@blazetrails/dalli";
import { ConnectionError } from "@blazetrails/redis";
import { ReadTimeout } from "@blazetrails/ruby-compat/net/protocol";
import { PStore } from "@blazetrails/ruby-compat/pstore";
import { SyntaxError } from "@blazetrails/ruby-compat/syntax-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Failover } from "../../../lib/adapters/failover.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Instrumented, Memory, Strict } = Flipper.Adapters;
type Options = ConstructorParameters<typeof Failover>[2];

describe("Flipper::Adapters::Failover", () => {
  let primary: InstanceType<typeof Memory>;
  let secondary: InstanceType<typeof Memory>;
  let subject: Failover;
  let flipper: DSL;

  function build(options: Options = {}): Failover {
    subject = new Failover(primary, secondary, options);
    flipper = Flipper.new(subject);
    return subject;
  }

  beforeEach(() => {
    primary = new Memory();
    secondary = new Memory();
    build();
  });

  describe("when the primary is a functioning adapter", () => {
    aFlipperAdapter(() => subject);
    anAdapterThatStoresItsSyncVersion(() => subject);

    it("records the sync version in the primary only", async () => {
      await subject.setSyncVersion(new Flipper.SyncVersion("scope", 10));
      expect(await primary.syncVersion()).toEqual(await subject.syncVersion());
      expect(await secondary.syncVersion()).toBeNull();
    });

    describe("when dual_write is enabled for the sync version", () => {
      beforeEach(() => {
        build({ dualWrite: true });
      });

      it("records the sync version in both adapters", async () => {
        await subject.setSyncVersion(new Flipper.SyncVersion("scope", 10));
        expect(await primary.syncVersion()).toEqual(await subject.syncVersion());
        expect(await secondary.syncVersion()).toEqual(await subject.syncVersion());
      });
    });

    it("should not call the secondary", async () => {
      const features = vi.spyOn(secondary, "features");
      await subject.features();
      expect(features).not.toHaveBeenCalled();
    });

    it("should not write to secondary", async () => {
      const add = vi.spyOn(secondary, "add");
      const enable = vi.spyOn(secondary, "enable");

      await flipper.get("flag").enable();
      expect(add).not.toHaveBeenCalled();
      expect(enable).not.toHaveBeenCalled();
    });

    describe("when dual_write is enabled", () => {
      beforeEach(() => {
        Flipper.unregisterGroups();
        build({ dualWrite: true });
      });

      aFlipperAdapter(() => subject);

      it("writes to both primary and secondary", async () => {
        const primaryAdd = vi.spyOn(primary, "add");
        const primaryEnable = vi.spyOn(primary, "enable");

        const secondaryAdd = vi.spyOn(secondary, "add");
        const secondaryEnable = vi.spyOn(secondary, "enable");

        await flipper.get("flag").enable();
        expect(primaryAdd).toHaveBeenCalledOnce();
        expect(primaryEnable).toHaveBeenCalledOnce();
        expect(secondaryAdd).toHaveBeenCalledOnce();
        expect(secondaryEnable).toHaveBeenCalledOnce();
      });
    });
  });

  describe("when primary fails during read operations", () => {
    beforeEach(() => {
      vi.spyOn(primary, "features").mockRejectedValue(new ConnectionError());
      vi.spyOn(primary, "get").mockRejectedValue(new NetworkError());
    });

    it("fails over to the secondary adapter for the sync version", async () => {
      vi.spyOn(primary, "syncVersion").mockRejectedValue(new ConnectionError());
      await secondary.setSyncVersion(new Flipper.SyncVersion("scope", 10));
      expect(await subject.syncVersion()).toEqual(await secondary.syncVersion());
    });

    it("fails over to the secondary adapter for reads", async () => {
      const features = vi.spyOn(secondary, "features");
      await subject.features();
      expect(features).toHaveBeenCalledOnce();

      await flipper.get("flag").enable();
      const get = vi.spyOn(secondary, "get");
      await flipper.get("flag").isEnabled();
      expect(get).toHaveBeenCalledOnce();
    });

    describe("when dual_write is enabled", () => {
      beforeEach(() => {
        build({ dualWrite: true });
      });

      aFlipperAdapter(() => subject);
    });
  });

  describe("when primary fails during write operations", () => {
    beforeEach(() => {
      vi.spyOn(primary, "add").mockRejectedValue(new PStore.Error());
      build({ dualWrite: true });
    });

    it("fails and does not write to secondary adapter", async () => {
      const add = vi.spyOn(secondary, "add");
      const enable = vi.spyOn(secondary, "enable");

      await expect(flipper.get("flag").enable()).rejects.toThrow(PStore.Error);
      expect(add).not.toHaveBeenCalled();
      expect(enable).not.toHaveBeenCalled();
    });
  });

  describe("when primary is instrumented and fails", () => {
    it("logs the raised exception", async () => {
      const memoryAdapter = new Memory();
      vi.spyOn(memoryAdapter, "get").mockRejectedValue(new ReadTimeout());
      const instrumenter = new Flipper.Instrumenters.Memory();
      const primary = new Instrumented(memoryAdapter, { instrumenter });
      const flipper = Flipper.new(new Failover(primary, secondary));

      await flipper.get("flag").isEnabled();

      expect(instrumenter.events.length).toBe(1);

      const payload = instrumenter.events[0].payload;
      expect(Object.keys(payload)).toEqual(
        expect.arrayContaining(["exception", "exception_object"]),
      );
      expect(payload.exception_object).toBeInstanceOf(ReadTimeout);
    });
  });

  describe("when adapter raises a SyntaxError", () => {
    beforeEach(() => {
      vi.spyOn(primary, "features").mockRejectedValue(new SyntaxError());
    });

    it("does not rescue this type by default", async () => {
      await expect(subject.features()).rejects.toThrow(SyntaxError);
    });

    describe("when Failover adapter is configured to catch SyntaxError", () => {
      it("fails over to secondary adapter", async () => {
        build({ errors: [SyntaxError] });
        const features = vi.spyOn(secondary, "features");
        await subject.features();
        expect(features).toHaveBeenCalledOnce();
      });
    });
  });

  describe("#adapter_stack", () => {
    it("returns the tree representation", () => {
      expect(subject.adapterStack()).toEqual("failover(primary: memory, secondary: memory)");
    });

    it("shows nested adapters in the tree", () => {
      const strictPrimary = new Strict(primary);
      const adapter = new Failover(strictPrimary, secondary);
      expect(adapter.adapterStack()).toEqual(
        "failover(primary: strict -> memory, secondary: memory)",
      );
    });
  });
});
