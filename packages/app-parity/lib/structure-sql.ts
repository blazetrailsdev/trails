import type {
  SchemaDefinition,
  SchemaStatement,
} from "@blazetrails/activerecord-cli/schema-ts-parser";
import { sqlStatements, type SqlCursor, type StructureSqlDialect } from "./sql-tokens.js";
import { columnType, defaultValue } from "./sql-types.js";

type Options = Record<string, unknown>;

interface Column {
  name: string;
  sqlType: string;
  options: Options;
  isAutoIncrement: boolean;
  default?: string;
}

interface Table {
  name: string;
  line: number;
  options: Options;
  columns: Column[];
  primaryKey: string[];
  body: SchemaStatement[];
}

const INTERNAL = ["schema_migrations", "ar_internal_metadata", "sqlite_sequence", "sqlite_stat1"];
const SHADOW = /_(data|idx|content|docsize|config|segments|segdir|stat|node|parent|rowid)$/;
const SESSION =
  /^(SET|USE|BEGIN|COMMIT|START|LOCK|UNLOCK|PRAGMA|DROP|COMMENT ON|SELECT pg_catalog\.set_config)\b/i;
const ACTIONS: Options = { CASCADE: "cascade", RESTRICT: "restrict", "SET NULL": "nullify" };
const OF_COLUMN = ["NOT", "NULL", "DEFAULT", "PRIMARY", "UNIQUE", "CHECK", "REFERENCES"];
OF_COLUMN.push("CONSTRAINT", "COLLATE", "GENERATED", "AS", "AUTO_INCREMENT", "COMMENT");
OF_COLUMN.push("CHARACTER SET", "INVISIBLE", "STORED", "VIRTUAL");

class StructureReader {
  readonly #tables = new Map<string, Table>();
  readonly #statements: SchemaStatement[] = [];
  readonly #enums = new Set<string>();
  readonly #virtual: string[] = [];
  readonly #sequences = new Map<string, SchemaStatement>();
  readonly #serials = new Set<string>();
  #version = 0;

  constructor(private readonly dialect: StructureSqlDialect) {}

