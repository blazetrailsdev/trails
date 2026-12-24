import { VERSION, type AbstractAdapter } from "@blazetrails/activerecord";
import type { Column } from "@blazetrails/activerecord/connection-adapters/column.js";
import type { SchemaDumper as ActiveRecordSchemaDumper } from "@blazetrails/activerecord/schema-dumper.js";
import { delegateMissingTo, isPlainObject } from "@blazetrails/activesupport";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { StrongMigrations } from "./namespaces.js";

export const SchemaDumper = {
  /** @noRailsEquivalent PERMANENT */
  async new(
    this: typeof ActiveRecordSchemaDumper,
    connection: AbstractAdapter,
    ...args: unknown[]
  ): Promise<ActiveRecordSchemaDumper> {
    if (!StrongMigrations.alphabetizeSchema) {
      return (await rbCallSuper(
        this,
        SchemaDumper.new,
        connection,
        ...args,
      )) as ActiveRecordSchemaDumper;
    }

    return (await rbCallSuper(
      this,
      SchemaDumper.new,
      new WrappedConnection(connection),
      ...args,
    )) as ActiveRecordSchemaDumper;
  },
};

export class WrappedConnection {
  /** @internal */
  readonly _connection: AbstractAdapter;

  static {
    delegateMissingTo.call(this, "_connection");
  }

  constructor(connection: AbstractAdapter) {
    this._connection = connection;
  }

  async columns(
    ...args: Parameters<AbstractAdapter["columns"]>
  ): Promise<Column[] | Record<string, Column[]>> {
    const columns = (await this._connection.columns(...args)) as
      Column[] | Record<string, Column[]>;
    if (parseFloat(VERSION.STRING) >= 8.2 && isPlainObject(columns)) {
      return Object.fromEntries(
        Object.entries(columns).map(([k, v]) => [k, sortBy(v, (column) => column.name)]),
      );
    } else {
      return sortBy(columns as Column[], (column) => column.name);
    }
  }
}
