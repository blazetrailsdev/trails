import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { squish } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { VersionConcern } from "@blazetrails/paper-trail";
import { Fruit, JsonVersion } from "../dummy-app/app/models.js";

describe.runIf(await JsonVersion.tableExists())(
  "JsonVersion",
  { meta: { versioning: true } },
  () => {
    useTransactionalFixtures();

    it("includes the VersionConcern module", () => {
      expect(rbModAncestors(JsonVersion)).toContain(VersionConcern);
    });

    describe("#where_object", () => {
      it("expect(described_class).to respond_to(:where_object)", () => {
        expect(JsonVersion).toRespondTo("whereObject");
      });

      it("escapes values", async () => {
        const f = await Fruit.create({ name: "Bobby" });
        expect(
          await f.versions.whereObject({ name: "Robert'; DROP TABLE Students;--" }).count(),
        ).toBe(0);
      });

      describe("with invalid arguments", () => {
        it("raises an error", () => {
          expect(() => JsonVersion.whereObject(":foo" as never)).toThrow(ArgumentError);
          expect(() => JsonVersion.whereObject([] as never)).toThrow(ArgumentError);
        });
      });

      describe("with valid arguments", { meta: { versioning: true } }, () => {
        it("locates versions according to their `object` contents", async () => {
          const fruit = await Fruit.createBang({ name: "apple" });
          expect(await fruit.versions.length()).toBe(1);
          await fruit.updateBang({ name: "banana", color: "aqua" });
          expect(await fruit.versions.length()).toBe(2);
          await fruit.updateBang({ name: "coconut", color: "black" });
          expect(await fruit.versions.length()).toBe(3);
          const whereApple = JsonVersion.whereObject({ name: "apple" });
          expect(whereApple.toSql()).toBe(
            squish(`
              SELECT "json_versions".*
              FROM "json_versions"
              WHERE (object->>'name' = 'apple')
            `),
          );
          expect(await whereApple).toEqualRuby([await fruit.versions[1]]);
          expect(await JsonVersion.whereObject({ color: "aqua" })).toEqualRuby([
            await fruit.versions[2],
          ]);
        });
      });
    });

    describe("#where_object_changes", () => {
      it("escapes values", async () => {
        const f = await Fruit.create({ name: "Bobby" });
        expect(
          await f.versions.whereObjectChanges({ name: "Robert'; DROP TABLE Students;--" }).count(),
        ).toBe(0);
      });

      describe("with invalid arguments", () => {
        it("raises an error", () => {
          expect(() => JsonVersion.whereObjectChanges(":foo" as never)).toThrow(ArgumentError);
          expect(() => JsonVersion.whereObjectChanges([] as never)).toThrow(ArgumentError);
        });
      });

      describe("with valid arguments", { meta: { versioning: true } }, () => {
        it("finds versions according to their `object_changes` contents", async () => {
          const fruit = await Fruit.createBang({ name: "apple" });
          await fruit.updateBang({ name: "banana", color: "red" });
          await fruit.updateBang({ name: "coconut", color: "green" });

          const whereApple = fruit.versions.whereObjectChanges({ name: "apple" });
          expect(squish(whereApple.toSql())).toBe(
            squish(`
              SELECT "json_versions".*
              FROM "json_versions"
              WHERE "json_versions"."item_id" = ${fruit.id}
                AND "json_versions"."item_type" = 'Fruit'
                AND
                  (((object_changes->>'name' ILIKE '["apple",%')
                  OR (object_changes->>'name' ILIKE '[%,"apple"]%')))
              ORDER BY "json_versions"."created_at" ASC,
                "json_versions"."id" ASC
            `),
          );
          const versions = await fruit.versions.toArray();
          expect(await whereApple).toContainExactly(...versions.slice(0, 2));
          expect(await fruit.versions.whereObjectChanges({ color: "red" })).toContainExactly(
            ...versions.slice(1, 3),
          );
        });

        it("finds versions with multiple attributes changed", async () => {
          const fruit = await Fruit.createBang({ name: "apple" });
          await fruit.updateBang({ name: "banana", color: "red" });
          await fruit.updateBang({ name: "coconut", color: "green" });

          const whereRedApple = fruit.versions.whereObjectChanges({ color: "red", name: "apple" });
          expect(squish(whereRedApple.toSql())).toBe(
            squish(`
              SELECT "json_versions".*
              FROM "json_versions"
              WHERE "json_versions"."item_id" = ${fruit.id}
                AND "json_versions"."item_type" = 'Fruit'
                AND (((object_changes->>'color' ILIKE '["red",%')
                    OR (object_changes->>'color' ILIKE '[%,"red"]%'))
                  and ((object_changes->>'name' ILIKE '["apple",%')
                    OR (object_changes->>'name' ILIKE '[%,"apple"]%')))
              ORDER BY "json_versions"."created_at" ASC,
                "json_versions"."id" ASC
            `),
          );
          expect(await whereRedApple).toContainExactly(await fruit.versions[1]);
        });

        it("escapes values", async () => {
          const fruit = await Fruit.createBang({ name: "apple" });
          await fruit.updateBang({ name: "banana" });
          const whereAlmostApple = fruit.versions.whereObjectChanges({ name: "app%e" });
          expect(await whereAlmostApple).toBeEmpty();
        });
      });
    });
  },
);
