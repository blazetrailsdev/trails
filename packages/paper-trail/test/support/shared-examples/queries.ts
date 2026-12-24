import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Base } from "@blazetrails/activerecord";
import {
  PaperTrail,
  type PaperTrailModel,
  type VersionClass,
  type VersionRecord,
} from "@blazetrails/paper-trail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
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
  const int = columnType === "text" ? 1 : 5;

  const versionClass = (): VersionClass => model.paperTrail.versionClass;

  async function expectVersions(actual: unknown, indexes: number[]): Promise<void> {
    const versions = await record.versions.toArray();
    expect(await actual).toEqualRuby(indexes.map((i) => versions[i]));
  }

  async function expectSameVersions(
    bicycle: PaperTrailModel,
    actual: unknown,
    indexes: number[],
  ): Promise<void> {
    const versions = await bicycle.versions.toArray();
    expect((await actual) as VersionRecord[]).toContainExactly(
      ...indexes.map((i) => versions[i]).filter((v) => v != null),
    );
  }

  beforeEach(async () => {
    await model.loadSchema();
    await versionClass().loadSchema();
    record = new model() as Base & PaperTrailModel;
    name = FFaker.Name.firstName();
  });

  afterEach(() => {
    PaperTrail.serializer = PaperTrail.Serializers.YAML;
    vi.restoreAllMocks();
  });

  describe("#where_attribute_changes", { meta: { versioning: true } }, () => {
    it("requires its argument to be a string or a symbol", () => {
      expect(() => versionClass().whereAttributeChanges({} as never)).toThrow(ArgumentError);
      expect(() => versionClass().whereAttributeChanges([] as never)).toThrow(ArgumentError);
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_attribute_changes method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });
        const versions = await bicycle.versions.toArray();
        const whereAttributeChanges = vi
          .spyOn(adapter, "whereAttributeChanges")
          .mockReturnValue([0, 1].map((i) => versions[i]).filter((v) => v != null));

        PaperTrail.config().objectChangesAdapter = adapter;
        await expectSameVersions(bicycle, bicycle.versions.whereAttributeChanges("name"), [0, 1]);
        expect(whereAttributeChanges).toHaveBeenCalledWith(versionClass(), "name");
      });

      it("defaults to the original behavior", async () => {
        PaperTrail.config().objectChangesAdapter = new (class {})();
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
          await expectSameVersions(bicycle, bicycle.versions.whereAttributeChanges("name"), [0, 1]);
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        await record.saveBang();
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

        await expectVersions(record.versions.whereAttributeChanges("name"), [0]);
        await expectVersions(record.versions.whereAttributeChanges(nameOfIntegerColumn), [0, 1]);
        expect(model.columnNames()).toContain("color");
        await expectVersions(record.versions.whereAttributeChanges("color"), []);
      });
    }
  });

  describe("#where_object", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      await record.updateBang({ name, [nameOfIntegerColumn]: int });
      await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
      await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: 15 });
      expect(() => versionClass().whereObject(":foo" as never)).toThrow(ArgumentError);
      expect(() => versionClass().whereObject([] as never)).toThrow(ArgumentError);
    });

    describe("with YAML serializer", () => {
      it("locates versions according to their `object` contents", async () => {
        expect(PaperTrail.serializer).toBe(PaperTrail.Serializers.YAML);
        await record.updateBang({ name, [nameOfIntegerColumn]: int });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: 15 });
        await expectVersions(versionClass().whereObject({ [nameOfIntegerColumn]: int }), [1]);
        await expectVersions(versionClass().whereObject({ name }), [1]);
        await expectVersions(versionClass().whereObject({ [nameOfIntegerColumn]: 100 }), [2]);
      });
    });

    describe("with JSON serializer", () => {
      it("locates versions according to their `object` contents", async () => {
        PaperTrail.serializer = PaperTrail.Serializers.JSON;
        expect(PaperTrail.serializer).toBe(PaperTrail.Serializers.JSON);
        await record.updateBang({ name, [nameOfIntegerColumn]: int });
        await record.updateBang({ name: "foobar", [nameOfIntegerColumn]: 100 });
        await record.updateBang({ name: FFaker.Name.lastName(), [nameOfIntegerColumn]: 15 });
        await expectVersions(versionClass().whereObject({ [nameOfIntegerColumn]: int }), [1]);
        await expectVersions(versionClass().whereObject({ name }), [1]);
        await expectVersions(versionClass().whereObject({ [nameOfIntegerColumn]: 100 }), [2]);
      });
    });
  });

  describe("#where_object_changes", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      expect(() => versionClass().whereObjectChanges(":foo" as never)).toThrow(ArgumentError);
      expect(() => versionClass().whereObjectChanges([] as never)).toThrow(ArgumentError);
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_object_changes method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        const versions = await bicycle.versions.toArray();
        const whereObjectChanges = vi
          .spyOn(adapter, "whereObjectChanges")
          .mockReturnValue([0, 1].map((i) => versions[i]).filter((v) => v != null));

        PaperTrail.config().objectChangesAdapter = adapter;
        await expectSameVersions(
          bicycle,
          bicycle.versions.whereObjectChanges({ name: "abc" }),
          [0, 1],
        );
        expect(whereObjectChanges).toHaveBeenCalledWith(versionClass(), { name: "abc" });
      });

      it("defaults to the original behavior", async () => {
        PaperTrail.config().objectChangesAdapter = new (class {})();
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
          await expectSameVersions(
            bicycle,
            bicycle.versions.whereObjectChanges({ name: "abc" }),
            [0, 1],
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        await record.saveBang();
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

        await expectVersions(record.versions.whereObjectChanges({ name }), [0, 1]);
        await expectVersions(
          record.versions.whereObjectChanges({ [nameOfIntegerColumn]: 100 }),
          [1, 2],
        );
        await expectVersions(
          record.versions.whereObjectChanges({ [nameOfIntegerColumn]: int }),
          [2],
        );
        await expectVersions(
          record.versions.whereObjectChanges({ [nameOfIntegerColumn]: 100, name: "foobar" }),
          [1, 2],
        );
      });
    }
  });

  describe("#where_object_changes_from", { meta: { versioning: true } }, () => {
    it("requires its argument to be a Hash", async () => {
      expect(() => versionClass().whereObjectChangesFrom(":foo" as never)).toThrow(ArgumentError);
      expect(() => versionClass().whereObjectChangesFrom([] as never)).toThrow(ArgumentError);
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_object_changes_from method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });
        const versions = await bicycle.versions.toArray();
        const whereObjectChangesFrom = vi
          .spyOn(adapter, "whereObjectChangesFrom")
          .mockReturnValue([1].map((i) => versions[i]).filter((v) => v != null));

        PaperTrail.config().objectChangesAdapter = adapter;
        await expectSameVersions(
          bicycle,
          bicycle.versions.whereObjectChangesFrom({ name: "abc" }),
          [1],
        );
        expect(whereObjectChangesFrom).toHaveBeenCalledWith(versionClass(), { name: "abc" });
      });

      it("defaults to the original behavior", async () => {
        PaperTrail.config().objectChangesAdapter = new (class {})();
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
          await expectSameVersions(
            bicycle,
            bicycle.versions.whereObjectChangesFrom({ name: "abc" }),
            [1],
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        await record.saveBang();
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

        await expectVersions(record.versions.whereObjectChangesFrom({ name }), [1]);
        await expectVersions(
          record.versions.whereObjectChangesFrom({ [nameOfIntegerColumn]: 100 }),
          [2],
        );
        await expectVersions(
          record.versions.whereObjectChangesFrom({ [nameOfIntegerColumn]: int }),
          [],
        );
        await expectVersions(
          record.versions.whereObjectChangesFrom({ [nameOfIntegerColumn]: 100, name: "foobar" }),
          [2],
        );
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
      expect(() => versionClass().whereObjectChangesTo(":foo" as never)).toThrow(ArgumentError);
      expect(() => versionClass().whereObjectChangesTo([] as never)).toThrow(ArgumentError);
    });

    describe("with object_changes_adapter configured", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's where_object_changes_to method", async () => {
        const adapter = new CustomObjectChangesAdapter();
        const bicycle = await model.createBang({ name: "abc" });
        await bicycle.updateBang({ name: "xyz" });
        const versions = await bicycle.versions.toArray();
        const whereObjectChangesTo = vi
          .spyOn(adapter, "whereObjectChangesTo")
          .mockReturnValue([1].map((i) => versions[i]).filter((v) => v != null));

        PaperTrail.config().objectChangesAdapter = adapter;
        await expectSameVersions(
          bicycle,
          bicycle.versions.whereObjectChangesTo({ name: "xyz" }),
          [1],
        );
        expect(whereObjectChangesTo).toHaveBeenCalledWith(versionClass(), { name: "xyz" });
      });

      it("defaults to the original behavior", async () => {
        PaperTrail.config().objectChangesAdapter = new (class {})();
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
          await expectSameVersions(
            bicycle,
            bicycle.versions.whereObjectChangesTo({ name: "xyz" }),
            [1],
          );
        }
      });
    });

    if (columnType === "text") {
      it("raises error", async () => {
        await record.saveBang();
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

        await expectVersions(record.versions.whereObjectChangesTo({ name }), [0]);
        await expectVersions(
          record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: 100 }),
          [1],
        );
        await expectVersions(
          record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: int }),
          [2],
        );
        await expectVersions(
          record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: 100, name: "foobar" }),
          [1],
        );
        await expectVersions(
          record.versions.whereObjectChangesTo({ [nameOfIntegerColumn]: -1 }),
          [],
        );
      });

      it("escapes values", async () => {
        await record.updateBang({ name });
        await record.updateBang({ name: "foobar" });

        expect(await record.versions.whereObjectChangesTo({ name: "f%%bar" })).toEqual([]);
      });
    }
  });
}
