import { IOError } from "@blazetrails/ruby-compat/io-error";
import { SyntaxError } from "@blazetrails/ruby-compat/syntax-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Failsafe } from "../../../lib/adapters/failsafe.js";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { Memory, Wrapper } = Flipper.Adapters;

describe("Flipper::Adapters::Failsafe", () => {
  let memoryAdapter: InstanceType<typeof Memory>;
  let subject: Failsafe;
  let flipper: DSL;

  function build(options: ConstructorParameters<typeof Failsafe>[1] = {}): void {
    memoryAdapter = new Memory();
    subject = new Failsafe(memoryAdapter, options);
    flipper = Flipper.new(subject);
  }

  beforeEach(() => {
    build();
  });

  aFlipperAdapter(() => subject);
  anAdapterThatStoresItsSyncVersion(() => subject);

  describe("when disaster strikes", () => {
    let feature: Feature;

    async function strike(): Promise<void> {
      feature = new Flipper.Feature("my_feature", subject);
      expect(await flipper.get(feature.name).enable()).toBe(true);

      for (const methodName of Wrapper.METHODS) {
        vi.spyOn(memoryAdapter, methodName).mockRejectedValue(new IOError());
      }
    }

    beforeEach(strike);

    it("expect(subject.features).to eq(Set.new)", async () => {
      expect(await subject.features()).toEqualRuby(new Set());
    });
    it("expect(feature.add).to eq(false)", async () => {
      expect(await feature.add()).toEqual(false);
    });
    it("expect(feature.remove).to eq(false)", async () => {
      expect(await feature.remove()).toEqual(false);
    });
    it("expect(feature.clear).to eq(false)", async () => {
      expect(await feature.clear()).toEqual(false);
    });
    it("expect(subject.get(feature)).to eq({})", async () => {
      expect(await subject.get(feature)).toEqual({});
    });
    it("expect(subject.get_multi([feature])).to eq({})", async () => {
      expect(await subject.getMulti([feature])).toEqual({});
    });
    it("expect(subject.get_all).to eq({})", async () => {
      expect(await subject.getAll()).toEqual({});
    });
    it("expect(feature.enable).to eq(false)", async () => {
      expect(await feature.enable()).toEqual(false);
    });
    it("expect(feature.disable).to eq(false)", async () => {
      expect(await feature.disable()).toEqual(false);
    });
    it("expect(subject.sync_version).to be_nil", async () => {
      expect(await subject.syncVersion()).toBeNull();
    });
    it('expect(subject.sync_version = Flipper::SyncVersion.new("scope", 10)).to be_a(Flipper::SyncVersion)', async () => {
      const version = new Flipper.SyncVersion("scope", 10);
      await subject.setSyncVersion(version);
      expect(version).toBeInstanceOf(Flipper.SyncVersion);
    });

    describe("when used via Flipper", () => {
      it("expect(flipper.features).to eq(Set.new)", async () => {
        expect(await flipper.features()).toEqualRuby(new Set());
      });
      it("expect(flipper[feature.name].enabled?).to eq(false)", async () => {
        expect(await flipper.get(feature.name).isEnabled()).toEqual(false);
      });
      it("expect(flipper[feature.name].enable).to eq(false)", async () => {
        expect(await flipper.get(feature.name).enable()).toEqual(false);
      });
      it("expect(flipper[feature.name].disable).to eq(false)", async () => {
        expect(await flipper.get(feature.name).disable()).toEqual(false);
      });
    });

    describe("when there is a syntax error", () => {
      const test = () => flipper.get(feature.name).isEnabled();

      beforeEach(() => {
        vi.spyOn(memoryAdapter, "get").mockRejectedValue(new SyntaxError());
      });

      it("does not catch this type of error", async () => {
        await expect(test()).rejects.toThrow(SyntaxError);
      });

      describe("when configured to catch SyntaxError", () => {
        beforeEach(async () => {
          build({ errors: [SyntaxError] });
          await strike();
          vi.spyOn(memoryAdapter, "get").mockRejectedValue(new SyntaxError());
        });

        it("expect(test).to eq(false)", async () => {
          expect(await test()).toEqual(false);
        });
      });
    });
  });
});
