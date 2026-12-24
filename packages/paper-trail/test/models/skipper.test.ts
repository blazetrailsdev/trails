import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Skipper } from "../dummy-app/app/models.js";
import { timeZoneLocal } from "../support/time.js";

describe("Skipper", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  const t1 = () => timeZoneLocal(2015, 7, 15, 20, 34, 0);
  const t2 = () => timeZoneLocal(2015, 7, 15, 20, 34, 30);

  it("is expected to be versioned", () => {
    expect(new Skipper()).beVersioned();
  });

  describe("#update!", { meta: { versioning: true } }, () => {
    describe("when updating a skipped attribute", () => {
      it("does not create a version", async () => {
        const skipper = await Skipper.createBang({ another_timestamp: t1() });
        await expect(() => skipper.updateBang({ another_timestamp: t2() })).not.toChange(() =>
          skipper.versions.length(),
        );
      });
    });
  });

  describe("#touch", () => {
    it("does not create a version for skipped attributes", async () => {
      const skipper = await Skipper.createBang({ another_timestamp: t1() });
      await expect(() => skipper.touch("another_timestamp", { time: t2().toTime() })).not.toChange(
        () => skipper.versions.length(),
      );
    });

    it("does not create a version for ignored attributes", async () => {
      const skipper = await Skipper.createBang({ created_at: t1() });
      await expect(() => skipper.touch("created_at", { time: t2().toTime() })).not.toChange(() =>
        skipper.versions.length(),
      );
    });

    it("creates a version for non-skipped timestamps", async () => {
      const skipper = await Skipper.createBang();
      await expect(() => skipper.touch()).toChange(() => skipper.versions.length());
    });
  });

  describe("#reify", () => {
    describe("without preserve (default)", () => {
      it("has no timestamp", async () => {
        let skipper = await Skipper.createBang({ another_timestamp: t1() });
        await skipper.updateBang({ another_timestamp: t2(), name: "Foobar" });
        skipper = (await (await skipper.versions.last())!.reify()) as Skipper;
        expect(skipper.another_timestamp).toBeNull();
      });
    });

    describe("with preserve", () => {
      it("preserves its timestamp", async () => {
        let skipper = await Skipper.createBang({ another_timestamp: t1() });
        await skipper.updateBang({ another_timestamp: t2(), name: "Foobar" });
        skipper = (await (await skipper.versions.last())!.reify({
          unversionedAttributes: "preserve",
        })) as Skipper;
        expect(skipper.another_timestamp).toEqualRuby(t2());
      });
    });
  });
});