  read(sql: string): SchemaDefinition {
    for (const statement of sqlStatements(sql, this.dialect)) this.#statement(statement);
    const isShadow = (name: string): boolean =>
      SHADOW.test(name) && this.#virtual.includes(name.replace(SHADOW, ""));
    for (const name of INTERNAL) this.#tables.delete(name);
    const tables = [...this.#tables.values()].filter(({ name }) => !isShadow(name));
    const statements = tables.map((table) => this.#createTable(table));
    statements.push(...this.#sequences.values(), ...this.#statements);
    return { schemaVersion: null, info: { version: this.#version }, statements };
  }

  #unread(text: string, line: number): SchemaStatement {
    const head = text
      .replace(/\/\*M?!\d*|\*\/|\b(DEFINER|ALGORITHM)=\S+|\bSQL SECURITY \w+/g, "")
      .replace(/\s+/g, " ");
    return { call: null, args: [head.length > 80 ? `${head.slice(0, 80)}…` : head], line };
  }

  #statement(c: SqlCursor): void {
    const { text, line } = c;
    const add = (call: string, ...args: unknown[]) => this.#statements.push({ call, args, line });
    if (SESSION.test(text)) return;
    if (c.accept("CREATE")) {
      const isUnique = c.accept("UNIQUE");
      if (c.accept("INDEX")) {
        const options = { name: c.name(), ...(isUnique ? { unique: true } : {}) };
        c.accept("ON");
        c.accept("ONLY");
        return this.#indexOn(c.name(), c, options);
      }
      const isUnlogged = c.accept("UNLOGGED");
      if (c.accept("TABLE")) return this.#table(c, isUnlogged);
      if (c.accept("VIRTUAL", "TABLE")) {
        const name = c.name();
        this.#virtual.push(name);
        c.accept("USING");
        const args = [c.name(), c.isAt("(") ? c.group().map((arg) => arg.text) : []];
        return void add("create_virtual_table", name, ...args);
      }
      if (c.accept("EXTENSION")) return void add("enable_extension", c.name());
      if (c.isAt("SCHEMA PUBLIC")) return;
      if (c.accept("SCHEMA")) return void add("create_schema", c.name());
      const unread = this.#unread(text, line);
      if (c.accept("SEQUENCE")) return void this.#sequences.set(c.name(), unread);
      if (c.accept("TYPE")) {
        const name = c.name();
        if (c.accept("AS", "ENUM")) {
          this.#enums.add(name);
          return void add(
            "create_enum",
            name,
            c.group().map((value) => value.string()),
          );
        }
      }
      if (/^CREATE\b.*?\bVIEW\b[^(]*\bAS\s+SELECT\s+1 AS `/is.test(text)) return;
    } else if (c.accept("ALTER", "TABLE")) {
      c.accept("ONLY");
      const table = this.#tables.get(c.name());
      if (table && this.#alter(table, c)) return;
    } else if (c.accept("ALTER", "SEQUENCE")) {
      const sequence = c.name();
      if (c.accept("OWNED", "BY")) {
        this.#serials.add(`${sequence} ${c.path().slice(-2).join(".")}`);
        return void this.#sequences.delete(sequence);
      }
    } else if (/^INSERT INTO\s+\S*schema_migrations\b/i.test(text)) {
      const versions = [...text.matchAll(/'(\d+)'/g)].map(([, version]) => Number(version));
      this.#version = versions.reduce((max, version) => Math.max(max, version), this.#version);
      return;
    }
    this.#statements.push(this.#unread(text, line));
  }

  #table(c: SqlCursor, isUnlogged: boolean): void {
    const name = c.name();
    const { text, line } = c;
    const table: Table = { name, line, options: {}, columns: [], primaryKey: [], body: [] };
    if (!c.isAt("(")) return void this.#statements.push(this.#unread(text, line));
    this.#tables.set(name, table);
    for (const element of c.group()) {
      if (!this.#constraint(table, element)) this.#column(table, element);
    }
    if (isUnlogged) table.body.push(this.#unread("UNLOGGED", line));
    const options = c.rest();
    if (this.dialect === "mysql") {
      const [kept, partitions] = options.split(/\s*\/\*!\d* (?=PARTITION BY)/);
      table.options = this.#mysqlOptions(kept);
      if (partitions) table.body.push(this.#unread(partitions, line));
    } else if (/^(PARTITION BY|INHERITS)\b/i.test(options)) {
      table.options = { options };
      this.#inherit(table, options, text);
    } else if (options !== "") table.body.push(this.#unread(options, line));
  }

  #inherit(table: Table, options: string, text: string): void {
    const [, parents = ""] = /^INHERITS\s*\((.*)\)/is.exec(options) ?? [];
    const names = parents.split(",").filter(Boolean);
    const tables = names.map((n) => this.#tables.get(n.split(".").at(-1)!.replace(/["\s]/g, "")));
    if (tables.includes(undefined)) this.#statements.push(this.#unread(text, table.line));
    const columns = tables.flatMap((parent) => parent?.columns ?? []);
    const inherited = new Map(columns.map((c) => [c.name, { ...c, options: { ...c.options } }]));
    for (const column of table.columns) inherited.set(column.name, column);
    table.columns = [...inherited.values()];
  }

  #mysqlOptions(raw: string): Options {
    const read = / DEFAULT CHARSET=(\w+)(?: COLLATE=(\w+))?/.exec(` ${raw}`);
    const options = ` ${raw}`
      .replace(read?.[0] ?? "", "")
      .replace(/ AUTO_INCREMENT=\d+| COMMENT='(?:[^']|'')*'/g, "")
      .trim();
    const other = ["", "ENGINE=InnoDB"].includes(options) ? {} : { options };
    return { charset: read?.[1], collation: read?.[2], ...other };
  }

  #column(table: Table, c: SqlCursor): void {
    const { line } = c;
    const name = c.name();
    const options: Options = {};
    const sqlType = c.until(OF_COLUMN);
    const column: Column = { name, sqlType, options, isAutoIncrement: false };
    table.columns.push(column);
    while (!c.isDone) {
      if (c.accept("NOT", "NULL")) options.null = false;
      else if (c.accept("NULL") || c.accept("VIRTUAL")) continue;
      else if (c.accept("DEFAULT")) column.default = c.until(OF_COLUMN, true);
      else if (c.accept("CHARACTER", "SET")) {
        const charset = c.name();
        if (c.isAt("COLLATE")) continue;
        table.body.push(this.#unread(`${name} CHARACTER SET ${charset}`, line));
      } else if (c.accept("COLLATE")) options.collation = c.path().at(-1);
      else if (c.accept("AUTO_INCREMENT")) column.isAutoIncrement = true;
      else if (c.accept("COMMENT") || c.accept("CONSTRAINT")) c.string();
      else if (c.accept("STORED")) options.stored = true;
      else if (c.accept("PRIMARY", "KEY")) {
        table.primaryKey = [name];
        column.isAutoIncrement = c.accept("AUTOINCREMENT");
      } else if (c.accept("GENERATED") || c.isAt("AS")) {
        if (!c.accept("ALWAYS")) c.accept("BY", "DEFAULT");
        c.accept("AS");
        if (!c.accept("IDENTITY")) options.as = c.groupText();
        else if (c.isAt("(")) c.groupText();
      } else if (c.isAt("CHECK") || c.isAt("REFERENCES")) this.#constraint(table, c, name);
      else table.body.push(this.#unread(`${name} ${c.rest()}`, line));
    }
  }

  #constraint(table: Table, c: SqlCursor, column?: string): boolean {
    const { line } = c;
    const add = (call: string, ...args: unknown[]) => table.body.push({ call, args, line });
    const isNamed = column === undefined && c.accept("CONSTRAINT");
    if (isNamed) c.name();
    if (c.accept("PRIMARY", "KEY")) {
      table.primaryKey = c.group().map((part) => part.name());
    } else if (c.accept("CHECK")) {
      const text = c.groupText().trim();
      const inner = this.dialect === "sqlite" ? text : text.replace(/^\((.*)\)$/s, "$1");
      if (c.accept("NOT", "VALID")) {
        const args = [table.name, inner, { validate: false }];
        this.#statements.push({ call: "add_check_constraint", args, line });
      } else add("check_constraint", inner);
    } else if (column !== undefined || c.accept("FOREIGN", "KEY")) {
      const columns = column === undefined ? c.group().map((part) => part.name()) : [column];
      c.accept("REFERENCES");
      const toTable = c.name();
      const keys = c.isAt("(") ? c.group().map((part) => part.name()) : ["id"];
      const key = keys.join() === "id" ? {} : { primary_key: keys.length === 1 ? keys[0] : keys };
      const options = { column: columns, ...key, ...this.#constraintOptions(c) };
      const args = [table.name, toTable, options];
      this.#statements.push({ call: "add_foreign_key", args, line });
    } else if (this.dialect === "postgresql" && c.accept("UNIQUE")) {
      const nulls = c.accept("NULLS", "NOT", "DISTINCT") ? { nulls_not_distinct: true } : {};
      const columns = c.group().map((part) => part.name());
      add("unique_constraint", columns, { ...nulls, ...this.#constraintOptions(c) });
    } else if (this.dialect === "postgresql" && c.accept("EXCLUDE", "USING")) {
      const using = c.name();
      const expression = c.groupText();
      const where = c.accept("WHERE") ? c.groupText().replace(/^\((.*)\)$/s, "$1") : undefined;
      add("exclusion_constraint", expression, { using, where, ...this.#constraintOptions(c) });
    } else if (this.dialect === "mysql") {
      const type = c.acceptAny("UNIQUE", "FULLTEXT", "SPATIAL")?.toLowerCase();
      if (!c.acceptAny("KEY", "INDEX") && type === undefined) return false;
      const name = c.name();
      this.#indexOn(table.name, c, type === "unique" ? { name, unique: true } : { name, type });
    } else if (!isNamed && !c.isAt("UNIQUE")) return false;
    if (!c.isDone && column === undefined) table.body.push(this.#unread(c.rest(), line));
    return true;
  }

  #constraintOptions(c: SqlCursor): Options {
    const options: Options = {};
    while (!c.isDone) {
      if (c.accept("ON")) {
        const event = c.accept("DELETE") ? "on_delete" : c.accept("UPDATE") && "on_update";
        const action = c.acceptAny(...Object.keys(ACTIONS), "NO ACTION") ?? "";
        const isDefault = this.dialect === "mysql" && action === "RESTRICT";
        if (event && !isDefault) options[event] = ACTIONS[action];
      } else if (c.accept("DEFERRABLE")) options.deferrable = "immediate";
      else if (c.accept("INITIALLY", "DEFERRED")) options.deferrable = "deferred";
      else if (c.accept("NOT", "VALID")) options.validate = false;
      else if (!c.accept("NOT", "DEFERRABLE") && !c.accept("INITIALLY", "IMMEDIATE")) break;
    }
    return options;
  }

  #alter(table: Table, c: SqlCursor): boolean {
    if (c.accept("ADD")) return c.isAt("CONSTRAINT") && this.#constraint(table, c);
    if (!c.accept("ALTER", "COLUMN")) return false;
    const name = c.name();
    const column = table.columns.find((other) => other.name === name);
    if (!column) return false;
    const isDefault = c.accept("SET", "DEFAULT");
    if (isDefault) column.default = c.rest();
    return isDefault || c.accept("ADD", "GENERATED");
  }

  #indexOn(table: string, c: SqlCursor, options: Options): void {
    const { line } = c;
    if (c.accept("USING")) options.using = c.name();
    const [orders, opclasses, lengths]: Options[] = [{}, {}, {}];
    const collations: SchemaStatement[] = [];
    const start = c.copy();
    let isExpression = false;
    const columns = c.group().map((part) => {
      const next = part.copy();
      next.path();
      const isColumn = !part.isAt("(") && (this.dialect === "mysql" || !next.isAt("("));
      const column = isColumn ? part.name() : "";
      let key = column;
      if (part.isAt("(") && isColumn) lengths[column] = Number(part.groupText());
      if (isColumn && part.accept("COLLATE")) {
        key = part.path().at(-1)!;
        collations.push(this.#unread(`${table} index COLLATE ${key}`, line));
      }
      const opclass = part.copy().path().at(-1)!;
      if (this.dialect === "postgresql") key = key.match(/\w+/g)?.at(-1) ?? key;
      if (/_ops(_\w+)?$/.test(opclass)) opclasses[key] = part.path().at(-1)!;
      part.accept("ASC");
      const order = part.rest();
      if (/^(DESC|NULLS \w+|DESC NULLS \w+)$/i.test(order)) {
        const isRead = this.dialect !== "sqlite" || /"\w+" DESC$/.test(part.text);
        if (isRead) orders[key] = order === "DESC" ? "desc" : order;
      } else if (!isColumn || order !== "") isExpression = true;
      return column;
    });
    const concise = (values: Options): unknown => {
      const [first, ...rest] = Object.values(values);
      if (first === undefined) return undefined;
      return rest.length + 1 === columns.length && rest.every((v) => v === first) ? first : values;
    };
    if (!isExpression) {
      options.order = concise(orders);
      options.opclass = concise(opclasses);
      options.length = concise(lengths);
      this.#statements.push(...collations);
    }
    if (c.accept("INCLUDE")) options.include = c.group().map((part) => part.name());
    if (c.accept("NULLS", "NOT", "DISTINCT")) options.nulls_not_distinct = true;
    if (c.accept("USING")) options.using = c.name().toLowerCase();
    if (c.accept("COMMENT")) c.string();
    if (c.accept("INVISIBLE")) options.enabled = false;
    if (c.accept("WHERE")) options.where = c.rest();
    if (!c.isDone) this.#statements.push(this.#unread(`${table} index ${c.rest()}`, line));
    const args = [table, isExpression ? start.groupText() : columns, options];
    this.#statements.push({ call: "add_index", args, line });
  }

  #columnSpec(table: Table, column: Column): [type: string, options: Options, isSerial: boolean] {
    const { name, sqlType } = column;
    const [type, spec] = columnType(sqlType, this.dialect, this.#enums);
    const options: Options = { ...spec, ...column.options };
    const nextval = /^nextval\('(?:public\.)?"?([\w.]+)"?'::regclass\)$/;
    const sequence = nextval.exec(column.default ?? "")?.[1];
    const isSerial = this.#serials.has(`${sequence} ${table.name.split(".").at(-1)}.${name}`);
    if (options.collation === table.options.collation) delete options.collation;
    if (column.isAutoIncrement && this.dialect === "mysql") options.auto_increment = true;
    if (column.default !== undefined && !isSerial) {
      options.default = defaultValue(column.default, type, this.dialect, options) ?? undefined;
    }
    if (options.as !== undefined) return ["virtual", { type, ...options }, false];
    return [isSerial ? `${type === "bigint" ? "big" : ""}serial` : type, options, isSerial];
  }

  #createTable(table: Table): SchemaStatement {
    const { name, line, primaryKey, columns, body } = table;
    const key = primaryKey.length === 1 ? columns.find((c) => c.name === primaryKey[0]) : undefined;
    const options: Options = { ...table.options };
    if (key) {
      const [type, spec, isSerial] = this.#columnSpec(table, key);
      delete spec.null;
      delete spec.auto_increment;
      const isAuto = isSerial || key.isAutoIncrement;
      const usual = { postgresql: "bigserial", mysql: "bigint", sqlite: "integer" }[this.dialect];
      const isUsual = type === usual && isAuto && spec.unsigned !== true;
      const usualTypes = ["integer", "bigint", ...(this.dialect === "postgresql" ? ["uuid"] : [])];
      if (usualTypes.includes(type) && !isAuto) spec.default ??= null;
      if (key.name !== "id") options.primary_key = key.name;
      if (!isUsual || Object.keys(spec).length > 0) {
        options.id = { ...(isUsual ? {} : { type }), ...spec };
      }
    } else if (primaryKey.length > 0) options.primary_key = primaryKey;
    else options.id = false;
    const statements = columns
      .filter((column) => column !== key)
      .map((column): SchemaStatement => {
        const [type, spec] = this.#columnSpec(table, column);
        const isCall = /^\w+$/.test(type);
        const args = isCall ? [column.name, spec] : [column.name, type, spec];
        return { call: isCall ? type : "column", args, line };
      });
    return { call: "create_table", args: [name, options], line, body: [...statements, ...body] };
  }
}

export function parseStructureSql(sql: string, dialect: StructureSqlDialect): SchemaDefinition {
  return new StructureReader(dialect).read(sql);
}
