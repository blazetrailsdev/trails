import { describe, expectTypeOf, it } from "vitest";
import { Migration } from "@blazetrails/activerecord";
import type { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";

describe("a migration names its adapter through Migration.get", () => {
  it("a PostgreSQL migration reaches the PostgreSQL column helpers", () => {
    class CreateUiActions extends Migration.get<PostgreSQLAdapter>(8.1) {
      async up(): Promise<void> {
        await this.createTable("ui_actions", (t) => {
          t.jsonb("params");
          t.uuid("token");
        });
        await this.changeTable("ui_actions", (t) => {
          t.jsonb("result");
        });
      }
      async down(): Promise<void> {
        await this.dropTable("ui_actions", (t) => {
          t.jsonb("params");
        });
      }
    }
    expectTypeOf(CreateUiActions).toExtend<new () => Migration>();
  });

  it("a migration that names no adapter still rejects a PostgreSQL helper", () => {
    void class extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.createTable("ui_actions", (t) => {
          // @ts-expect-error jsonb is declared on the PostgreSQL TableDefinition only
          t.jsonb("params");
        });
      }
    };
  });
});

describe("the options a migration passes to a schema method", () => {
  it("removeIndex takes an algorithm in both forms", () => {
    void class extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.removeIndex("users", "name", { algorithm: "concurrently" });
        await this.removeIndex("users", { column: "name", algorithm: "concurrently" });
        // @ts-expect-error `algorithim` is misspelt
        await this.removeIndex("users", "name", { algorithim: "concurrently" });
        // @ts-expect-error `colum` is misspelt
        await this.removeIndex("users", { colum: "name" });
      }
    };
  });

  it("removeIndex takes every addIndex option", () => {
    void class extends Migration.get(8.1) {
      async up(): Promise<void> {
        const options = { unique: true, where: "active", order: "desc", ifExists: true } as const;
        await this.removeIndex("users", "name", options);
        await this.removeIndex("users", { column: ["name", "id"], ...options });
        await (await this.connection).removeIndex("users", "name", options);
        await this.changeTable("users", async (t) => {
          await t.removeIndex("name", { unique: true, include: ["id"], nullsNotDistinct: true });
        });
      }
    };
  });

  it("addReference and addBelongsTo take an object for index and foreignKey", () => {
    void class extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.addReference("users", "order", { index: { algorithm: "concurrently" } });
        await this.addReference("users", "order", { foreignKey: { validate: false } });
        await this.addBelongsTo("users", "order", { index: { algorithm: "concurrently" } });
        await this.addBelongsTo("users", "order", { foreignKey: { validate: false } });
        // @ts-expect-error `algorithim` is misspelt
        await this.addReference("users", "order", { index: { algorithim: "concurrently" } });
        // @ts-expect-error `forignKey` is misspelt
        await this.addBelongsTo("users", "order", { forignKey: true });
      }
    };
  });

  it("columnExists and indexExists take the keys they compare", () => {
    void class extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.columnExists("users", "name", "string", { limit: 10, null: false });
        await this.indexExists("users", "name", { unique: true, include: ["id"], valid: true });
        await (await this.connection).columnExists("users", "name", "string", { limit: 10 });
        await (await this.connection).indexExists("users", "name", { nullsNotDistinct: true });
        await this.columnExists("users", "name", "decimal", { precision: null, scale: null });
        await this.indexExists("users", "name", { name: null, unique: null, valid: null });
        // @ts-expect-error a limit is a number
        await (await this.connection).columnExists("users", "name", "string", { limit: "ten" });
        // @ts-expect-error index_exists? drops if_exists
        await (await this.connection).indexExists("users", "name", { ifExists: true });
        // @ts-expect-error `limt` is misspelt
        await this.columnExists("users", "name", "string", { limt: 10 });
        // @ts-expect-error a limit is a number
        await this.columnExists("users", "name", "string", { limit: "ten" });
        // @ts-expect-error unique is a flag
        await this.indexExists("users", "name", { unique: "yes" });
        // @ts-expect-error `uniqe` is misspelt
        await this.indexExists("users", "name", { uniqe: true });
      }
    };
  });

  it("takes what Rails takes as options", () => {
    void class extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.createTable("x", (t) => {
          t.string("e", { index: { unique: true } });
        });
        await this.changeTable("x", async (t) => {
          await t.string("e", { index: { unique: true } });
        });
        await this.addColumn("x", "e", "string", { index: { unique: true } });
        await this.addIndex("x", "a", { opclass: "gin_trgm_ops" });
        await this.changeColumn("x", "a", "decimal", { using: "a::decimal" });
        await this.dropTable("x", { id: "uuid" }, (t) => {
          t.string("e");
        });
        await this.removeIndex("x", { column: "a", unique: true });
        await this.removeForeignKey("x", "y", { onDelete: "nullify" });
        // @ts-expect-error `uniqe` is misspelt
        await this.addColumn("x", "e", "string", { index: { uniqe: true } });
        // @ts-expect-error `usin` is misspelt
        await this.changeColumn("x", "a", "decimal", { usin: "a::decimal" });
        // @ts-expect-error `onDelet` is misspelt
        await this.removeForeignKey("x", "y", { onDelet: "nullify" });
      }
    };
  });
});
