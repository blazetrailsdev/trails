import {
  type ColumnType,
  type ColumnOptions,
  type ReferentialAction,
  ColumnDefinition,
  AddColumnDefinition,
  AlterTable,
  CreateIndexDefinition,
  IndexDefinition,
  type AddIndexOptions,
  ForeignKeyDefinition,
  CheckConstraintDefinition,
  PrimaryKeyDefinition,
  TableDefinition,
} from "./schema-definitions.js";
import type { SchemaQuoter } from "./assert-schema-adapter.js";
import { ArgumentError, type ValueType } from "@blazetrails/activemodel";
import { wrap } from "@blazetrails/activesupport";

export interface SchemaCreationConn extends SchemaQuoter {
  typeToSql(type: ColumnType, options?: ColumnOptions): string;
  supportsCheckConstraints(): Promise<boolean>;
  supportsExclusionConstraints(): boolean;
  supportsIndexInclude(): Promise<boolean>;
  supportsIndexesInCreate(): boolean;
  supportsNullsNotDistinct(): Promise<boolean>;
  supportsPartialIndex(): boolean;
  supportsUniqueConstraints(): boolean;
  useForeignKeys(): boolean;
  lookupCastType(sqlType: string | null): ValueType;
}

interface IndexVisitor {
  indexInCreate(
    tableName: string,
    columnName: string | string[],
    options: AddIndexOptions,
  ): Promise<string>;
}

export class SchemaCreation {
  private cache = new Map<abstract new (...args: never[]) => object, string>();

  constructor(protected conn: SchemaCreationConn) {}

  async accept(o: object): Promise<string> {
    const klass = o.constructor as abstract new (...args: never[]) => object;
    const m =
      this.cache.get(klass) ||
      this.cache.set(klass, `visit${klass.name.split("::").at(-1)}`).get(klass)!;
    return (this as unknown as Record<string, (o: object) => Promise<string> | string>)[m](o);
  }

  /** @internal */
  protected quoteColumnName(name: unknown): string {
    return this.conn.quoteColumnName(name);
  }

  /** @internal */
  protected quoteTableName(name: unknown): string {
    return this.conn.quoteTableName(name);
  }

  /** @internal */
  protected quoteDefaultExpression(value: unknown, column: unknown): string {
    return this.conn.quoteDefaultExpression(value, column);
  }

  /** @internal */
  protected lookupCastType(sqlType: string | null): ValueType {
    return this.conn.lookupCastType(sqlType);
  }

  /** @internal */
  protected typeToSql(type: ColumnType, options: ColumnOptions = {}): string {
    return this.conn.typeToSql(type, options);
  }

  protected optionsIncludeDefault(options: ColumnOptions): boolean {
    if (!("default" in options) || options.default === undefined) return false;
    return !(options.null === false && options.default === null);
  }

  /** @internal */
  protected supportsIndexesInCreate(): boolean {
    return this.conn.supportsIndexesInCreate();
  }

  /** @internal */
  protected useForeignKeys(): boolean {
    return this.conn.useForeignKeys();
  }

  /** @internal */
  protected async quotedColumnsForIndex(
    columnNames: string[],
    options: {
      length?: number | Record<string, number>;
      order?: string | Record<string, string>;
      opclass?: string | Record<string, string>;
    },
  ): Promise<string> {
    const host = this.conn as SchemaQuoter & {
      quotedColumnsForIndex?(cols: string[], options: Record<string, unknown>): Promise<string>;
    };
    if (typeof host.quotedColumnsForIndex === "function") {
      return host.quotedColumnsForIndex(columnNames, options);
    }
    return columnNames.map((c) => this.conn.quoteColumnName(c)).join(", ");
  }

  protected supportsPartialIndex(): boolean {
    return this.conn.supportsPartialIndex();
  }

  /** @internal */
  protected async supportsCheckConstraints(): Promise<boolean> {
    return this.conn.supportsCheckConstraints();
  }

  protected async supportsIndexInclude(): Promise<boolean> {
    return this.conn.supportsIndexInclude();
  }

  /** @internal */
  protected supportsExclusionConstraints(): boolean {
    return this.conn.supportsExclusionConstraints();
  }

  /** @internal */
  protected supportsUniqueConstraints(): boolean {
    return this.conn.supportsUniqueConstraints();
  }

  protected async supportsNullsNotDistinct(): Promise<boolean> {
    return this.conn.supportsNullsNotDistinct();
  }

