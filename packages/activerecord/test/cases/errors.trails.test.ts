import { ActionableError } from "@blazetrails/activesupport";
import { describe, expect, it, vi } from "vitest";

import { DeleteRestrictionError } from "../../lib/associations/errors.js";
import {
  ActiveRecordError,
  MismatchedForeignKey,
  NoDatabaseError,
  RecordNotFound,
  StatementInvalid,
} from "../../lib/errors.js";
import { TooManyRecords } from "../../lib/nested-attributes.js";
import { DatabaseTasks } from "../../lib/tasks/database-tasks.js";

const bigintColumn = { sqlType: "bigint", type: "integer", isBigint: () => true };

describe("MismatchedForeignKey setQuery (trails-only)", () => {
  it("awaits an async queryParser before rebuilding", async () => {
    const original = new MismatchedForeignKey({
      message: "boom",
      queryParser: async () => ({
        table: "engines",
        foreignKey: "car_id",
        targetTable: "cars",
        primaryKey: "id",
        primaryKeyColumn: bigintColumn,
      }),
    });

    const rebuilt = (await original.setQuery("ALTER TABLE `engines`", [])) as MismatchedForeignKey;

    expect(rebuilt.message).toContain("which has type `bigint`");
    expect(rebuilt.stack).toBe(original.stack);
  });

  it("rebuilds the exception with parsed details when built with a queryParser and no sql", () => {
    const original = new MismatchedForeignKey({
      message: "Cannot add foreign key constraint",
      binds: [],
      connectionPool: "pool-sentinel",
      queryParser: (sql) => {
        expect(sql).toBe("ALTER TABLE `engines` ADD CONSTRAINT fk");
        return {
          table: "engines",
          foreignKey: "car_id",
          targetTable: "cars",
          primaryKey: "id",
          primaryKeyColumn: bigintColumn,
        };
      },
    });

    const rebuilt = original.setQuery("ALTER TABLE `engines` ADD CONSTRAINT fk", [
      "b",
    ]) as MismatchedForeignKey;

    expect(rebuilt).not.toBe(original);
    expect(rebuilt).toBeInstanceOf(MismatchedForeignKey);
    expect(rebuilt.sql).toBe("ALTER TABLE `engines` ADD CONSTRAINT fk");
    expect(rebuilt.binds).toEqual(["b"]);
    expect(rebuilt.connectionPool).toBe("pool-sentinel");
    expect(rebuilt.message).toContain(
      "Column `car_id` on table `engines` does not match column `id` on `cars`",
    );
    expect(rebuilt.message).toContain("which has type `bigint`");
    expect(rebuilt.message).toContain("\nOriginal message: Cannot add foreign key constraint");
    expect(rebuilt.stack).toBe(original.stack);
    expect(rebuilt.message).toContain("`t.bigint :car_id`");
  });

  it("falls back to the plain setQuery assign when sql was supplied at construction", () => {
    const original = new MismatchedForeignKey({
      message: "boom",
      sql: "CREATE TABLE t",
      binds: [],
      queryParser: () => ({ table: "t" }),
    });

    const result = original.setQuery("OTHER SQL", ["x"]) as StatementInvalid;

    expect(result).toBe(original);
    expect(result.sql).toBe("CREATE TABLE t");
  });

  it("falls back to the plain setQuery assign when no queryParser was given", () => {
    const original = new MismatchedForeignKey({ message: "boom" });

    const result = original.setQuery("ALTER TABLE `x`", ["y"]) as StatementInvalid;

    expect(result).toBe(original);
    expect(result).toBeInstanceOf(StatementInvalid);
    expect(result.sql).toBe("ALTER TABLE `x`");
    expect(result.binds).toEqual(["y"]);
  });
});

describe("fully-qualified error names (trails-only)", () => {
  it("names every ActiveRecord error the way Ruby's e.class.name does", () => {
    expect(new StatementInvalid("x").name).toBe("ActiveRecord::StatementInvalid");
    expect(new RecordNotFound("x").name).toBe("ActiveRecord::RecordNotFound");
    expect(new ActiveRecordError("x").name).toBe("ActiveRecord::ActiveRecordError");
    expect(new DeleteRestrictionError("cars").name).toBe("ActiveRecord::DeleteRestrictionError");
    expect(new TooManyRecords("x").name).toBe("ActiveRecord::NestedAttributes::TooManyRecords");
  });
});

describe("NoDatabaseError (trails-only)", () => {
  it("offers a Create database action that creates the current database", async () => {
    const createCurrent = vi.spyOn(DatabaseTasks, "createCurrent").mockResolvedValue();
    try {
      expect(Object.keys(ActionableError.actions(new NoDatabaseError()))).toEqual([
        "Create database",
      ]);
      await ActionableError.dispatch(NoDatabaseError, "Create database");
      expect(createCurrent).toHaveBeenCalledOnce();
    } finally {
      createCurrent.mockRestore();
    }
  });
});
