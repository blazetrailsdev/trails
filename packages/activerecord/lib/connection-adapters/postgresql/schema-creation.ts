import "../../constants.postgresql-schema-creation.generated.js";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { rtest } from "@blazetrails/ruby-compat/object";
import { wrap } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/activemodel";
import {
  SchemaCreation as AbstractSchemaCreation,
  type SchemaCreationConn,
} from "../abstract/schema-creation.js";

import {
  type ForeignKeyDefinition,
  type AddColumnOptions,
  ChangeColumnDefinition,
  ChangeColumnDefaultDefinition,
  CheckConstraintDefinition,
} from "../abstract/schema-definitions.js";
import { ExclusionConstraintDefinition, UniqueConstraintDefinition } from "./schema-definitions.js";

/** @internal */
export interface PgSchemaCreationHost extends SchemaCreationConn {
  typeToSql(type: string, options?: Record<string, unknown>): string;
  quotedIncludeColumnsForIndex(columnNames: string | string[]): Promise<string>;
  readonly databaseVersion: number | Promise<number>;
}

export class SchemaCreation extends AbstractSchemaCreation {
  declare protected conn: PgSchemaCreationHost;

  protected async quotedIncludeColumnsForIndex(o: string | string[]): Promise<string> {
    return this.conn.quotedIncludeColumnsForIndex(o);
  }

  get databaseVersion(): number | Promise<number> {
    return this.conn.databaseVersion;
  }

  /** @internal */
  protected override async visitAlterTable(o: any): Promise<string> {
    let sql = await super.visitAlterTable(o);
    sql += ((o.constraintValidations as (string | undefined)[] | undefined) ?? [])
      .map((fk) => this.visitValidateConstraint(fk))
      .join(" ");
    const exclusionConstraintAdds: string[] = [];
    for (const con of (o.exclusionConstraintAdds as ExclusionConstraintDefinition[] | undefined) ??
      []) {
      exclusionConstraintAdds.push(await this.visitAddExclusionConstraint(con));
    }
    sql += exclusionConstraintAdds.join(" ");
    const uniqueConstraintAdds: string[] = [];
    for (const con of (o.uniqueConstraintAdds as UniqueConstraintDefinition[] | undefined) ?? []) {
      uniqueConstraintAdds.push(await this.visitAddUniqueConstraint(con));
    }
    sql += uniqueConstraintAdds.join(" ");
    return sql;
  }

  /** @internal */
  protected override async visitAddForeignKey(o: ForeignKeyDefinition): Promise<string> {
    let sql = await super.visitAddForeignKey(o);
    if (!o.isValidate) sql += " NOT VALID";
    return sql;
  }

  protected override visitForeignKeyDefinition(o: ForeignKeyDefinition): string {
    let sql = super.visitForeignKeyDefinition(o);
    if (o.deferrable) sql += ` DEFERRABLE INITIALLY ${o.deferrable.toUpperCase()}`;
    return sql;
  }

  /** @internal */
  protected override visitCheckConstraintDefinition(o: CheckConstraintDefinition): string {
    const sql = super.visitCheckConstraintDefinition(o);
    return o.validate ? sql : `${sql} NOT VALID`;
  }

  /** @internal */
  protected visitValidateConstraint(name: string | undefined): string {
    return `VALIDATE CONSTRAINT ${this.conn.quoteColumnName(name)}`;
  }

  /** @internal */
  protected visitExclusionConstraintDefinition(o: ExclusionConstraintDefinition): string {
    const sql = ["CONSTRAINT"];
    sql.push(this.conn.quoteColumnName(o.name));
    sql.push("EXCLUDE");
    if (o.using) sql.push(`USING ${o.using}`);
    sql.push(`(${o.expression})`);
    if (o.where) sql.push(`WHERE (${o.where})`);
    if (o.deferrable) sql.push(`DEFERRABLE INITIALLY ${String(o.deferrable).toUpperCase()}`);

    return sql.join(" ");
  }

