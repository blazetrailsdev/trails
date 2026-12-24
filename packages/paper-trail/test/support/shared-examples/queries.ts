import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Base } from "@blazetrails/activerecord";
import { PaperTrail, type PaperTrailModel } from "@blazetrails/paper-trail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { CustomObjectChangesAdapter } from "../custom-object-changes-adapter.js";
import { FFaker } from "../ffaker.js";

export type VersionedModel = typeof Base & (new (attributes?: object) => Base & PaperTrailModel);

export function queries(
  columnType: "text" | "json" | "jsonb",
  model: VersionedModel,
  nameOfIntegerColumn: string,
): void {
  let record: Base & PaperTrailModel;
  let name: string;
  let int: number;

  beforeEach(async () => {
    await model.loadSchema();
    await model.paperTrail.versionClass.loadSchema();
    record = new model() as Base & PaperTrailModel;
    name = FFaker.Name.firstName();
    int = columnType === "text" ? 1 : 2 + Number(kernelRand(5));
  });

  afterEach(() => {
    PaperTrail.serializer = PaperTrail.Serializers.YAML;
    vi.restoreAllMocks();
  });

  describe("#where_attribute_changes", { meta: { versioning: true } }, () => {
    it("requires its argument to be a string or a symbol", () => {
      expect(() => model.paperTrail.versionClass.whereAttributeChanges({} as never)).toThrow(
        ArgumentError,
      );
      expect(() => model.paperTrail.versionClass.whereAttributeChanges([] as never)).toThrow(
        ArgumentError,
      );
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_attribute_changes method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });
        const whereAttributeChanges = vi
          .spyOn(adapter, "whereAttributeChanges")
          .mockReturnValue([await bicycle.versions[0], await bicycle.versions[1]]);

        PaperTrail.config().objectChangesAdapter = adapter;
        expect(await bicycle.versions.whereAttributeChanges("name")).toContainExactly(
          await bicycle.versions[0],
          await bicycle.versions[1],
        );
        expect(whereAttributeChanges).toHaveBeenCalledWith(model.paperTrail.versionClass, "name");
      });

      it("defaults to the original behavior", async () => {
        const adapter = new (class {})();
        PaperTrail.config().objectChangesAdapter = adapter;
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });

        if (columnType === "text") {
          expect(() => bicycle.versions.whereAttributeChanges("name")).toThrow(
            new PaperTrail.UnsupportedColumnType({
              method: "where_attribute_changes",
              expected: "json or jsonb",
              actual: "text",
            }),
          );
        } else {
          expect(await bicycle.versions.whereAttributeChanges("name")).toContainExactly(
            await bicycle.versions[0],
            await bicycle.versions[1],
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        expect(() => record.versions.whereAttributeChanges("name")).toThrow(
          new PaperTrail.UnsupportedColumnType({
            method: "where_attribute_changes",
            expected: "json or jsonb",
            actual: "text",
          }),
        );
      });
    } else {
      it("locates versions according to their object_changes contents", async () => {
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ [nameOfIntegerColumn]: 17 });

        expect(await record.versions.whereAttributeChanges("name")).toEqualRuby([
          await record.versions[0],
        ]);
        expect(await record.versions.whereAttributeChanges(nameOfIntegerColumn)).toEqualRuby([
          await record.versions[0],
          await record.versions[1],
        ]);
        expect(model.columnNames()).toContain("color");
        expect(await record.versions.whereAttributeChanges("color")).toEqualRuby([]);
      });
    }
  });

  describe("#where_object", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      await record.updateBang({ name, [nameOfIntegerColumn]: int });
      await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
      await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: 15 });
      expect(() => model.paperTrail.versionClass.whereObject("foo" as never)).toThrow(
        ArgumentError,
      );
      expect(() => model.paperTrail.versionClass.whereObject([] as never)).toThrow(ArgumentError);
    });

    describe("with YAML serializer", () => {
      it("locates versions according to their `object` contents", async () => {
        expect(PaperTrail.serializer).toBe(PaperTrail.Serializers.YAML);
        await record.updateBang({ name, [nameOfIntegerColumn]: int });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: 15 });
        expect(
          await model.paperTrail.versionClass.whereObject({ [nameOfIntegerColumn]: int }),
        ).toEqualRuby([await record.versions[1]]);
        expect(await model.paperTrail.versionClass.whereObject({ name })).toEqualRuby([
          await record.versions[1],
        ]);
        expect(
          await model.paperTrail.versionClass.whereObject({ [nameOfIntegerColumn]: 100 }),
        ).toEqualRuby([await record.versions[2]]);
      });
    });

    describe("with JSON serializer", () => {
      it("locates versions according to their `object` contents", async () => {
        PaperTrail.serializer = PaperTrail.Serializers.JSON;
        expect(PaperTrail.serializer).toBe(PaperTrail.Serializers.JSON);
        await record.updateBang({ name, [nameOfIntegerColumn]: int });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: 15 });
        expect(
          await model.paperTrail.versionClass.whereObject({ [nameOfIntegerColumn]: int }),
        ).toEqualRuby([await record.versions[1]]);
        expect(await model.paperTrail.versionClass.whereObject({ name })).toEqualRuby([
          await record.versions[1],
        ]);
        expect(
          await model.paperTrail.versionClass.whereObject({ [nameOfIntegerColumn]: 100 }),
        ).toEqualRuby([await record.versions[2]]);
      });
    });
  });

  describe("#where_object_changes", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      expect(() => model.paperTrail.versionClass.whereObjectChanges("foo" as never)).toThrow(
        ArgumentError,
      );
      expect(() => model.paperTrail.versionClass.whereObjectChanges([] as never)).toThrow(
        ArgumentError,
      );
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_object_changes method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        const whereObjectChanges = vi
          .spyOn(adapter, "whereObjectChanges")
          .mockReturnValue((await bicycle.versions.toArray()).slice(0, 2));

        PaperTrail.config().objectChangesAdapter = adapter;
        expect(await bicycle.versions.whereObjectChanges({ name: "abc" })).toContainExactly(
          ...(await bicycle.versions.toArray()).slice(0, 2),
        );
        expect(whereObjectChanges).toHaveBeenCalledWith(model.paperTrail.versionClass, {
          name: "abc",
        });
      });

      it("defaults to the original behavior", async () => {
        const adapter = new (class {})();
        PaperTrail.config().objectChangesAdapter = adapter;
        const bicycle = await model.createBang({ name: "abc" });

        if (columnType === "text") {
          expect(() => bicycle.versions.whereObjectChanges({ name: "abc" })).toThrow(
            new PaperTrail.UnsupportedColumnType({
              method: "where_object_changes",
              expected: "json or jsonb",
              actual: "text",
            }),
          );
        } else {
          expect(await bicycle.versions.whereObjectChanges({ name: "abc" })).toContainExactly(
            ...(await bicycle.versions.toArray()).slice(0, 2),
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        expect(() => record.versions.whereObjectChanges({ name: "foo" })).toThrow(
          new PaperTrail.UnsupportedColumnType({
            method: "where_object_changes",
            expected: "json or jsonb",
            actual: "text",
          }),
        );
      });
    } else {
      it("locates versions according to their object_changes contents", async () => {
        await record.updateBang({ name, [nameOfIntegerColumn]: 0 });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: int });

        expect(await record.versions.whereObjectChanges({ name })).toEqualRuby(
          (await record.versions.toArray()).slice(0, 2),
        );
        expect(
          await record.versions.whereObjectChanges({ [nameOfIntegerColumn]: 100 }),
        ).toEqualRuby((await record.versions.toArray()).slice(1, 3));
        expect(
          await record.versions.whereObjectChanges({ [nameOfIntegerColumn]: int }),
        ).toEqualRuby([await record.versions.last()]);
        expect(
          await record.versions.whereObjectChanges({ [nameOfIntegerColumn]: 100, name: "foobar" }),
        ).toEqualRuby((await record.versions.toArray()).slice(1, 3));
      });
    }
  });

  describe("#where_object_changes_from", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      expect(() => model.paperTrail.versionClass.whereObjectChangesFrom("foo" as never)).toThrow(
        ArgumentError,
      );
      expect(() => model.paperTrail.versionClass.whereObjectChangesFrom([] as never)).toThrow(
        ArgumentError,
      );
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_object_changes_from method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });
        const whereObjectChangesFrom = vi
          .spyOn(adapter, "whereObjectChangesFrom")
          .mockReturnValue([await bicycle.versions[1]]);

        PaperTrail.config().objectChangesAdapter = adapter;
        expect(await bicycle.versions.whereObjectChangesFrom({ name: "abc" })).toContainExactly(
          await bicycle.versions[1],
        );
        expect(whereObjectChangesFrom).toHaveBeenCalledWith(model.paperTrail.versionClass, {
          name: "abc",
        });
      });

      it("defaults to the original behavior", async () => {
        const adapter = new (class {})();
        PaperTrail.config().objectChangesAdapter = adapter;
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });

        if (columnType === "text") {
          expect(() => bicycle.versions.whereObjectChangesFrom({ name: "abc" })).toThrow(
            new PaperTrail.UnsupportedColumnType({
              method: "where_object_changes_from",
              expected: "json or jsonb",
              actual: "text",
            }),
          );
        } else {
          expect(await bicycle.versions.whereObjectChangesFrom({ name: "abc" })).toContainExactly(
            await bicycle.versions[1],
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        expect(() => record.versions.whereObjectChangesFrom({ name: "foo" })).toThrow(
          new PaperTrail.UnsupportedColumnType({
            method: "where_object_changes_from",
            expected: "json or jsonb",
            actual: "text",
          }),
        );
      });
    } else {
      it("locates versions according to their object_changes contents", async () => {
        await record.updateBang({ name, [nameOfIntegerColumn]: 0 });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: int });

        expect(await record.versions.whereObjectChangesFrom({ name })).toEqualRuby([
          await record.versions[1],
        ]);
        expect(
          await record.versions.whereObjectChangesFrom({ [nameOfIntegerColumn]: 100 }),
        ).toEqualRuby([await record.versions[2]]);
        expect(
          await record.versions.whereObjectChangesFrom({ [nameOfIntegerColumn]: int }),
        ).toEqualRuby([]);
        expect(
          await record.versions.whereObjectChangesFrom({
            [nameOfIntegerColumn]: 100,
            name: "foobar",
          }),
        ).toEqualRuby([await record.versions[2]]);
      });

      it("escapes values", async () => {
        await record.updateBang({ name: "foobar" });
        await record.updateBang({ name: "baz" });

        expect(await record.versions.whereObjectChangesFrom({ name: "f%%bar" })).toEqual([]);
      });
    }
  });

  describe("#where_object_changes_to", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      expect(() => model.paperTrail.versionClass.whereObjectChangesTo("foo" as never)).toThrow(
        ArgumentError,
      );
      expect(() => model.paperTrail.versionClass.whereObjectChangesTo([] as never)).toThrow(
        ArgumentError,
      );
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_object_changes_to method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });
        const whereObjectChangesTo = vi
          .spyOn(adapter, "whereObjectChangesTo")
          .mockReturnValue([await bicycle.versions[1]]);

        PaperTrail.config().objectChangesAdapter = adapter;
        expect(await bicycle.versions.whereObjectChangesTo({ name: "xyz" })).toContainExactly(
          await bicycle.versions[1],
        );
        expect(whereObjectChangesTo).toHaveBeenCalledWith(model.paperTrail.versionClass, {
          name: "xyz",
        });
      });

      it("defaults to the original behavior", async () => {
        const adapter = new (class {})();
        PaperTrail.config().objectChangesAdapter = adapter;
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });

        if (columnType === "text") {
          expect(() => bicycle.versions.whereObjectChangesTo({ name: "xyz" })).toThrow(
            new PaperTrail.UnsupportedColumnType({
              method: "where_object_changes_to",
              expected: "json or jsonb",
              actual: "text",
            }),
          );
        } else {
          expect(await bicycle.versions.whereObjectChangesTo({ name: "xyz" })).toContainExactly(
            await bicycle.versions[1],
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        expect(() => record.versions.whereObjectChangesTo({ name: "foo" })).toThrow(
          new PaperTrail.UnsupportedColumnType({
            method: "where_object_changes_to",
            expected: "json or jsonb",
            actual: "text",
          }),
        );
      });
    } else {
      it("locates versions according to their object_changes contents", async () => {
        await record.updateBang({ name, [nameOfIntegerColumn]: 0 });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: int });

        expect(await record.versions.whereObjectChangesTo({ name })).toEqualRuby([
          await record.versions[0],
        ]);
        expect(
          await record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: 100 }),
        ).toEqualRuby([await record.versions[1]]);
        expect(
          await record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: int }),
        ).toEqualRuby([await record.versions[2]]);
        expect(
          await record.versions.whereObjectChangesTo({
            [nameOfIntegerColumn]: 100,
            name: "foobar",
          }),
        ).toEqualRuby([await record.versions[1]]);
        expect(
          await record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: -1 }),
        ).toEqualRuby([]);
      });

      it("escapes values", async () => {
        await record.updateBang({ name });
        await record.updateBang({ name: "foobar" });

        expect(await record.versions.whereObjectChangesTo({ name: "f%%bar" })).toEqual([]);
      });
    }
  });
}
