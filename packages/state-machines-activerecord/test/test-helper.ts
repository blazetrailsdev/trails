import type {} from "@blazetrails/vitest-matchers";
import { Base } from "@blazetrails/activerecord";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { constSet, extend } from "@blazetrails/ruby-compat/include";
import { rbModAttrReader, rbModAttrWriter, TopLevel } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { MacroMethods } from "@blazetrails/state-machines";
import { ActiveRecord } from "@blazetrails/state-machines-activerecord";
import { afterEach, beforeEach } from "vitest";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";

const tables: string[] = [];
const constants: string[] = [];

export function useModels(): void {
  fixtures({}, { useTransactionalTests: false });

  afterEach(async () => {
    for (const name of constants.splice(0)) rbModRemoveConst(TopLevel, name);
    await Base.withConnection(async (connection) => {
      for (const table of tables.splice(0)) await connection.dropTable(table, { ifExists: true });
    });
  });
}

export function denyDirectAssignment(): void {
  let previousDirectAssignment: "allow" | "deny";

  beforeEach(() => {
    previousDirectAssignment = ActiveRecord.directAssignment;
    ActiveRecord.directAssignment = "deny";
  });

  afterEach(() => {
    ActiveRecord.directAssignment = previousDirectAssignment;
  });
}

export function attrAccessor(klass: any, ...names: string[]): void {
  rbModAttrReader(klass.prototype, ...names);
  rbModAttrWriter(klass.prototype, ...names);
}

export async function createTable(
  tableName: string,
  block: (t: any) => void = (t) => t.string("state"),
): Promise<void> {
  tables.push(tableName);
  await Base.withConnection((connection) =>
    connection.createTable(tableName, { force: true }, block),
  );
}

export async function addColumn(
  klass: any,
  name: string,
  type: string,
  options: object = {},
): Promise<void> {
  await Base.withConnection((connection) =>
    connection.addColumn(klass.tableName, name, type, options),
  );
  await klass.resetColumnInformation();
  await klass.loadSchema();
}

export async function selectValue(sql: string): Promise<unknown> {
  return Base.withConnection((connection) => connection.selectValue(sql));
}

export async function newModel(
  createTable_: string | false | ((klass: any) => unknown) = "foo",
  block?: (klass: any) => unknown,
): Promise<any> {
  if (typeof createTable_ === "function") {
    block = createTable_;
    createTable_ = "foo";
  }
  const name = createTable_ || "foo";
  const tableName = `${name}_${SecureRandom.hex(6)}`;

  const model: any = class extends Base {
    static override tableName = tableName;

    static {
      extend(this, MacroMethods);
    }

    abortFromCallback(): never {
      kernelThrow(":abort");
    }
  };
  Object.defineProperty(model, "name", {
    value: name[0].toUpperCase() + name.slice(1),
    configurable: true,
  });
  if (createTable_) {
    await createTable(tableName);
    await model.loadSchema();
  }

  await block?.(model);

  if (createTable_) {
    await model.resetColumnInformation();
    await model.loadSchema();
  }
  return model;
}

export async function createInState(
  model: any,
  state: unknown,
  { column = "state", ...attributes }: { column?: string; [attribute: string]: unknown } = {},
): Promise<any> {
  const record = await model.createBang(attributes);
  await record.updateColumn(column, state);
  return record;
}

export function registerConst(name: string, model: any): void {
  constSet(TopLevel, name, model);
  constants.push(name);
}

export async function isTransactionOpen(klass: any): Promise<boolean> {
  return klass.withConnection((connection: any) => connection.isTransactionOpen());
}

export function newSubclass(superclass: any): any {
  const subclass: any = class extends superclass {};
  Object.defineProperty(subclass, "name", { value: superclass.name, configurable: true });
  return subclass;
}
