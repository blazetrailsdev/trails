import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import {
  days,
  HashWithIndifferentAccess,
  useZone,
  type TimeWithZone,
} from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  CustomPrimaryKeyRecord,
  Fruit,
  JsonbVersion,
  JsonVersion,
  Vegetable,
  Widget,
} from "../dummy-app/app/models.js";
import { isPostgres } from "../dummy-app/config/database.js";
import { timeZoneLocal } from "../support/time.js";

const { Version } = PaperTrail;

describe("VersionConcern", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("navigates versions of a record with a string primary key", async () => {
    const record = await CustomPrimaryKeyRecord.createBang();
    await record.updateBang({ name: "custom_primary_key_record", updated_at: days(1).fromNow() });
    await record.updateBang({ updated_at: days(2).fromNow() });
    const versions = await record.versions.toArray();
    expect(versions).toHaveLength(3);
    expect(await versions[1].index()).toBe(1);
    expect((await versions[1].previous())!.id).toBe(versions[0].id);
    expect((await versions[1].next())!.id).toBe(versions[2].id);
    expect(await versions[2].next()).toBeNull();
  });

  it("orders versions made at the same time by id", async () => {
    const widget = await Widget.create({ name: "a" });
    const at = timeZoneLocal(2026, 1, 2);
    for (const name of ["b", "c"]) await widget.update({ name });
    await Version.updateAll({ created_at: at });
    const ids = (await widget.versions.pluck("id")) as number[];
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(await (await widget.versions.last())!.index()).toBe(2);
  });

  it("does not change the hash whereObject is given", async () => {
    const attributes = { name: "a" };
    await Version.whereObject(attributes);
    expect(attributes).toEqual({ name: "a" });
    expect(() => Version.whereObject("name" as never)).toThrow(ArgumentError);
  });

  it("filters by a Map or a HashWithIndifferentAccess as by a plain object", async () => {
    for (const name of ["Joan", "Jill"]) {
      const widget = await Widget.create({ name });
      await widget.update({ name: `${name} 2` });
    }
    for (const attributes of [
      new Map([["name", "Joan"]]),
      new HashWithIndifferentAccess({ name: "Joan" }),
    ] as never[]) {
      expect(await Version.whereObject(attributes).count()).toBe(1);
    }
  });

  it("matches a text object column with LIKE", async () => {
    await Version.loadSchema();
    expect(Version.whereObject({ name: "a", an_integer: 1 }).toSql()).toMatch(
      /LIKE '%\\?n?\n?name: a.*%' AND .*LIKE '%.*an_integer: 1.*%'/s,
    );
  });

  describe.runIf(isPostgres())("json columns", () => {
    const versionsOf = (klass: unknown) => klass as typeof Version;

    it("filters changes by a Map or a HashWithIndifferentAccess", async () => {
      for (const [model, klass] of [
        [Fruit, versionsOf(JsonVersion)],
        [Vegetable, versionsOf(JsonbVersion)],
      ] as const) {
        for (const name of ["Joan", "Jill"]) {
          const record = await model.create({ name });
          await record.update({ name: `${name} 2` });
        }
        for (const attributes of [
          new Map([["name", "Joan"]]),
          new HashWithIndifferentAccess({ name: "Joan" }),
        ] as never[]) {
          expect(await klass.whereObject(attributes).count()).toBe(1);
          expect(await klass.whereObjectChanges(attributes).count()).toBe(2);
          expect(await klass.whereObjectChangesFrom(attributes).count()).toBe(1);
          expect(await klass.whereObjectChangesTo(attributes).count()).toBe(1);
        }
      }
    });

    it("matches a jsonb column by containment", async () => {
      await JsonbVersion.loadSchema();
      const klass = versionsOf(JsonbVersion);
      expect(klass.whereObject({ name: "a" }).toSql()).toContain(`(object @> '{"name":"a"}')`);
      expect(klass.whereObjectChanges({ name: "a" }).toSql()).toContain(
        `(object_changes @> '{"name":["a"]}')`,
      );
    });

    it("matches %, _ and quotes in a json column literally", async () => {
      const klass = versionsOf(JsonVersion);
      const fruit = await Fruit.create({ name: `a%b_c'd"e` });
      await Fruit.create({ name: `aXbYc'd"e` });
      const attributes = { name: `a%b_c'd"e` };
      const found = await klass.whereObjectChanges(attributes);
      expect(found.map((version) => String(version.item_id))).toEqual([String(fruit.id)]);
      expect(await klass.whereObjectChangesTo(attributes).count()).toBe(1);
      expect(await klass.whereObjectChangesFrom(attributes).count()).toBe(0);
      expect(attributes).toEqual({ name: `a%b_c'd"e` });
    });

    it("does not change the hash a jsonb query is given", async () => {
      await Vegetable.create({ name: "a" });
      const attributes = { name: "a" };
      expect(await versionsOf(JsonbVersion).whereObjectChanges(attributes).count()).toBe(1);
      expect(attributes).toEqual({ name: "a" });
    });
  });

  it("groups versions by the day in the application's time zone", async () => {
    await useZone("Tokyo", async () => {
      const widget = await Widget.create({ name: "a" });
      for (const name of ["b", "c"]) await widget.update({ name });
      const versions = await widget.versions.toArray();
      await versions[0].update({ created_at: timeZoneLocal(2026, 1, 2, 23, 0) });
      await versions[1].update({ created_at: timeZoneLocal(2026, 1, 3, 1, 0) });
      await versions[2].update({ created_at: timeZoneLocal(2026, 1, 3, 23, 0) });
      await PaperTrail.cleanVersionsBang();
      const kept = await Version.withItemKeys("Widget", widget.id).order("created_at");
      expect(kept.map((version) => (version.created_at as TimeWithZone).toDate().day)).toEqual([
        2, 3,
      ]);
    });
  });
});
