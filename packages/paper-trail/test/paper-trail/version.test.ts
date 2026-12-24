import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { hours, seconds } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Animal } from "../dummy-app/app/models.js";
import { FFaker } from "../support/ffaker.js";

const { Version } = PaperTrail;

describe("Version", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe(".creates", () => {
    it("returns only create events", async () => {
      const animal = await Animal.create({ name: "Foo" });
      await animal.update({ name: "Bar" });
      expect(await Version.creates().pluck("event")).toEqual(["create"]);
    });
  });

  describe(".updates", () => {
    it("returns only update events", async () => {
      const animal = await Animal.create();
      await animal.update({ name: "Animal" });
      expect(await Version.updates().pluck("event")).toEqual(["update"]);
    });
  });

  describe(".destroys", () => {
    it("returns only destroy events", async () => {
      const animal = await Animal.create();
      await animal.destroy();
      expect(await Version.destroys().pluck("event")).toEqual(["destroy"]);
    });
  });

  describe(".not_creates", () => {
    it("returns all versions except create events", async () => {
      const animal = await Animal.create();
      await animal.update({ name: "Animal" });
      await animal.destroy();
      expect(await Version.notCreates().pluck("event")).toContainExactly("update", "destroy");
    });
  });

  describe(".subsequent", () => {
    describe("with a timestamp", () => {
      it("returns all versions that were created after the timestamp", async () => {
        const animal = await Animal.create();
        for (let i = 0; i < 2; i += 1) await animal.update({ name: FFaker.Lorem.word() });
        const value = Version.subsequent(hours(1).ago(), true);
        expect(await value).toEqualRuby(await animal.versions.toArray());
        expect(value.toSql()).toMatch(
          new RegExp(`ORDER BY ${Version.arelTable.get("created_at").asc().toSql()}`),
        );
      });
    });

    describe("with a Version", () => {
      it("grab the timestamp from the version and use that as the value", async () => {
        const animal = await Animal.create();
        for (let i = 0; i < 2; i += 1) await animal.update({ name: FFaker.Lorem.word() });
        expect(await Version.subsequent((await animal.versions.first())!)).toEqualRuby(
          (await animal.versions.toArray()).slice(1),
        );
      });
    });
  });

  describe(".preceding", () => {
    describe("with a timestamp", () => {
      it("returns all versions that were created before the timestamp", async () => {
        const animal = await Animal.create();
        for (let i = 0; i < 2; i += 1) await animal.update({ name: FFaker.Lorem.word() });
        const value = Version.preceding(seconds(5).fromNow(), true);
        expect(await value).toEqualRuby([...(await animal.versions.toArray())].reverse());
        expect(value.toSql()).toMatch(
          new RegExp(`ORDER BY ${Version.arelTable.get("created_at").desc().toSql()}`),
        );
      });
    });

    describe("with a Version", () => {
      it("grab the timestamp from the version and use that as the value", async () => {
        const animal = await Animal.create();
        for (let i = 0; i < 2; i += 1) await animal.update({ name: FFaker.Lorem.word() });
        expect(await Version.preceding((await animal.versions.last())!)).toEqualRuby(
          (await animal.versions.toArray()).slice(0, -1).reverse(),
        );
      });
    });
  });
});
