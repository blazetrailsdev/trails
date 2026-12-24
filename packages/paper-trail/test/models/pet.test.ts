import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Migration } from "@blazetrails/activerecord";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Animal, Cat, Dog, Person, Pet } from "../dummy-app/app/models.js";
import { PaperTrailSpecMigrator } from "../support/paper-trail-spec-migrator.js";

const { Version } = PaperTrail;

describe("Pet", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("baseline test setup", () => {
    expect(new Pet()).beVersioned();
  });

  it("can be reified", async () => {
    const person = await Person.create({ name: "Frank" });
    const dog = await Dog.create({ name: "Snoopy" });
    const cat = await Cat.create({ name: "Garfield" });

    await person.pets.push(await Pet.create({ animal: dog }));
    await person.pets.push(await Pet.create({ animal: cat }));
    await person.update({ name: "Steve" });

    await dog.update({ name: "Beethoven" });
    await cat.update({ name: "Sylvester" });
    await person.update({ name: "Peter" });

    expect(await (await person.reload()).versions.length()).toBe(3);
  });

  describe("when an older version entry's item_type refers to the base_class", () => {
    let cat: Cat;
    let animal: Animal;

    beforeEach(async () => {
      cat = await Cat.create({ name: "Garfield" });
      await cat.update({ name: "Sylvester" });
      await cat.update({ name: "Cheshire" });
      await cat.destroy();

      const versions = Version.order("id");
      await (await versions.second())!.update({ item_subtype: null });

      animal = await Animal.create();
      await animal.update({ name: "Muppets Drummer" });
      await animal.destroy();
      Migration.verbose = true;
    });

    afterEach(() => {
      Migration.verbose = false;
    });

    it("can reify a subclassed item", async () => {
      const versions = Version.order("id");
      expect(await (await versions.second())!.reify()).toBeInstanceOf(Cat);
      expect(await (await versions.third())!.reify()).toBeInstanceOf(Cat);
      expect(await (await versions.fourth())!.reify()).toBeInstanceOf(Cat);
      expect(await (await versions)[5].reify()).toBeInstanceOf(Animal);
      expect(await (await versions)[6].reify()).toBeInstanceOf(Animal);
    });

    it("has a generator that builds migrations to upgrade older entries", async () => {
      expect(await Version.where({ item_subtype: "Cat" }).count()).toBe(3);

      const migrator = new PaperTrailSpecMigrator();
      await expect(() =>
        migrator.generateAndMigrate("paper-trail:update-item-subtype", []),
      ).toOutput(/Associated 1 record to Cat/, "stdout");

      const catVersions = await Version.where({ item_subtype: "Cat" }).order("id").toArray();
      expect(catVersions.length).toBe(4);
      expect(catVersions.map((version) => version.event)).toEqual([
        "create",
        "update",
        "update",
        "destroy",
      ]);

      const animalVersions = await Version.where({ item_subtype: "Animal" }).order("id").toArray();
      expect(animalVersions.length).toBe(3);
      expect(animalVersions.map((version) => version.event)).toEqual([
        "create",
        "update",
        "destroy",
      ]);
    });

    describe("when there was a historical change to inheritance_column", () => {
      beforeEach(() => {
        Animal.inheritanceColumn = "species_xyz";
      });

      afterEach(() => {
        Animal.inheritanceColumn = "species";
      });

      it("no hints given to generator, does not generate the correct migration", async () => {
        const migrator = new PaperTrailSpecMigrator();
        const hints: string[] = [];
        await expect(() =>
          migrator.generateAndMigrate("paper-trail:update-item-subtype", hints),
        ).not.toOutput(/Associated 1 record to Cat/, "stdout");

        expect(await Version.where({ item_subtype: "Cat" }).count()).toBe(3);
        expect(await Version.where({ item_subtype: null, item_id: cat.id }).count()).toBe(1);
      });

      it("giving hints to the generator, updates older entries in a custom way", async () => {
        const catIds = await Version.where({ item_type: "Animal", item_id: cat.id })
          .order("id")
          .pluck("id");
        const migrator = new PaperTrailSpecMigrator();
        const hints = [`Animal(species):${catIds.at(0)}..${catIds.at(-1)}`];
        await expect(() =>
          migrator.generateAndMigrate("paper-trail:update-item-subtype", hints),
        ).toOutput(/Associated 1 record to Cat/, "stdout");

        const catVersions = await cat.versions.order("id").toArray();
        expect(catVersions.length).toBe(4);
        expect(catVersions.map((version) => version.event)).toEqual([
          "create",
          "update",
          "update",
          "destroy",
        ]);

        const animalVersions = await animal.versions.order("id").toArray();
        expect(animalVersions.length).toBe(3);
        expect(animalVersions.map((version) => version.event)).toEqual([
          "create",
          "update",
          "destroy",
        ]);
      });
    });
  });
});
