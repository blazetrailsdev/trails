import type {
  SchemaDefinition,
  SchemaStatement,
} from "@blazetrails/activerecord-cli/schema-ts-parser";
import type { FileResult, ItemResult, RubyFile } from "./app-compare.js";
import { snakeToCamel } from "./conventions.js";
import { DATABASE_YML, dumpDatabase, isSchemaFile } from "./databases.js";
import { migrationsDatabase, schemaLevelOf, type Databases } from "./databases.js";
import { ExtractCache } from "./extract-cache.js";
import { globOf, isSurfaceDisabled } from "./levels.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { loadActiveSupport, loadSchemaTsParser, schemaTsParserSource } from "./optional-peers.js";
import { File, globFiles } from "./sibling.js";
import type { StructureSqlDialect } from "./sql-tokens.js";
import { parseStructureSql } from "./structure-sql.js";

export type RubySchema = SchemaDefinition;

type Options = Record<string, unknown>;

export interface Inflector {
  singularize(word: string): string;
  pluralize(word: string): string;
}

export interface SchemaItem {
  name: string;
  line: number;
  options: Options;
}

const TYPE_ALIASES: Record<string, string> = { blob: "binary", numeric: "decimal" };

const VERBATIM = ["length", "order", "opclass", "default"];

const MEANINGFUL_FALSE = ["default", "null", "validate", "enabled"];

const DEFAULTS: Options = { validate: true, enabled: true, using: "btree" };

export const CURRENT_VERSION = "8";

const IGNORED = ["comment", "force", "ifNotExists"];