  /** @missingRailsCall order:accept,map — CONVERGEABLE schema-creation-visit-alter-table-maps-through-an-awaiting-map */
  protected async visitAlterTable(o: AlterTable): Promise<string> {
    let sql = `ALTER TABLE ${this.conn.quoteTableName(o.name)} `;

    const adds: string[] = [];
    for (const col of o.adds) adds.push(await this.accept(col));
    sql += adds.join(" ");
    const foreignKeyAdds: string[] = [];
    for (const fk of o.foreignKeyAdds) foreignKeyAdds.push(await this.visitAddForeignKey(fk));
    sql += foreignKeyAdds.join(" ");
    sql += o.foreignKeyDrops.map((fk) => this.visitDropForeignKey(fk)).join(" ");
    const checkConstraintAdds: string[] = [];
    for (const con of o.checkConstraintAdds) {
      checkConstraintAdds.push(await this.visitAddCheckConstraint(con));
    }
    sql += checkConstraintAdds.join(" ");
    const checkConstraintDrops: string[] = [];
    for (const con of o.checkConstraintDrops) {
      checkConstraintDrops.push(await this.visitDropCheckConstraint(con));
    }
    sql += checkConstraintDrops.join(" ");
    sql += o.constraintDrops.map((con) => this.visitDropConstraint(con)).join(" ");

    return sql;
  }

  protected async visitColumnDefinition(o: ColumnDefinition): Promise<string> {
    o.sqlType ??= this.typeToSql(o.type, o.options);
    let columnSql = `${this.conn.quoteColumnName(o.name)} ${o.sqlType}`;
    if (o.type !== "primary_key") {
      columnSql = await this.addColumnOptionsBang(columnSql, this.columnOptions(o));
    }
    return columnSql;
  }

  protected async visitAddColumnDefinition(o: AddColumnDefinition): Promise<string> {
    return `ADD ${await this.accept(o.column)}`;
  }

  protected async visitTableDefinition(o: TableDefinition): Promise<string> {
    let createSql = `CREATE${this.tableModifierInCreate(o)} TABLE`;
    if (o.ifNotExists) createSql += " IF NOT EXISTS";
    createSql += ` ${this.conn.quoteTableName(o.name)}`;

    const statements: string[] = [];
    for (const visit of o.columns.map((c) => () => this.accept(c))) {
      statements.push(await visit());
    }

    const primaryKeys = o.primaryKeys();
    if (primaryKeys) statements.push(await this.accept(primaryKeys));

    if (this.supportsIndexesInCreate()) {
      for (const [columnName, options] of o.indexes) {
        statements.push(
          await (this as Partial<IndexVisitor>).indexInCreate!(o.name, columnName, options),
        );
      }
    }

    if (this.useForeignKeys()) {
      for (const fk of o.foreignKeys) {
        statements.push(this.visitForeignKeyDefinition(fk));
      }
    }

    if (await this.supportsCheckConstraints()) {
      for (const chk of o.checkConstraints) {
        statements.push(this.visitCheckConstraintDefinition(chk));
      }
    }

    if (this.supportsExclusionConstraints()) {
      for (const exc of (o as TableDefinition & { exclusionConstraints: object[] })
        .exclusionConstraints) {
        statements.push(await this.accept(exc));
      }
    }

    if (this.supportsUniqueConstraints()) {
      for (const exc of (o as TableDefinition & { uniqueConstraints: object[] })
        .uniqueConstraints) {
        statements.push(await this.accept(exc));
      }
    }

    if (statements.length > 0) createSql += ` (${statements.join(", ")})`;
    createSql = this.addTableOptionsBang(createSql, o);
    if (o.as) createSql += ` AS ${this.toSql(o.as)}`;

    return createSql;
  }

  /** @internal */
  protected visitPrimaryKeyDefinition(o: PrimaryKeyDefinition): string {
    return `PRIMARY KEY (${o.name.map((name) => this.conn.quoteColumnName(name)).join(", ")})`;
  }

  protected visitForeignKeyDefinition(o: ForeignKeyDefinition): string {
    const quotedColumns = wrap(o.column)
      .map((c) => this.conn.quoteColumnName(c))
      .join(", ");
    const quotedPrimaryKeys = wrap(o.primaryKey)
      .map((c) => this.conn.quoteColumnName(c))
      .join(", ");
    let sql = `CONSTRAINT ${this.conn.quoteColumnName(o.name)} `;
    sql += `FOREIGN KEY (${quotedColumns}) `;
    sql += `REFERENCES ${this.conn.quoteTableName(o.toTable)} (${quotedPrimaryKeys})`;
    if (o.onDelete) sql += ` ${this.actionSql("DELETE", o.onDelete)}`;
    if (o.onUpdate) sql += ` ${this.actionSql("UPDATE", o.onUpdate)}`;
    return sql;
  }

  /** @internal */
  protected async visitAddForeignKey(o: ForeignKeyDefinition): Promise<string> {
    return `ADD ${await this.accept(o)}`;
  }

