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
  const siblings: [string, string[], string][] = [
    ["addColumn", ["accounts", "extra_col", "string"], "3"],
    ["changeColumn", ["accounts", "firm_name", "string"], "3"],
    ["removeColumn", ["accounts", "firm_name", "string"], "2..3"],
    ["addReference", ["accounts", "owner"], "2"],
    ["removeReference", ["accounts", "owner"], "2"],
    ["removeForeignKey", ["accounts", "companies"], "1..2"],
    ["removeCheckConstraint", ["accounts", "id > 0"], "1..2"],
    ["addTimestamps", ["accounts"], "1"],
    ["renameTable", ["accounts", "accounts2"], "2"],
  ];
  const methods = connection as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  for (const [name, args, expected] of siblings) {
    const given = args.length + 1;
    calls.push(
      [
        () => methods[name](...args, "extra"),
        `wrong number of arguments (given ${given}, expected ${expected})`,
      ],
      [
        () => methods[name](...args, {}, "extra"),
        `wrong number of arguments (given ${given + 1}, expected ${expected})`,
      ],
    );
  }
  for (const [call, message] of calls) {
    await expect(call()).rejects.toThrow(message);
  }
});

it("a migration forwards an extra positional argument to the adapter", async () => {
  const migration = new Migration.Current();
  const methods = migration as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  await migration.suppressMessages(async () => {
    for (const [name, ...args] of [
      ["removeColumn", "accounts", "firm_name", "string"],
      ["removeForeignKey", "accounts", "companies"],
      ["removeCheckConstraint", "accounts", "id > 0"],
    ]) {
      await expect(methods[name](...args, "extra")).rejects.toThrow(
        `(given ${args.length + 1}, expected `,
      );
      await expect(methods[name](...args, {}, "extra")).rejects.toThrow(
        `(given ${args.length + 2}, expected `,
      );
    }
  });
});

it("an old migration version raises on an extra positional argument", async () => {
  const migration = new (Migration.get(4.2))();
  await expect(migration.addForeignKey(...afterHash("accounts", "companies"))).rejects.toThrow(
    "(given 4, expected 2)",
  );
  await expect(migration.removeIndex(...afterHash("accounts", "firm_id"))).rejects.toThrow(
    "(given 4, expected 1..2)",
  );
  const methods = migration as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  for (const [name, args, expected] of [
    ["addColumn", ["accounts", "extra_col", "string"], "3"],
    ["changeColumn", ["accounts", "firm_name", "string"], "3"],
    ["addReference", ["accounts", "owner"], "2"],
    ["addTimestamps", ["accounts"], "1"],
    ["renameTable", ["accounts", "accounts2"], "2"],
  ] as [string, string[], string][]) {
    await expect(methods[name](...args, {}, "extra")).rejects.toThrow(
      `(given ${args.length + 2}, expected ${expected})`,
    );
  }
});