export function isOptions(value: unknown): value is Options {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function rangeOf([from, to, isExclusive]: readonly unknown[]): readonly unknown[] {
  const isQuoted = typeof from === "string" || typeof to === "string";
  const [begin, end] = [from, to].map((bound) => {
    const isInfinite = isOptions(bound) && /^-?Infinity$/.test(String(bound.$code));
    return isQuoted && isInfinite ? null : bound;
  });
  return [begin, end, isExclusive];
}

function comparableBytes(bytes: readonly number[]): unknown {
  const isText = bytes.every((byte) => byte >= 0x20 && byte < 0x7f);
  return isText ? String.fromCharCode(...bytes) : { $bytes: bytes };
}

function comparableDefault(value: unknown, isBinary: boolean): unknown {
  if (Array.isArray(value)) return value.map((v) => comparableDefault(v, isBinary));
  if (typeof value === "string" && isBinary) {
    return comparableBytes([...new TextEncoder().encode(value)]);
  }
  if (!isOptions(value)) return value;
  if (Array.isArray(value.$bytes)) return comparableBytes(value.$bytes as number[]);
  return Array.isArray(value.$range) ? { $range: rangeOf(value.$range) } : value;
}

export function camelizeKeys(options: Options): Options {
  return Object.fromEntries(
    Object.entries(options).map(([key, value]) => {
      const name = snakeToCamel(key);
      return [name, isOptions(value) && !VERBATIM.includes(name) ? camelizeKeys(value) : value];
    }),
  );
}

function optionsOf(value: unknown): Options {
  return isOptions(value) ? value : {};
}

function splitOptions(args: readonly unknown[]): [unknown[], Options] {
  const last = args.at(-1);
  const isCode = isOptions(last) && Object.keys(last).join() === "$code";
  return isOptions(last) && !isCode ? [args.slice(0, -1), camelizeKeys(last)] : [[...args], {}];
}

function isLiteral(value: unknown): boolean {
  return [value].flat().every((v) => typeof v === "string");
}

function comparable(options: Options): Options {
  return Object.fromEntries(
    Object.entries(options).filter(([key, value]) => {
      if (value === undefined || IGNORED.includes(key)) return false;
      if (value === null) return key === "default" && options.primaryKey === true;
      if (value === false) return MEANINGFUL_FALSE.includes(key);
      return DEFAULTS[key] !== value;
    }),
  );
}

export const UNINFLECTED: Inflector = { singularize: (word) => word, pluralize: (word) => word };

const INFLECTED = ["createJoinTable", "references", "belongsTo", "addForeignKey", "foreignKey"];

export function isInflected(statements: readonly SchemaStatement[]): boolean {
  return statements.some(
    ({ call, body = [] }) =>
      (call !== null && INFLECTED.includes(snakeToCamel(call))) || isInflected(body),
  );
}

export function schemaItems(schema: SchemaDefinition, inflector: Inflector): SchemaItem[] {
  const items: SchemaItem[] = [];
  const version = parseFloat(schema.schemaVersion ?? CURRENT_VERSION);

  const add = (name: string, line: number, options: Options): void => {
    items.push({ name, line, options: comparable(options) });
  };

  const addIndex = (table: string, line: number, columns: unknown, options: Options): void => {
    const { name: _name, ...rest } = options;
    add(`${table} index (${[columns].flat().join(", ")})`, line, rest);
  };

  const addForeignKey = (table: string, line: number, toTable: string, options: Options): void => {
    const { name: _name, column, primaryKey, ...rest } = options;
    const prefix = inflector.singularize(toTable);
    const defaults = [Array.isArray(primaryKey) ? primaryKey : "id"].flat();
    add(`${table} foreign key → ${toTable}`, line, {
      column: [column ?? defaults.map((key) => `${prefix}_${key}`)].flat(),
      primaryKey: primaryKey ?? "id",
      ...rest,
    });
  };

  const addColumn = (
    table: string,
    line: number,
    column: string,
    type: string,
    options: Options,
  ): void => {
    const { index, ...rest } = options;
    const typeName = /^\w+$/.test(type) ? snakeToCamel(type) : type;
    if (type === "datetime" && rest.precision === undefined && version >= 7) {
      rest.precision = 6;
    }
    const read = TYPE_ALIASES[typeName] ?? typeName;
    const isBinary = /^binary$|blob$/i.test(read);
    add(`${table}.${column}`, line, {
      type: read,
      null: true,
      ...rest,
      default: comparableDefault(rest.default, isBinary),
      ...(rest.primaryKey ? { null: false } : {}),
    });
    if (index) addIndex(table, line, column, optionsOf(index));
  };

  const addReference = (table: string, line: number, name: string, options: Options): void => {
    const { polymorphic, index = true, foreignKey, type = "bigint", ...rest } = options;
    const columns = [`${name}_id`];
    if (polymorphic) {
      columns.unshift(`${name}_type`);
      const typeOptions = {
        ...optionsOf(polymorphic),
        ...("null" in rest ? { null: rest.null } : {}),
      };
      addColumn(table, line, `${name}_type`, "string", typeOptions);
    }
    addColumn(table, line, `${name}_id`, String(type), rest);
    if (index) addIndex(table, line, columns, optionsOf(index));
    if (foreignKey) {
      const { toTable, ...keyOptions } = optionsOf(foreignKey);
      addForeignKey(table, line, String(toTable ?? inflector.pluralize(name)), {
        ...keyOptions,
        column: `${name}_id`,
      });
    }
  };

  const addOther = (table: string | null, line: number, statement: SchemaStatement): void => {
    const prefix = table === null ? "" : `${table} `;
    if (statement.call === null) {
      add(`${prefix}unread: ${String(statement.args[0]).replace(/\s+/g, " ")}`, line, {});
      return;
    }
    const [[subject, ...rest], { name: _name, ...options }] = splitOptions(statement.args);
    const label = typeof subject === "string" ? subject : JSON.stringify(subject ?? null);
    const name = `${prefix}${snakeToCamel(statement.call)} ${label}`;
    add(name, line, { ...options, ...(rest.length > 0 ? { arguments: rest } : {}) });
    for (const inner of statement.body ?? []) addTableStatement(name, inner.line ?? line, inner);
  };

  const addTableStatement = (table: string, line: number, statement: SchemaStatement): void => {
    const [args, options] = splitOptions(statement.args);
    const names = args.filter((a) => typeof a === "string");
    const call = statement.call === null ? null : snakeToCamel(statement.call);
    const isRead =
      args.length > 0 && (call === "index" ? args.every(isLiteral) : names.length === args.length);
    switch (isRead || call === "timestamps" ? call : null) {
      case "index":
        return addIndex(table, line, args[0], options);
      case "foreignKey":
        return addForeignKey(table, line, String(args[0]), options);
      case "timestamps":
        for (const column of ["created_at", "updated_at"]) {
          const precision = version >= 6 ? { precision: 6 } : {};
          addColumn(table, line, column, "datetime", { null: false, ...precision, ...options });
        }
        return;
      case "references":
      case "belongsTo":
        for (const name of names) addReference(table, line, name, options);
        return;
      case "column":
        if (names.length !== 2) return addOther(table, line, statement);
        return addColumn(table, line, names[0], names[1], options);
      case "primaryKey":
        return addColumn(table, line, String(args[0]), String(args[1] ?? "primary_key"), {
          ...options,
          primaryKey: true,
        });
      case null:
      case "checkConstraint":
      case "exclusionConstraint":
      case "uniqueConstraint":
        return addOther(table, line, statement);
      default:
        for (const name of names) addColumn(table, line, name, statement.call!, options);
    }
  };

  const addTable = (table: string, line: number, options: Options, body: SchemaStatement[]) => {
    const { id = true, primaryKey, default: default_, limit, precision, ...rest } = options;
    const isComposite = Array.isArray(primaryKey);
    add(table, line, { ...rest, ...(isComposite && id !== false ? { primaryKey } : {}) });
    if (id !== false && !isComposite) {
      const { type = id, ...idOptions } = optionsOf(id);
      const idType = typeof type === "string" ? type : "primary_key";
      addColumn(table, line, String(primaryKey ?? "id"), idType, {
        default: default_,
        limit,
        precision,
        ...idOptions,
        primaryKey: true,
      });
    }
    for (const statement of body) addTableStatement(table, statement.line ?? line, statement);
  };

  add("version", 1, { version: optionsOf(schema.info).version });
  for (const statement of schema.statements) {
    const { line = 1, body = [] } = statement;
    const [args, options] = splitOptions(statement.args);
    const names = args.filter((a) => typeof a === "string");
    const isNamed = typeof args[0] === "string";
    switch (statement.call === null || !isNamed ? null : snakeToCamel(statement.call)) {
      case "createTable":
        addTable(names[0], line, options, body);
        break;
      case "createJoinTable": {
        if (names.length !== 2) {
          addOther(null, line, statement);
          break;
        }
        const { tableName, columnOptions, ...rest } = options;
        const joined = [...names].sort().join("\0");
        const table = tableName ?? joined.replace(/^(.*[._])(.+)\0\1(.+)/, "$1$2_$3");
        addTable(String(table).replace("\0", "_"), line, { ...rest, id: false }, [
          ...names.map((name) => ({
            call: "references",
            args: [
              inflector.singularize(name),
              { null: false, index: false, ...optionsOf(columnOptions) },
            ],
          })),
          ...body,
        ]);
        break;
      }
      case "addIndex":
        if (args.length !== 2 || !isLiteral(args[1])) {
          addOther(null, line, statement);
          break;
        }
        addIndex(names[0], line, args[1], options);
        break;
      case "addForeignKey":
        if (names.length !== 2) {
          addOther(null, line, statement);
          break;
        }
        addForeignKey(names[0], line, names[1], options);
        break;
      case "enableExtension":
        add(`extension ${names[0].replace(/^pg_catalog\./, "")}`, line, {});
        break;
      default:
        addOther(null, line, statement);
    }
  }
  return items;
}

export function print(value: unknown): string {
  if (value === undefined) return "none";
  return JSON.stringify(value, (_, v: unknown) =>
    isOptions(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
}

function mismatches(rails: Options, port: Options): string[] {
  return [...new Set([...Object.keys(rails), ...Object.keys(port)])]
    .filter((key) => print(rails[key]) !== print(port[key]))
    .map((key) => `${key}: ${print(rails[key])} → ${print(port[key])}`);
}

export function compareItems(
  rails: readonly SchemaItem[],
  port: readonly SchemaItem[],
): Pick<FileResult, "items" | "extra"> {
  const unclaimed = new Set(port);
  const claim = (item: SchemaItem, isExact: boolean): SchemaItem | undefined => {
    const found = [...unclaimed].find(
      (p) => p.name === item.name && (!isExact || mismatches(item.options, p.options).length === 0),
    );
    if (found) unclaimed.delete(found);
    return found;
  };
  const exact = new Set(rails.filter((item) => claim(item, true)));
  const items = rails.map((item): ItemResult => {
    const { name, line } = item;
    if (exact.has(item)) return { name, line, status: "matched" };
    const other = claim(item, false);
    if (!other) return { name, line, status: "missing" };
    const detail = mismatches(item.options, other.options).join("; ");
    return { name, line, status: "mismatched", detail };
  });
  return { items, extra: [...unclaimed].map((p) => p.name) };
}

async function load<T>(module: Promise<T>, name: string): Promise<T> {
  return module.catch((error: unknown) => {
    const isMissing =
      error instanceof Error && error.message.startsWith(`Cannot find package '${name}'`);
    if (!isMissing) throw error;
    throw new ParityError(`the schema surface needs ${name} in the port's devDependencies`);
  });
}

async function lockedRailsVersion(rubyRoot: string): Promise<string | null> {
  const lock = File.join(rubyRoot, "Gemfile.lock");
  if (!(await File.isFileAsync(lock))) return null;
  return /^ {4}activerecord \((\d+\.\d+)/m.exec(await File.readAsync(lock))?.[1] ?? null;
}

type SchemaApp = Pick<App, "rubyRoot" | "tsRoot" | "levels">;

const MIGRATION = /^(\d+)_(?:[_a-z0-9]*\.?[_a-z0-9]*\.rb|[-_a-z0-9]*\.?[-_a-z0-9]*\.ts)$/;

function pairedDatabase({ levels }: SchemaApp, name: string): string {
  const { databases = {} } = levels.schema;
  const stem = Object.hasOwn(databases, name) ? databases[name] : name;
  return stem === "schema" ? "primary" : stem.replace(/_schema$/, "");
}

export function schemaTsFiles(app: SchemaApp, rubyFile: string, databases?: Databases): string[] {
  const { name: named, dumps = [] } = dumpDatabase(rubyFile, databases) ?? {};
  const read = /^(?:(.+)_)?(?:schema\.rb|structure\.sql)$/.exec(File.basename(rubyFile));
  const stem = read && (read[1] ?? "primary");
  const mirrored = rubyFile.replace(/\.\w+$/, ".ts");
  if (stem !== named && dumps.filter((f) => /\.rb$/.test(f)).length > 1) return [mirrored];
  const database = pairedDatabase(app, named ?? stem ?? "primary");
  const file = database === "primary" ? "schema.ts" : `${database}_schema.ts`;
  const isRenamed = named !== undefined && !Object.hasOwn(app.levels.schema.databases ?? {}, named);
  return [File.join(File.dirname(rubyFile), file), ...(isRenamed ? [mirrored] : [])];
}

function migrationKey(file: string, databaseOf: (name: string) => string): string | undefined {
  const version = MIGRATION.exec(File.basename(file))?.[1].replace(/^0+(?=\d)/, "");
  const [, parent, name] = /^(?:(.*)\/)?(?:([^/]+)[-_])?migrate\//.exec(file) ?? ([] as string[]);
  if (version === undefined || parent === undefined) return undefined;
  const database = name === undefined ? "" : databaseOf(name).replace(/[-_]/g, "").toLowerCase();
  return [parent, database, version].join("\0");
}

function migrationTsFile(app: SchemaApp, rubyFile: string): string {
  const file = rubyFile.replace(/\.rb$/, ".ts");
  return file.replace(/(^|\/)([^/]+)[-_]migrate\//, (segment, start: string, name: string) => {
    const database = pairedDatabase(app, name);
    if (database === name) return segment;
    return `${start}${database === "primary" ? "" : `${database}_`}migrate/`;
  });
}

async function schemaFiles(app: SchemaApp, databases?: Databases): Promise<string[]> {
  const configs = databases?.configs ?? [];
  const globs = new Set([
    "db/structure.sql",
    ...app.levels.schema.paths,
    ...configs.flatMap(({ dumps }) => dumps),
    ...configs.flatMap(({ migrationsPaths }) => migrationsPaths.map((path) => `${path}/**/*.rb`)),
  ]);
  const found = await Promise.all([...globs].map((glob) => globFiles(app.rubyRoot, globOf(glob))));
  const files = [...new Set(found.flat())].sort();
  return files.filter((file) => isSchemaFile(file, app.levels, databases));
}

async function compareMigrations(app: SchemaApp, files: readonly string[], databases?: Databases) {
  const keyOf = (file: string, databaseOf: (name: string) => string): string | undefined => {
    const name = migrationsDatabase(file, databases)?.name;
    if (name === undefined) return migrationKey(file, databaseOf);
    const paired = pairedDatabase(app, name);
    const directory = paired === "primary" ? "migrate" : `${paired}_migrate`;
    return migrationKey(`db/${directory}/${File.basename(file)}`, (stem) => stem);
  };
  const keyed = files.flatMap((rubyFile) => {
    const key = keyOf(rubyFile, (name) => pairedDatabase(app, name));
    return key === undefined ? [] : [{ rubyFile, key }];
  });
  const parents = new Set(["db", ...keyed.map(({ key }) => key.split("\0")[0])]);
  const paths = (databases?.configs ?? []).flatMap(({ migrationsPaths }) => migrationsPaths);
  const directories = [
    ...[...parents].map((parent) => `${parent}/*migrate`),
    ...paths.flatMap((path) => [path, path.replaceAll("_", "-")]),
  ];
  const found = await Promise.all(
    directories.map((directory) => globFiles(app.tsRoot, `${directory}/**/*.ts`)),
  );
  const port = new Map(
    [...new Set(found.flat())].flatMap((file): [string, string][] => {
      const key = keyOf(file, (name) => name);
      return key === undefined ? [] : [[key, file]];
    }),
  );
  const results = keyed.map(({ rubyFile, key }): FileResult => {
    const tsFile = port.get(key) ?? null;
    port.delete(key);
    const status = tsFile === null ? "missing" : "matched";
    const item: ItemResult = { name: File.basename(rubyFile), line: 1, kind: "migration", status };
    return { rubyFile, tsFile, surface: "schema", items: [item], extra: [] };
  });
  return { results, extra: [...port.values()] };
}

export async function missingMigrations(
  app: SchemaApp,
  databases?: Databases,
): Promise<{ rubyFile: string; tsFile: string }[]> {
  if (app.levels.schema.migrations === false) return [];
  const files = await schemaFiles(app, databases);
  const { results } = await compareMigrations(app, files, databases);
  const missing = results.filter(({ tsFile }) => tsFile === null);
  return missing.map(({ rubyFile }) => ({ rubyFile, tsFile: migrationTsFile(app, rubyFile) }));
}

function parseDefinition(
  parser: Awaited<ReturnType<typeof loadSchemaTsParser>>,
  source: string,
  file: string,
): SchemaDefinition | null {
  try {
    return parser.parseSchemaDefinition(source, file);
  } catch (error) {
    if (error instanceof SyntaxError) throw new ParityError(error.message);
    throw error;
  }
}

function dialectOf(adapter = ""): StructureSqlDialect | undefined {
  if (/^postg/.test(adapter)) return "postgresql";
  if (/^(mysql|trilogy)/.test(adapter)) return "mysql";
  return adapter.startsWith("sqlite") ? "sqlite" : undefined;
}

const NESTED = String.raw`((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)`;
const GROUP = new RegExp(String.raw`\(${NESTED}\)`, "g");
const WHOLE = new RegExp(String.raw`(?<=Constraint )\(${NESTED}\)$`);
const TERM = new RegExp(
  String.raw`(?<=^|Constraint |\(|\bAND |\bOR )\(${NESTED}\)(?=$|\)| AND | OR )`,
  "gi",
);

function withoutRedundantParens(check: string): string {
  const kept = check
    .replace(WHOLE, "$1")
    .replace(/(?<!\w)\(([^\s()]+|\w+\([^()]*\)|ARRAY\[[^()]*\])\)(?=::)/g, "$1")
    .replace(TERM, (_, inner) =>
      /\bOR\b/i.test(inner.replace(GROUP, "")) ? `(${withoutRedundantParens(inner)})` : inner,
    );
  return kept === check ? kept : withoutRedundantParens(kept);
}

async function compareDump(
  app: SchemaApp,
  rubyFile: string,
  schema: RubySchema,
  cache: ExtractCache,
  databases?: Databases,
  appInflector?: Inflector,
): Promise<FileResult> {
  const tsFiles = schemaTsFiles(app, rubyFile, databases);
  const isPresent = await Promise.all(
    tsFiles.map((f) => File.isFileAsync(File.join(app.tsRoot, f))),
  );
  const tsFile = tsFiles.find((_, i) => isPresent[i]) ?? tsFiles[0];
  const surface = "schema";
  const isDisabled = isSurfaceDisabled(surface, app.levels);
  const schemaVersion = schema.schemaVersion ?? (await lockedRailsVersion(app.rubyRoot));
  const file = File.join(app.tsRoot, tsFile);
  let port: SchemaDefinition | null = null;
  if (!isDisabled && isPresent.some(Boolean)) {
    const parser = await load(loadSchemaTsParser(), "@blazetrails/activerecord-cli");
    const sources = { [tsFile]: await File.readAsync(file) };
    const parsed = await cache.fetch(await schemaTsParserSource(), sources, () => ({
      [tsFile]: parseDefinition(parser, sources[tsFile], tsFile),
    }));
    port = parsed[tsFile];
    if (!port) throw new ParityError(`${tsFile} has no Schema.define block`);
  }
  const inflector =
    isInflected(schema.statements) || isInflected(port?.statements ?? [])
      ? await load(loadActiveSupport(), "@blazetrails/activesupport").then(
          (activeSupport) => appInflector ?? activeSupport,
          (error: unknown) => {
            if (isDisabled) return UNINFLECTED;
            throw error;
          },
        )
      : UNINFLECTED;
  const isSql = /\.sql$/.test(rubyFile);
  const items = (definition: SchemaDefinition): SchemaItem[] =>
    schemaItems(definition, inflector).map((item) => {
      if (!isSql || !/\b(c|addC)heckConstraint /.test(item.name)) return item;
      return { ...item, name: withoutRedundantParens(item.name) };
    });
  const compared = compareItems(items({ ...schema, schemaVersion }), port ? items(port) : []);
  if (isSql) compared.extra = compared.extra.filter((name) => name !== "extension plpgsql");
  return { rubyFile, tsFile: port && tsFile, surface, ...compared };
}

interface Structure {
  rubyFile: string;
  schema?: RubySchema;
  unsupported?: string;
}

export async function readStructures(
  app: SchemaApp,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<Structure[]> {
  const { databases } = rubyFiles[DATABASE_YML] ?? {};
  const isDump = (f: string) => /structure\.sql$/.test(f) || dumpDatabase(f, databases);
  const structures: Structure[] = [];
  for (const rubyFile of await schemaFiles(app, databases)) {
    if (!/\.sql$/.test(rubyFile) || !isDump(rubyFile)) continue;
    if (Object.hasOwn(rubyFiles, rubyFile.replace(/structure\.sql$/, "schema.rb"))) continue;
    const { adapter } = dumpDatabase(rubyFile, databases) ?? {};
    const dialect = app.levels.schema.structureSqlDialect ?? dialectOf(adapter);
    if (dialect === undefined) {
      const unsupported = `${rubyFile} is not read: set levels.schema.structureSqlDialect`;
      structures.push({ rubyFile, unsupported });
      continue;
    }
    const sql = await File.readAsync(File.join(app.rubyRoot, rubyFile));
    structures.push({ rubyFile, schema: parseStructureSql(sql, dialect) });
  }
  return structures;
}

const UNREAD_TABLE =
  /^CREATE (?:(?!AS\b)\w+ )*?TABLE (?:IF NOT EXISTS )?((?:(?:"[^"]+"|`[^`]+`|[\w$]+)\.?)+)/i;

export function unreadTables({ rubyFile, schema, unsupported }: Structure): string[] {
  if (unsupported !== undefined) return [unsupported];
  return schema!.statements.flatMap(({ call, args, line }) => {
    const [, table] = (call === null && UNREAD_TABLE.exec(String(args[0]))) || [];
    if (table === undefined) return [];
    return [`table ${table.replace(/["`]/g, "")} is not read (${rubyFile}:${line})`];
  });
}

export async function compareSchema(
  app: SchemaApp,
  rubyFiles: Record<string, RubyFile>,
  cache: ExtractCache = new ExtractCache(),
  inflector?: Inflector,
): Promise<FileResult[]> {
  const surface = "schema";
  const isDisabled = isSurfaceDisabled(surface, app.levels);
  const { databases } = rubyFiles[DATABASE_YML] ?? {};
  const results: FileResult[] = [];
  for (const [rubyFile, { schema }] of Object.entries(rubyFiles)) {
    if (schema === undefined) continue;
    if (schema !== null) {
      results.push(await compareDump(app, rubyFile, schema, cache, databases, inflector));
    } else if (!isDisabled) {
      if (File.basename(rubyFile) === "schema.rb") {
        throw new ParityError(`${rubyFile} has no ActiveRecord::Schema.define block`);
      }
      const item: ItemResult = { name: "ActiveRecord::Schema.define", line: 1, status: "missing" };
      results.push({ rubyFile, tsFile: null, surface, items: [item], extra: [] });
    }
  }
  const { migrations = true } = app.levels.schema;
  const files = await schemaFiles(app, databases);
  for (const { rubyFile, schema, unsupported } of await readStructures(app, rubyFiles)) {
    results.push(
      schema
        ? await compareDump(app, rubyFile, schema, cache, databases, inflector)
        : { rubyFile, tsFile: null, surface, items: [], extra: [], unsupported },
    );
  }
  const compared = migrations
    ? await compareMigrations(app, files, databases)
    : { results: [], extra: [] };
  if (!isDisabled) {
    const paired = results.flatMap(({ rubyFile }) => schemaTsFiles(app, rubyFile, databases));
    const schemas = await globFiles(app.tsRoot, "db/*schema.ts");
    const extra = [...schemas.filter((f) => !paired.includes(f)), ...compared.extra];
    const listed = results.find(({ tsFile }) => tsFile !== null) ?? results[0];
    if (listed) listed.extra.push(...extra);
    else if (extra.length > 0) {
      results.push({ rubyFile: "db/schema.rb", tsFile: null, surface, items: [], extra });
    }
  }
  const yml: FileResult = { rubyFile: DATABASE_YML, tsFile: null, surface, items: [], extra: [] };
  const unread = (databases?.problems ?? []).map((unsupported) => ({ ...yml, unsupported }));
  return [...results, ...compared.results, ...unread].map((result) => {
    const level = schemaLevelOf(result.rubyFile, app.levels, databases);
    return { ...result, level };
  });
}