  /** @internal */
  protected visitDropConstraint(name: string | undefined): string {
    return `DROP CONSTRAINT ${this.conn.quoteColumnName(name)}`;
  }

  /** @internal */
  protected visitDropForeignKey(name: string | undefined): string {
    return `DROP CONSTRAINT ${this.quoteColumnName(name)}`;
  }

  /** @internal */
  protected async visitDropCheckConstraint(name: string | undefined): Promise<string> {
    return `DROP CONSTRAINT ${this.quoteColumnName(name)}`;
  }

  protected async visitCreateIndexDefinition(o: CreateIndexDefinition): Promise<string> {
    const index = o.index;
    const parts: string[] = ["CREATE"];
    if (index.unique) parts.push("UNIQUE");
    parts.push("INDEX");
    if (o.algorithm) parts.push(o.algorithm);
    if (o.ifNotExists) parts.push("IF NOT EXISTS");
    if (index.type) parts.push(index.type);
    parts.push(
      `${this.conn.quoteColumnName(index.name)} ON ${this.conn.quoteTableName(index.table)}`,
    );
    if (this.supportsIndexUsing() && index.using) parts.push(`USING ${index.using}`);
    parts.push(`(${await this.quotedColumns(index)})`);
    if ((await this.supportsIndexInclude()) && index.include != null) {
      const pg = this as {
        quotedIncludeColumns?(o: string | string[]): Promise<string>;
      };
      parts.push(`INCLUDE (${await pg.quotedIncludeColumns!(index.include)})`);
    }
    if ((await this.supportsNullsNotDistinct()) && index.nullsNotDistinct)
      parts.push("NULLS NOT DISTINCT");
    if (this.supportsPartialIndex() && index.where) parts.push(`WHERE ${index.where}`);
    return parts.join(" ");
  }

  protected visitCheckConstraintDefinition(o: CheckConstraintDefinition): string {
    return `CONSTRAINT ${o.name} CHECK (${o.expression})`;
  }

  /** @internal */
  protected async visitAddCheckConstraint(o: CheckConstraintDefinition): Promise<string> {
    return `ADD ${await this.accept(o)}`;
  }

  /** @internal */
  protected async quotedColumns(o: IndexDefinition): Promise<string> {
    return typeof o.columns === "string"
      ? o.columns
      : this.quotedColumnsForIndex(o.columns, o.columnOptions());
  }

  protected supportsIndexUsing(): boolean {
    return true;
  }

  /** @internal */
  protected addTableOptionsBang(createSql: string, o: TableDefinition): string {
    if (o.options) createSql += ` ${o.options}`;
    return createSql;
  }

  /** @internal */
  protected columnOptions(o: ColumnDefinition): Record<string, unknown> {
    return { ...o.options, column: o };
  }

  /** @internal */
  protected async addColumnOptionsBang(
    sql: string,
    options: ColumnOptions & { column?: unknown },
  ): Promise<string> {
    if (this.optionsIncludeDefault(options)) {
      sql += ` DEFAULT ${await this.quoteDefaultExpressionForColumnDefinition(options.default, options.column as ColumnDefinition)}`;
    }
    if (options.null === false) {
      sql += " NOT NULL";
    }
    if (options.autoIncrement === true) {
      sql += " AUTO_INCREMENT";
    }
    if (options.primaryKey === true) {
      sql += " PRIMARY KEY";
    }
    return sql;
  }

  /** @internal */
  protected quoteDefaultExpressionForColumnDefinition(
    default_: unknown,
    columnDefinition: ColumnDefinition,
  ): string {
    columnDefinition.castType = this.lookupCastType(columnDefinition.sqlType ?? null);
    return this.quoteDefaultExpression(default_, columnDefinition);
  }

  /** @internal */
  protected toSql(sql: unknown): string {
    if (sql && typeof (sql as { toSql?: unknown }).toSql === "function")
      return (sql as { toSql(): string }).toSql();
    return String(sql);
  }

  /** @internal */
  protected tableModifierInCreate(o: TableDefinition): string {
    return o.temporary ? " TEMPORARY" : "";
  }

  /** @internal */
  actionSql(action: string, dependency: ReferentialAction): string {
    switch (dependency) {
      case "nullify":
        return `ON ${action} SET NULL`;
      case "cascade":
        return `ON ${action} CASCADE`;
      case "restrict":
        return `ON ${action} RESTRICT`;
      default:
        throw new ArgumentError(
          `'${String(dependency)}' is not supported for :on_update or :on_delete.\n` +
            `Supported values are: :nullify, :cascade, :restrict\n`,
        );
    }
  }
}
