import type { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { ambientConnection } from "../../../activerecord/test/support/rocket-tables.js";

type Connection = Awaited<ReturnType<typeof ambientConnection>>;
type TableBlock = Extract<Parameters<Connection["createTable"]>[1], (...args: never[]) => unknown>;

let count = 0;

export function withModel(klass: typeof Base, table: TableBlock): void {
  const tableName = `with_model_${klass.name.toLowerCase()}s_${++count}`;
  klass.tableName = tableName;

  beforeAll(async () => {
    await (await ambientConnection()).createTable(tableName, { force: true }, table);
    constSet(TopLevel, klass.name, klass);
    await klass.loadSchema();
  });

  afterAll(async () => {
    rbModRemoveConst(TopLevel, klass.name);
    await (await ambientConnection()).dropTable(tableName, { ifExists: true });
  });
}

export function useTransactions(): void {
  beforeEach(async () => {
    await (await ambientConnection()).beginTransaction({ joinable: false });
  });

  afterEach(async () => {
    await (await ambientConnection()).rollbackTransaction();
  });
}
