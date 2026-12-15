import type { SchemaStatements } from "../connection-adapters/abstract/schema-statements.js";

type FormatterConnection = SchemaStatements;

export type SchemaVersionsFormatterClass = new (connection: FormatterConnection) => {
  format(versions: string | number | Array<string | number>): string;
};

export class DefaultSchemaVersionsFormatter {
  private _connection: FormatterConnection;

  constructor(connection: FormatterConnection) {
    this._connection = connection;
  }

  format(versions: string | number | Array<string | number>): string {
    const smTable = this.connection.quoteTableName(this.connection.pool.schemaMigration.tableName);

    if (Array.isArray(versions)) {
      let sql = `INSERT INTO ${smTable} (version) VALUES\n`;
      sql += [...versions]
        .reverse()
        .map((v) => `(${this.connection.quote(v)})`)
        .join(",\n");
      sql += ";";
      return sql;
    } else {
      return `INSERT INTO ${smTable} (version) VALUES (${this.connection.quote(versions)});`;
    }
  }

  /** @internal */
  private get connection(): FormatterConnection {
    return this._connection;
  }
}
