import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Plant, Tomato } from "../dummy-app/app/models.js";

describe("Plant", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("baseline test setup", () => {
    expect(new Plant()).beVersioned();
    expect(Plant.inheritanceColumn).toBe("species");
  });

  describe("#descends_from_active_record?", () => {
    it("returns true, meaning that Animal is not an STI subclass", () => {
      expect(Plant.isDescendsFromActiveRecord()).toBe(true);
    });
  });

  it("works with non standard STI column contents", async () => {
    const plant = await Plant.create();
    await plant.destroy();

    const tomato = await Tomato.create();
    await tomato.destroy();

    let reified = (await (await plant.versions.last())!.reify())!;
    expect(reified.constructor).toBe(Plant);

    reified = (await (await tomato.versions.last())!.reify())!;
    expect(reified.constructor).toBe(Tomato);
  });
});
