import { Database, type Statement } from "@blazetrails/sqlite3";
import { describe, expectTypeOf, it } from "vitest";

declare const db: Database;

describe("Database", () => {
  it("answers rows", () => {
    expectTypeOf(db.prepare("select 1")).toEqualTypeOf<Statement | Promise<Statement>>();
    expectTypeOf(db.execute("select ?", [1])).toEqualTypeOf<Promise<readonly unknown[]>>();
    expectTypeOf(db.execute("select 1", [], (row) => row)).toEqualTypeOf<Promise<void>>();
    expectTypeOf(db.changes()).toEqualTypeOf<number | Promise<number>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'encoding' for an Integer
    db.execute(1);
  });
});
