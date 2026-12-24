import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { days, type TimeWithZone } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Animal, Cat, Dog } from "../dummy-app/app/models.js";
import { FFaker } from "../support/ffaker.js";

describe("Cleaner", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("clean_versions!", () => {
    let animal: Animal;
    let dog: Dog;
    let animals: Animal[];

    beforeEach(async () => {
      await Animal.loadSchema();
      animal = new Animal();
      dog = new Dog();
      const cat = new Cat();
      animals = [animal, dog, cat];
      for (const animal of animals) {
        for (let i = 0; i < 3; i += 1) await animal.updateAttribute("name", FFaker.Name.name());
      }
    });

    it("baseline test setup", async () => {
      expect(await PaperTrail.Version.count()).toBe(9);
      for (const animal of animals) expect(await animal.versions.size()).toBe(3);
    });

    describe("with no options provided", () => {
      it("removes extra versions for each item", async () => {
        await PaperTrail.cleanVersionsBang();
        expect(await PaperTrail.Version.count()).toBe(3);
        for (const animal of animals) expect(await animal.versions.size()).toBe(1);
      });

      it("removes the earliest version(s)", async () => {
        const before = await Promise.all(
          animals.map(
            async (animal) => ((await (await animal.versions.last())!.reify()) as Animal).name,
          ),
        );
        await PaperTrail.cleanVersionsBang();
        const after = await Promise.all(
          animals.map(
            async (animal) => ((await (await animal.versions.last())!.reify()) as Animal).name,
          ),
        );
        expect(after).toEqual(before);
      });
    });

    describe("when keeping 2", () => {
      it("keeps two records, instead of the usual one", async () => {
        await PaperTrail.cleanVersionsBang({ keeping: 2 });
        expect(await PaperTrail.Version.count()).toBe(6);
        for (const animal of animals) expect(await animal.versions.size()).toBe(2);
      });
    });

    describe("with the :date option", () => {
      it("only deletes versions created on the given date", async () => {
        for (const ver of await animal.versions) {
          await ver.updateAttribute("created_at", (ver.created_at as TimeWithZone).minus(days(1)));
        }
        const date = ((await animal.versions.first())!.created_at as TimeWithZone).toDate();
        await animal.updateAttribute("name", FFaker.Name.name());
        expect(await PaperTrail.Version.count()).toBe(10);
        expect(await animal.versions.size()).toBe(4);
        expect((await animal.paperTrail.versionsBetween(date, date.add({ days: 1 }))).length).toBe(
          3,
        );
        await PaperTrail.cleanVersionsBang({ date });
        expect(await PaperTrail.Version.count()).toBe(8);
        expect(await (await animal.versions.reload()).size()).toBe(2);
        expect(((await animal.versions.first())!.created_at as TimeWithZone).toDate()).toEqualRuby(
          date,
        );
        expect(date === ((await animal.versions.last())!.created_at as TimeWithZone).toDate()).toBe(
          false,
        );
      });
    });

    describe("with the :item_id option", () => {
      describe("when a single ID is received", () => {
        it("only deletes the versions for the Item with that ID", async () => {
          await PaperTrail.cleanVersionsBang({ itemId: animal.id });
          expect(await animal.versions.size()).toBe(1);
          expect(await PaperTrail.Version.count()).toBe(7);
        });
      });

      describe("when a collection of IDs is received", () => {
        it("only deletes versions for the Item(s) with those IDs", async () => {
          await PaperTrail.cleanVersionsBang({ itemId: [animal.id, dog.id] });
          expect(await animal.versions.size()).toBe(1);
          expect(await dog.versions.size()).toBe(1);
          expect(await PaperTrail.Version.count()).toBe(5);
        });
      });
    });

    describe("with options combinations", () => {
      describe("with :date", () => {
        beforeEach(async () => {
          for (const a of [animal, dog]) {
            for (const ver of await a.versions) {
              await ver.updateAttribute(
                "created_at",
                (ver.created_at as TimeWithZone).minus(days(1)),
              );
            }
            await a.updateAttribute("name", FFaker.Name.name());
          }
        });

        it("baseline test setup", async () => {
          const date = ((await animal.versions.first())!.created_at as TimeWithZone).toDate();
          expect(await PaperTrail.Version.count()).toBe(11);
          for (const a of [animal, dog]) {
            expect(await a.versions.size()).toBe(4);
            expect(await a.versions.between(date, date.add({ days: 1 })).size()).toBe(3);
          }
        });

        describe("with :keeping", () => {
          it("restrict cleaning properly", async () => {
            const date = ((await animal.versions.first())!.created_at as TimeWithZone).toDate();
            await PaperTrail.cleanVersionsBang({ date, keeping: 2 });
            for (const a of [animal, dog]) {
              await a.versions.reload();
              expect(await a.versions.size()).toBe(3);
              expect(await a.versions.between(date, date.add({ days: 1 })).size()).toBe(2);
            }
            expect(await PaperTrail.Version.count()).toBe(9);
          });
        });

        describe("with :item_id", () => {
          it("restrict cleaning properly", async () => {
            const date = ((await animal.versions.first())!.created_at as TimeWithZone).toDate();
            await PaperTrail.cleanVersionsBang({ date, itemId: dog.id });
            await dog.versions.reload();
            expect(await dog.versions.size()).toBe(2);
            expect(await dog.versions.between(date, date.add({ days: 1 })).size()).toBe(1);
            expect(await PaperTrail.Version.count()).toBe(9);
          });
        });

        describe("with :item_id, and :keeping", () => {
          it("restrict cleaning properly", async () => {
            const date = ((await animal.versions.first())!.created_at as TimeWithZone).toDate();
            await PaperTrail.cleanVersionsBang({ date, itemId: dog.id, keeping: 2 });
            await dog.versions.reload();
            expect(await dog.versions.size()).toBe(3);
            expect(await dog.versions.between(date, date.add({ days: 1 })).size()).toBe(2);
            expect(await PaperTrail.Version.count()).toBe(10);
          });
        });
      });

      describe("with :keeping and :item_id", () => {
        it("restrict cleaning properly", async () => {
          await PaperTrail.cleanVersionsBang({ keeping: 2, itemId: animal.id });
          expect(await animal.versions.size()).toBe(2);
          expect(await PaperTrail.Version.count()).toBe(8);
        });
      });
    });
  });
});
