import { Database, type Statement } from "@blazetrails/sqlite3";
import { describe, expectTypeOf, it } from "vitest";

declare const db: Database;

describe("Database", () => {
  it("answers rows", () => {
    expectTypeOf(db.prepare("select 1")).toEqualTypeOf<Statement | Promise<Statement>>();
    expectTypeOf(db.execute("select ?", [1])).not.toBeAny();
    expectTypeOf(db.changes()).toEqualTypeOf<number | Promise<number>>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    db.execute(1);
  });
});
