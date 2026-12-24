import { describe, it } from "vitest";
import { Migration } from "@blazetrails/activerecord";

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
});
