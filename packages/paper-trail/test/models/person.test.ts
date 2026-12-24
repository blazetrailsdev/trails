import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { HashWithIndifferentAccess, TimeZone } from "@blazetrails/activesupport";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Bicycle, Car, Person, TimeZoneSerializer } from "../dummy-app/app/models.js";

function loadStored(string: unknown): HashWithIndifferentAccess<unknown[]> {
  return new HashWithIndifferentAccess(YAML.load(string as string) as Record<string, unknown[]>);
}

async function newPerson(attributes: Record<string, unknown>): Promise<Person> {
  await Person.loadSchema();
  return new Person(attributes);
}

describe("Person", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#time_zone", () => {
    it("returns an ActiveSupport::TimeZone", async () => {
      const person = await newPerson({ time_zone: "Samoa" });
      expect(person.time_zone!.constructor).toBe(TimeZone);
    });
  });

  describe("when the model is saved", () => {
    it("version.object_changes should store long serialization of TimeZone object", async () => {
      const person = await newPerson({ time_zone: "Samoa" });
      await person.saveBang();
      const len = ((await person.versions.last())!.object_changes as string).length;
      expect(len < 105).toBeTruthy();
    });

    it("version.object_changes attribute should have stored the value from serializer", async () => {
      const person = await newPerson({ time_zone: "Samoa" });
      await person.saveBang();
      const asStoredInVersion = loadStored((await person.versions.last())!.object_changes);
      expect(asStoredInVersion.get("time_zone")).toEqual([null, "Samoa"]);
      const serializedValue = TimeZoneSerializer.dump(person.time_zone);
      expect(asStoredInVersion.get("time_zone")!.at(-1)).toBe(serializedValue);
    });

    it("version.changeset should convert attribute to original, unserialized value", async () => {
      const person = await newPerson({ time_zone: "Samoa" });
      await person.saveBang();
      const unserializedValue = TimeZoneSerializer.load(person.time_zone);
      const changeset = (await (await person.versions.last())!.changeset())!;
      expect((changeset.get("time_zone") as unknown[]).at(-1)).toEqualRuby(unserializedValue);
    });

    it("record.changes (before save) returns the original, unserialized values", async () => {
      const person = await newPerson({ time_zone: "Samoa" });
      const changesBeforeSave = person.changes.dup();
      await person.saveBang();
      expect(
        (changesBeforeSave.get("time_zone") as unknown[]).map(
          (value) => value?.constructor ?? null,
        ),
      ).toEqual([null, TimeZone]);
    });

    it("version.changeset should be the same as record.changes was before the save", async () => {
      const person = await newPerson({ time_zone: "Samoa" });
      const changesBeforeSave = person.changes.dup();
      await person.saveBang();
      const actual = (await (await person.versions.last())!.changeset())!;
      actual.delete("id");
      expect(actual).toEqualRuby(changesBeforeSave);
      const changeset = (await (await person.versions.last())!.changeset())!;
      expect(
        (changeset.get("time_zone") as unknown[]).map((value) => value?.constructor ?? null),
      ).toEqual([null, TimeZone]);
    });

    describe("when that attribute is updated", () => {
      it("object should not store long serialization of TimeZone object", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        await person.saveBang();
        const len = ((await person.versions.last())!.object as string).length;
        expect(len < 105).toBeTruthy();
      });

      it("object_changes should not store long serialization of TimeZone object", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        await person.saveBang();
        const len = ((await person.versions.last())!.object_changes as string).length;
        expect(len < 118).toBe(true);
      });

      it("version.object attribute should have stored value from serializer", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        const attributeValueBeforeChange = person.time_zone;
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        await person.saveBang();
        const asStoredInVersion = loadStored((await person.versions.last())!.object);
        expect(asStoredInVersion.get("time_zone")).toBe("Samoa");
        const serializedValue = TimeZoneSerializer.dump(attributeValueBeforeChange);
        expect(asStoredInVersion.get("time_zone")).toBe(serializedValue);
      });

      it("version.object_changes attribute should have stored value from serializer", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        await person.saveBang();
        const asStoredInVersion = loadStored((await person.versions.last())!.object_changes);
        expect(asStoredInVersion.get("time_zone")).toEqual(["Samoa", "Pacific Time (US & Canada)"]);
        const serializedValue = TimeZoneSerializer.dump(person.time_zone);
        expect(asStoredInVersion.get("time_zone")!.at(-1)).toBe(serializedValue);
      });

      it("version.reify should convert attribute to original, unserialized value", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        const attributeValueBeforeChange = person.time_zone;
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        await person.saveBang();
        const unserializedValue = TimeZoneSerializer.load(attributeValueBeforeChange);
        expect(((await (await person.versions.last())!.reify()) as Person).time_zone).toEqualRuby(
          unserializedValue,
        );
      });

      it("version.changeset should convert attribute to original, unserialized value", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        await person.saveBang();
        const unserializedValue = TimeZoneSerializer.load(person.time_zone);
        const changeset = (await (await person.versions.last())!.changeset())!;
        expect((changeset.get("time_zone") as unknown[]).at(-1)).toEqualRuby(unserializedValue);
      });

      it("record.changes (before save) returns the original, unserialized values", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        const changesBeforeSave = person.changes.dup();
        await person.saveBang();
        expect(
          (changesBeforeSave.get("time_zone") as unknown[]).map(
            (value) => value?.constructor ?? null,
          ),
        ).toEqual([TimeZone, TimeZone]);
      });

      it("version.changeset should be the same as record.changes was before the save", async () => {
        const person = await newPerson({ time_zone: "Samoa" });
        await person.saveBang();
        person.assignAttributes({ time_zone: "Pacific Time (US & Canada)" });
        const changesBeforeSave = person.changes.dup();
        await person.saveBang();
        expect(await (await person.versions.last())!.changeset()).toEqualRuby(changesBeforeSave);
        const changeset = (await (await person.versions.last())!.changeset())!;
        expect(
          (changeset.get("time_zone") as unknown[]).map((value) => value?.constructor ?? null),
        ).toEqual([TimeZone, TimeZone]);
      });
    });
  });

  describe("#cars and bicycles", () => {
    it("can be reified", async () => {
      const person = await Person.create({ name: "Frank" });
      const car = await Car.create({ name: "BMW 325" });
      const bicycle = await Bicycle.create({ name: "BMX 1.0" });

      await person.setCar(car);
      await person.setBicycle(bicycle);
      await person.update({ name: "Steve" });

      await car.update({ name: "BMW 330" });
      await bicycle.update({ name: "BMX 2.0" });
      await person.update({ name: "Peter" });

      expect(await (await person.reload()).versions.length()).toBe(3);
    });
  });
});
