import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Car } from "../dummy-app/app/models.js";

import { YAML } from "@blazetrails/ruby-compat/yaml";

describe("Car", () => {
  useTransactionalFixtures();

  it("is expected to be_versioned", () => {
    expect(new Car()).beVersioned();
  });

  describe("changeset", { meta: { versioning: true } }, () => {
    it("has the expected keys (see issue 738)", async () => {
      const car = await Car.createBang({ name: "Alice" });
      await car.update({ name: "Bob" });
      expect([...(await (await car.versions.last())!.changeset())!.keys()]).toContain("name");
    });
  });

  describe("attributes and accessors", { meta: { versioning: true } }, () => {
    it("reifies attributes that are not AR attributes", async () => {
      const car = await Car.create({ name: "Pinto", color: "green" });
      await car.update({ color: "yellow" });
      await car.update({ color: "brown" });
      expect(((await (await car.versions.second())!.reify()) as Car).color).toBe("yellow");
    });

    it("reifies attributes that once were attributes but now just attr_accessor", async () => {
      const car = await Car.create({ name: "Pinto", color: "green" });
      await car.update({ color: "yellow" });
      const changes = PaperTrail.Serializers.YAML.load(
        (await car.versions.last())!.attributes.object as string,
      ) as Map<string | symbol, unknown>;
      changes.set(Symbol.for("topSpeed"), 80);
      await (await car.versions.first())!.update({ object: YAML.dump(changes) });
      await car.reload();
      expect(((await (await car.versions.first())!.reify()) as Car).topSpeed).toBe(80);
    });
  });
});
