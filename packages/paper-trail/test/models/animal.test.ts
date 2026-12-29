import { toH } from "@blazetrails/ruby-compat/array";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Logger } from "@blazetrails/activesupport";
import { PaperTrail, type VersionRecord } from "@blazetrails/paper-trail";
import { Animal, Cat, Dog, NamelessAnimal } from "../dummy-app/app/models.js";

describe("Animal", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("baseline test setup", () => {
    expect(new Animal()).beVersioned();
    expect(Animal.inheritanceColumn).toBe("species");
  });

  describe("#descends_from_active_record?", () => {
    it("returns true, meaning that Animal is not an STI subclass", () => {
      expect(Animal.isDescendsFromActiveRecord()).toBe(true);
    });
  });

  it("works with custom STI inheritance column", async () => {
    const animal = await Animal.create({ name: "Animal" });
    await animal.update({ name: "Animal from the Muppets" });
    await animal.update({ name: "Animal Muppet" });
    await animal.destroy();

    const dog = await Dog.create({ name: "Snoopy" });
    await dog.update({ name: "Scooby" });
    await dog.update({ name: "Scooby Doo" });
    await dog.destroy();

    const cat = await Cat.create({ name: "Garfield" });
    await cat.update({ name: "Garfield (I hate Mondays)" });
    await cat.update({ name: "Garfield The Cat" });
    await cat.destroy();

    expect(await PaperTrail.Version.count()).toBe(12);
    expect(await animal.versions.count()).toBe(4);
    expect(await (await animal.versions.first())!.reify()).toBeNull();
    for (const v of (await animal.versions.toArray()).slice(1)) {
      expect((await v.reify())!.constructor.name).toBe("Animal");
    }

    const dogVersions = PaperTrail.Version.where({ item_id: dog.id }).order("created_at");
    expect(await dogVersions.count()).toBe(4);
    expect(await (await dogVersions.first())!.reify()).toBeNull();
    expect(
      await Promise.all(
        (await dogVersions).map(async (v) => (await v.reify())?.constructor.name ?? null),
      ),
    ).toEqual([null, "Dog", "Dog", "Dog"]);

    const catVersions = PaperTrail.Version.where({ item_id: cat.id }).order("created_at");
    expect(await catVersions.count()).toBe(4);
    expect(await (await catVersions.first())!.reify()).toBeNull();
    expect(
      await Promise.all(
        (await catVersions).map(async (v) => (await v.reify())?.constructor.name ?? null),
      ),
    ).toEqual([null, "Cat", "Cat", "Cat"]);
  });

  it("allows the inheritance_column (species) to be updated", async () => {
    const cat = await Cat.createBang({ name: "Leo" });
    await cat.update({ name: "Spike", species: "Dog" });
    const dog = await Animal.find(cat.id);
    expect(dog).toBeExactInstanceOf(Dog);
  });

  describe("reifying ignored columns", () => {
    let attributes: Record<string, unknown>;

    function newVersion(): VersionRecord {
      return new PaperTrail.Version({
        item_type: "Animal",
        event: "update",
        object: PaperTrail.serializer.dump(attributes),
      });
    }

    beforeEach(() => {
      attributes = { species: "NamelessAnimal", name: "Historical name" };
    });

    for (const dup of [false, true]) {
      it(`skips ignored columns with an inherited setter when dup is ${dup}`, async () => {
        await Animal.loadSchema();
        expect(new NamelessAnimal()).toRespondTo("name=");
        const version = newVersion();
        const reified = (await version.reify({ dup })) as NamelessAnimal;
        expect(reified).toBeExactInstanceOf(NamelessAnimal);
        expect(reified.species).toBe("NamelessAnimal");
        expect(reified).not.toSatisfy((record: Animal) => record.hasAttribute("name"));
        expect(version.objectDeserialized()).toEqualRuby(new Map(Object.entries(attributes)));
      });
    }

    it("skips ignored columns without a warning when reifying a destroyed record", async () => {
      const version = newVersion();
      const logger = new Logger(null);
      const warn = vi.spyOn(logger, "warn");
      vi.spyOn(version, "logger", "get").mockReturnValue(logger);
      version.event = "destroy";

      expect(await version.reify()).not.toSatisfy((record: Animal) => record.hasAttribute("name"));
      expect(warn).not.toHaveBeenCalled();
    });

    it("skips ignored columns stored with symbol keys", async () => {
      const stored = toH<unknown, unknown>([
        ["species", "NamelessAnimal"],
        [Symbol.for("name"), "Historical name"],
      ]);
      const version = new PaperTrail.Version({
        item_type: "Animal",
        event: "update",
        object: PaperTrail.serializer.dump(stored),
      });
      expect(await version.reify({ dup: true })).not.toSatisfy((record: Animal) =>
        record.hasAttribute("name"),
      );
      expect(version.objectDeserialized()).toEqualRuby(stored);
    });

    it("restores an ignored column onto a record loaded through the STI base class", async () => {
      const id = (await NamelessAnimal.createBang()).id;
      await Animal.where({ id }).updateAll({ name: "Historical name" });
      const loaded = await Animal.find(id);
      expect(loaded).toBeExactInstanceOf(NamelessAnimal);
      expect(loaded).toSatisfy((record: Animal) => record.hasAttribute("name"));
      await loaded.paperTrail.saveWithVersion();
      const version = (await loaded.versions.last())!;
      expect((version.objectDeserialized() as Map<string, unknown>).get("name")).toBe(
        "Historical name",
      );

      await Animal.where({ id }).updateAll({ name: "Current name" });
      expect((await version.reify())!.get("name")).toBe("Historical name");
    });

    it("restores the column for a sibling subclass that does not ignore it", async () => {
      attributes.species = "Dog";
      const reified = (await newVersion().reify({ dup: true })) as Dog;
      expect(reified).toBeExactInstanceOf(Dog);
      expect(reified.name).toBe("Historical name");
    });
  });

  describe("with callback-methods", () => {
    describe("when only has_paper_trail set in super class", () => {
      let callbackCat: Cat;

      beforeEach(async () => {
        callbackCat = await Cat.create({ name: "Markus" });
      });

      it("trails all events", async () => {
        await callbackCat.update({ name: "Billie" });
        await callbackCat.destroy();
        expect((await callbackCat.versions).map((v) => v.event)).toEqual([
          "create",
          "update",
          "destroy",
        ]);
      });

      it("does not break reify", async () => {
        await callbackCat.destroy();
        await expect(
          (async () => (await callbackCat.versions.last())!.reify())(),
        ).resolves.not.toThrow();
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
});
