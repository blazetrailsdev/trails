import { Client, type Mysql2Result } from "@blazetrails/mysql2";
import { describe, expectTypeOf, it } from "vitest";

declare const client: Client;
declare const result: Mysql2Result<Record<string, unknown>>;

describe("Client", () => {
  it("answers a result", () => {
    expectTypeOf(result.toA()).toEqualTypeOf<Record<string, unknown>[]>();
    expectTypeOf(result.first()).toEqualTypeOf<Record<string, unknown> | null>();
    expectTypeOf(client.escape("a'b")).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises TypeError: wrong argument type Integer (expected String)
    client.query(1);
  });
});
