import { expect, it } from "vitest";
import { Base, Migration } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";

fixtures({});

const extra = "extra" as never;
const twoHashes = ["accounts", "firm_id", {}, {}] as unknown as [string];
const afterHash = (...args: string[]) => [...args, {}, "extra"] as unknown as [string, string];

it("an extra positional argument is an ArgumentError on every adapter", async () => {
  const connection = await Base.leaseConnection();
  const given3 = "wrong number of arguments (given 3, expected ";
  const calls: [() => Promise<unknown>, string][] = [
    [() => connection.removeIndex("accounts", "firm_id", extra), `${given3}1..2)`],
    [() => connection.removeIndex(...twoHashes), `${given3}1..2)`],
    [() => connection.addForeignKey("accounts", "companies", extra), `${given3}2)`],
    [() => connection.addCheckConstraint("accounts", "id > 0", extra), `${given3}2)`],
    [() => connection.removeIndex(...afterHash("accounts", "firm_id")), "(given 4, expected 1..2)"],
    [
      () => connection.addForeignKey(...afterHash("accounts", "companies")),
      "(given 4, expected 2)",
    ],
    [
      () => connection.addCheckConstraint(...afterHash("accounts", "id > 0")),
      "(given 4, expected 2)",
    ],
  ];
  for (const [call, message] of calls) {
    await expect(call()).rejects.toThrow(message);
  }
});

it("an old migration version raises on an extra positional argument", async () => {
  const migration = new (Migration.get(4.2))();
  await expect(migration.addForeignKey(...afterHash("accounts", "companies"))).rejects.toThrow(
    "(given 4, expected 2)",
  );
  await expect(migration.removeIndex(...afterHash("accounts", "firm_id"))).rejects.toThrow(
    "(given 4, expected 1..2)",
  );
});
