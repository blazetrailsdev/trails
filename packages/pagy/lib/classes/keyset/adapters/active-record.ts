interface Connection {
  quoteTableName(table: unknown): string;
  quoteColumnName(column: unknown): string;
}

interface Model {
  connectionPool(): {
    withConnection<T>(block: (connection: Connection) => T | Promise<T>): Promise<T>;
  };
  typeForAttribute(name: string): { cast(value: unknown): unknown };
}

interface Relation {
  orderValues: { value: { name: string }; direction: string }[];
  selectValues: unknown[];
  model: Model;
  select(...columns: string[]): Relation;
  where(predicate: unknown, args: Record<string, unknown>): Relation;
}

interface ActiveRecordHost {
  _set: Relation;
  _keyset: Record<string, string>;
}

export const ActiveRecord = {
  /** @internal */
  extractKeyset(this: ActiveRecordHost): Record<string, string> {
    const keyset: Record<string, string> = {};
    for (const node of this._set.orderValues) {
      keyset[node.value.name] ??= node.direction;
    }
    return keyset;
  },

  /** @internal */
  keysetAttributesFrom(this: ActiveRecordHost, record: unknown): unknown {
    return (record as { slice(...keys: string[]): unknown }).slice(...Object.keys(this._keyset));
  },

  /** @internal */
  async quotedIdentifiers(this: ActiveRecordHost, table: unknown): Promise<Record<string, string>> {
    return await this._set.model
      .connectionPool()
      .withConnection((connection) =>
        Object.fromEntries(
          Object.keys(this._keyset).map((column) => [
            column,
            `${connection.quoteTableName(table)}.${connection.quoteColumnName(column)}`,
          ]),
        ),
      );
  },

  /** @internal */
  typecast(this: ActiveRecordHost, attributes: Record<string, unknown>): Record<string, unknown> {
    const model = this._set.model;
    const result: Record<string, unknown> = {};
    for (const k of Object.keys(this._keyset)) {
      result[k] = model.typeForAttribute(k).cast(attributes[k]);
    }
    return result;
  },

  /** @internal */
  ensureSelect(this: ActiveRecordHost): void {
    if (this._set.selectValues.length === 0) return;

    this._set = this._set.select(...Object.keys(this._keyset).map((k) => `:${k}`));
  },

  /** @internal */
  applyWhere(
    this: ActiveRecordHost,
    predicate: unknown,
    arguments_: Record<string, unknown>,
  ): void {
    this._set = this._set.where(predicate, arguments_);
  },
};
