import { ConnectionPool } from "@blazetrails/connection-pool";
import { describe, expectTypeOf, it } from "vitest";

class Client {
  async get(key: string): Promise<string | null> {
    return key;
  }
}

describe("ConnectionPool", () => {
  const pool = new ConnectionPool({ size: 5, timeout: 5 }, () => new Client());

  it("yields a connection, and answers what the block does", () => {
    expectTypeOf(pool).toEqualTypeOf<ConnectionPool<Client>>();
    expectTypeOf(pool.with((client) => client.get("key"))).toEqualTypeOf<Promise<string | null>>();
    pool.with({ timeout: 1 }, (client) => expectTypeOf(client).toEqualTypeOf<Client>());
  });

  it("counts its connections", () => {
    expectTypeOf(pool.size).toEqualTypeOf<number>();
    expectTypeOf(pool.available()).toEqualTypeOf<number>();
  });

  it("needs a block", () => {
    // @ts-expect-error Ruby raises ArgumentError: Connection pool requires a block
    new ConnectionPool({ size: 5 });
  });
});
