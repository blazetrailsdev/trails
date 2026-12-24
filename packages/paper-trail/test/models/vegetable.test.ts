import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import type { VersionClass } from "@blazetrails/paper-trail";
import { Vegetable, JsonbVersion } from "../dummy-app/app/models.js";
import { isPostgres } from "../dummy-app/config/database.js";

const versionClass = JsonbVersion as unknown as VersionClass;

describe.runIf(isPostgres() && (await JsonbVersion.tableExists()))("Vegetable", () => {
  useTransactionalFixtures();

  describe("queries of versions", { meta: { versioning: true } }, () => {
    let vegetable: Vegetable;

    beforeEach(async () => {
      vegetable = await Vegetable.create({ name: "Veggie", mass: 1, color: "green" });
      await vegetable.update({ name: "Fidget" });
      await vegetable.update({ name: "Digit" });
      await Vegetable.create({ name: "Cucumber" });
    });

    it("return the vegetable whose name has changed", async () => {
      const result = await Promise.all(
        (await versionClass.whereAttributeChanges("name")).map((version) => version.item),
      );
      expect(result).toInclude(vegetable);
    });

    it("returns the vegetable whose name was Fidget", async () => {
      const result = await Promise.all(
        (await versionClass.whereObjectChangesFrom({ name: "Fidget" })).map(
          (version) => version.item,
        ),
      );
      expect(result).toInclude(vegetable);
    });

    it("returns the vegetable whose name became Digit", async () => {
      const result = await Promise.all(
        (await versionClass.whereObjectChangesTo({ name: "Digit" })).map((version) => version.item),
      );
      expect(result).toInclude(vegetable);
    });

    it("returns the vegetable where the object was named Fidget before it changed", async () => {
      const result = await Promise.all(
        (await versionClass.whereObject({ name: "Fidget" })).map((version) => version.item),
      );
      expect(result).toInclude(vegetable);
    });

    it("returns the vegetable that changed to Fidget", async () => {
      const result = await Promise.all(
        (await versionClass.whereObjectChanges({ name: "Fidget" })).map((version) => version.item),
      );
      expect(result).toInclude(vegetable);
    });
  });
});
