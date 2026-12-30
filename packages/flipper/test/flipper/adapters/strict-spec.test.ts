import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { beforeEach, describe, expect, it } from "vitest";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";
import { captureOutput } from "../../support/spec-helpers.js";

const { Memory, Strict } = Flipper.Adapters;

describe("Flipper::Adapters::Strict", () => {
  let subject: InstanceType<typeof Strict>;
  let flipper: DSL;
  let feature: Feature;

  function use(newSubject: () => InstanceType<typeof Strict>): void {
    beforeEach(() => {
      subject = newSubject();
      flipper = Flipper.new(subject);
      feature = flipper.get("unknown");
    });
  }

  aFlipperAdapter(() => new Strict(new Memory(), "noop"));

  anAdapterThatStoresItsSyncVersion(() => new Strict(new Memory(), "noop"));

  for (const handler of [true, "raise"]) {
    describe(`handler = ${handler}`, () => {
      use(() => new Strict(new Memory(), handler));

      describe("#get", () => {
        it("raises an error for unknown feature", async () => {
          await expect(subject.get(feature)).rejects.toThrow(Strict.NotFound);
        });
      });

      describe("#get_multi", () => {
        it("raises an error for unknown feature", async () => {
          await expect(subject.getMulti([feature])).rejects.toThrow(Strict.NotFound);
        });
      });

      describe("#add", () => {
        it("raises an error for unknown feature", async () => {
          await expect(subject.add(feature)).rejects.toThrow(Strict.NotFound);
        });
      });
    });
  }

  describe("handler = :warn", () => {
    use(() => new Strict(new Memory(), "warn"));

    describe("#get", () => {
      it("warns for unknown feature", async () => {
        expect(await captureOutput(() => subject.get(feature))).toMatch(
          /Could not find feature "unknown"/,
        );
      });
    });

    describe("#get_multi", () => {
      it("warns for unknown feature", async () => {
        expect(await captureOutput(() => subject.getMulti([feature]))).toMatch(
          /Could not find feature "unknown"/,
        );
      });
    });

    describe("#add", () => {
      it("warns for unknown feature", async () => {
        expect(await captureOutput(() => subject.add(feature))).toMatch(
          /Could not find feature "unknown"/,
        );
      });
    });
  });

  describe("handler = Block", () => {
    let unknownFeatures: string[];
    use(() => {
      unknownFeatures = [];
      return new Strict(new Memory(), null, (feature) => unknownFeatures.push(feature.key));
    });

    describe("#get", () => {
      it("calls block for unknown feature", async () => {
        await subject.get(feature);
        expect(unknownFeatures).toEqual(["unknown"]);
      });
    });

    describe("#get_multi", () => {
      it("calls block for unknown feature", async () => {
        await subject.getMulti([flipper.get("foo"), flipper.get("bar")]);
        expect(unknownFeatures).toEqual(["foo", "bar"]);
      });
    });

    describe("#add", () => {
      it("calls block for unknown feature", async () => {
        await subject.add(feature);
        expect(unknownFeatures).toEqual(["unknown"]);
      });
    });
  });

  describe(".with_sync_mode", () => {
    use(() => new Strict(new Memory(), "raise"));

    it("bypasses strict checks for add", async () => {
      await Strict.withSyncMode(async () => {
        await expect(subject.add(feature)).resolves.not.toThrow();
      });
    });

    it("bypasses strict checks for get", async () => {
      await Strict.withSyncMode(async () => {
        await expect(subject.get(feature)).resolves.not.toThrow();
      });
    });

    it("bypasses strict checks for get_multi", async () => {
      await Strict.withSyncMode(async () => {
        await expect(subject.getMulti([feature])).resolves.not.toThrow();
      });
    });

    it("restores previous sync mode after block", async () => {
      await Strict.withSyncMode(() => {});
      await expect(subject.add(feature)).rejects.toThrow(Strict.NotFound);
    });

    it("restores previous sync mode even on error", async () => {
      try {
        await Strict.withSyncMode(() => {
          throw new RuntimeError("boom");
        });
      } catch (error) {
        if (!(error instanceof RuntimeError)) throw error;
      }
      await expect(subject.add(feature)).rejects.toThrow(Strict.NotFound);
    });
  });

  describe(".adding", () => {
    use(() => new Strict(new Memory(), "raise"));

    it("lets add create the feature being added", async () => {
      await Strict.adding(feature.key, async () => {
        await expect(subject.add(feature)).resolves.not.toThrow();
      });
      expect(await subject.features()).toEqualRuby(new Set([feature.key]));
    });

    it("keeps other features and reads strict", async () => {
      const other = flipper.get("other");
      await Strict.adding(feature.key, async () => {
        await expect(subject.add(other)).rejects.toThrow(Strict.NotFound);
        await expect(subject.get(other)).rejects.toThrow(Strict.NotFound);
        await expect(subject.getMulti([other])).rejects.toThrow(Strict.NotFound);
      });
    });

    it("restores the previous key after the block, even on error", async () => {
      try {
        await Strict.adding(feature.key, () => {
          throw new RuntimeError("boom");
        });
      } catch (error) {
        if (!(error instanceof RuntimeError)) throw error;
      }
      await expect(subject.add(feature)).rejects.toThrow(Strict.NotFound);
    });
  });
});
