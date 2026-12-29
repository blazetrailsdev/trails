import { PG, type Result } from "@blazetrails/pg";
import { describe, expectTypeOf, it } from "vitest";

describe("Connection", () => {
  it("answers a result", async () => {
    const conn = await PG.Connection.new({ dbname: "test" });
    expectTypeOf(conn).toEqualTypeOf<(typeof PG.Connection)["prototype"]>();
    expectTypeOf(await conn.exec("SELECT 1")).toEqualTypeOf<Result>();
    expectTypeOf(PG.Connection.escapeString("a'b")).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 2..4)
    await conn.exec();
  });
});