  /** @internal */
  protected async visitUniqueConstraintDefinition(o: UniqueConstraintDefinition): Promise<string> {
    const columnName = wrap(o.column)
      .map((column) => this.conn.quoteColumnName(column))
      .join(", ");

    const sql = ["CONSTRAINT"];
    sql.push(this.conn.quoteColumnName(o.name!));
    sql.push("UNIQUE");
    if ((await this.supportsNullsNotDistinct()) && o.nullsNotDistinct)
      sql.push("NULLS NOT DISTINCT");

    if (o.usingIndex) {
      sql.push(`USING INDEX ${this.conn.quoteColumnName(o.usingIndex)}`);
    } else {
      sql.push(`(${columnName})`);
    }

    if (o.deferrable) {
      sql.push(`DEFERRABLE INITIALLY ${String(o.deferrable).toUpperCase()}`);
    }

    return sql.join(" ");
  }

  /** @internal */
  protected async visitAddExclusionConstraint(o: ExclusionConstraintDefinition): Promise<string> {
    return `ADD ${await this.accept(o)}`;
  }

  /** @internal */
  protected async visitAddUniqueConstraint(o: UniqueConstraintDefinition): Promise<string> {
    return `ADD ${await this.accept(o)}`;
  }

  /** @internal */
  protected async visitChangeColumnDefinition(o: ChangeColumnDefinition): Promise<string> {
    const column = o.column;
    column.sqlType = this.typeToSql(column.type, column.options);
    const quotedName = this.conn.quoteColumnName(o.name);

    let sql = `ALTER COLUMN ${quotedName} TYPE ${column.sqlType}`;

    const options = this.columnOptions(column);

    if (rtest(options["collation"])) {
      sql += ` COLLATE ${this.conn.quoteColumnName(String(options["collation"]))}`;
    }
    if (options["using"]) {
      sql += ` USING ${options["using"]}`;
    } else if (options["castAs"]) {
      const castType = this.typeToSql(options["castAs"] as any, options);
      sql += ` USING CAST(${quotedName} AS ${castType})`;
    }

    if ("default" in options) {
      if (options["default"] == null) {
        sql += `, ALTER COLUMN ${quotedName} DROP DEFAULT`;
      } else {
        const quotedDefault = await this.quoteDefaultExpressionForColumnDefinition(
          options["default"],
          column,
        );
        sql += `, ALTER COLUMN ${quotedName} SET DEFAULT ${quotedDefault}`;
      }
    }

    if ("null" in options) {
      sql += `, ALTER COLUMN ${quotedName} ${options["null"] ? "DROP" : "SET"} NOT NULL`;
    }

    return sql;
  }

  /** @internal */
  protected async visitChangeColumnDefaultDefinition(
    o: ChangeColumnDefaultDefinition,
  ): Promise<string> {
    const col = this.conn.quoteColumnName(o.column.name);
    const action =
      o.default == null
        ? "DROP DEFAULT"
        : `SET DEFAULT ${await this.conn.quoteDefaultExpression(o.default, o.column)}`;
    return `ALTER COLUMN ${col} ${action}`;
  }

  /** @internal */
  protected override async addColumnOptionsBang(
    sql: string,
    options: AddColumnOptions & Record<string, unknown>,
  ): Promise<string> {
    if (rtest(options["collation"])) {
      sql += ` COLLATE "${options["collation"]}"`;
    }

    const as = options["as"];
    if (rtest(as)) {
      const stored = options["stored"];

      if (stored !== true && (await this.databaseVersion) < 180000) {
        throw new ArgumentError(
          `PostgreSQL versions before 18 do not support VIRTUAL (not persisted) generated columns.\n` +
            `Specify 'stored: true' option for '${(options["column"] as { name?: string }).name}'\n`,
        );
      }

      sql += ` GENERATED ALWAYS AS (${as})`;
      sql += rtest(stored) ? " STORED" : " VIRTUAL";
    }
    return super.addColumnOptionsBang(sql, options);
  }

  /** @internal */
  protected async quotedIncludeColumns(o: string | string[]): Promise<string> {
    return typeof o === "string" && !isSymbol(o) ? o : this.quotedIncludeColumnsForIndex(o);
  }

  /** @internal */
  protected override tableModifierInCreate(o: any): string {
    if (o.temporary) return " TEMPORARY";
    if (o.unlogged) return " UNLOGGED";
    return "";
  }
}
