import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const { ActorLimit, Memory } = Flipper.Adapters;

describe("Flipper::Adapters::ActorLimit", () => {
  anAdapterThatStoresItsSyncVersion(() => new ActorLimit(new Memory(), 5));

  const limit = 5;
  const adapter = () => new ActorLimit(new Memory(), limit);

  aFlipperAdapter(adapter);

  describe("#enable", () => {
    let feature: Feature;

    beforeEach(() => {
      feature = Flipper.new(adapter()).get("stats");
    });

    it("fails when limit exceeded", async () => {
      for (let i = 0; i < 5; i++) await feature.enable(new Flipper.Actor(`User;${i}`));

      await expect(feature.enable(new Flipper.Actor("User;6"))).rejects.toThrow(
        ActorLimit.LimitExceeded,
      );
    });

    it("allows enabling an existing actor when the limit is reached", async () => {
      for (let i = 0; i < 5; i++) await feature.enable(new Flipper.Actor(`User;${i}`));

      await expect(feature.enable(new Flipper.Actor("User;0"))).resolves.not.toThrow();
      expect((await feature.actorsValue()).size).toEqual(5);
      expect(await feature.isEnabled(new Flipper.Actor("User;0"))).toBe(true);
    });

    it("allows exceeding limit when in sync mode", async () => {
      for (let i = 0; i < 5; i++) await feature.enable(new Flipper.Actor(`User;${i}`));

      await ActorLimit.withSyncMode(async () => {
        await expect(feature.enable(new Flipper.Actor("User;6"))).resolves.not.toThrow();
      });
    });
  });

  describe(".sync_mode", () => {
    afterEach(() => {
      ActorLimit.syncMode = null;
    });

    it("defaults to nil/falsy", () => {
      expect(ActorLimit.syncMode).toBeFalsy();
    });

    it("can be set and read", () => {
      ActorLimit.syncMode = true;
      expect(ActorLimit.syncMode).toBe(true);
    });
  });

  describe(".with_sync_mode", () => {
    afterEach(() => {
      ActorLimit.syncMode = null;
    });

    it("sets sync_mode to true within block", async () => {
      await ActorLimit.withSyncMode(() => {
        expect(ActorLimit.syncMode).toBe(true);
      });
    });

    it("restores previous value after block", async () => {
      expect(ActorLimit.syncMode).toBeFalsy();
      await ActorLimit.withSyncMode(() => {});
      expect(ActorLimit.syncMode).toBeFalsy();
    });

    it("restores previous value even on exception", async () => {
      await expect(
        ActorLimit.withSyncMode(() => {
          throw new RuntimeError("boom");
        }),
      ).rejects.toThrow("boom");
      expect(ActorLimit.syncMode).toBeFalsy();
    });

    it("returns the block result", async () => {
      const result = await ActorLimit.withSyncMode(() => 42);
      expect(result).toEqual(42);
    });
  });
});
