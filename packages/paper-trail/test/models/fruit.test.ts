import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Fruit, JsonVersion } from "../dummy-app/app/models.js";
import { isPostgres } from "../dummy-app/config/database.js";

describe.runIf(isPostgres() && (await JsonVersion.tableExists()))(
  "Fruit",
  { meta: { versioning: true } },
  () => {
    useTransactionalFixtures();

    describe("have_a_version_with_changes matcher", () => {
      it("works with Fruit because Fruit uses JsonVersion", async () => {
        const banana = await Fruit.createBang({ color: "Red", name: "Banana" });
        await banana.updateBang({ color: "Yellow" });
        await expect(banana).haveAVersionWithChanges({ color: "Yellow" });
        await expect(banana).not.haveAVersionWithChanges({ color: "Pink" });
        await expect(banana).not.haveAVersionWithChanges({ color: "Yellow", name: "Kiwi" });
      });
    });

    describe("queries of versions", { meta: { versioning: true } }, () => {
      let fruit: Fruit;

      beforeEach(async () => {
        fruit = await Fruit.create({ name: "Apple", mass: 1, color: "green" });
        await Fruit.create({ name: "Pear" });
        await fruit.update({ name: "Fidget" });
        await fruit.update({ name: "Digit" });
      });

      it("return the fruit whose name has changed", async () => {
        const result = await Promise.all(
          (await JsonVersion.whereAttributeChanges("name")).map((version) => version.item),
        );
        expect(result).toInclude(fruit);
      });

      it("returns the fruit whose name was Fidget", async () => {
        const result = await Promise.all(
          (await JsonVersion.whereObjectChangesFrom({ name: "Fidget" })).map(
            (version) => version.item,
          ),
        );
        expect(result).toInclude(fruit);
      });

      it("returns the fruit whose name became Digit", async () => {
        const result = await Promise.all(
          (await JsonVersion.whereObjectChangesTo({ name: "Digit" })).map(
            (version) => version.item,
          ),
        );
        expect(result).toInclude(fruit);
      });

      it("returns the fruit where the object was named Fidget before it changed", async () => {
        const result = await Promise.all(
          (await JsonVersion.whereObject({ name: "Fidget" })).map((version) => version.item),
        );
        expect(result).toInclude(fruit);
      });

      it("returns the fruit that changed to Fidget", async () => {
        const result = await Promise.all(
          (await JsonVersion.whereObjectChanges({ name: "Fidget" })).map((version) => version.item),
        );
        expect(result).toInclude(fruit);
      });
    });
  },
);
