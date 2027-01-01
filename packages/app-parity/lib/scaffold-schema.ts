import type { SchemaStatement } from "@blazetrails/activerecord-cli/schema-ts-parser";
import { snakeToCamel } from "./conventions.js";
import type { Lockfile } from "./deps.js";
import { CURRENT_VERSION, camelizeKeys, isOptions, rangeOf, type RubySchema } from "./schema.js";
import { File } from "./sibling.js";

export interface RubyMigration {
  name: string;
  version: string | null;
  bodies: Record<string, { line: number; statements: SchemaStatement[] }>;
  unread?: number;
  disableDdlTransaction?: boolean;
}

const ADAPTERS: readonly (readonly [gem: string, name: string, path: string])[] = [
  ["pg", "PostgreSQLAdapter", "postgresql-adapter"],
  ["mysql2", "Mysql2Adapter", "mysql2-adapter"],
  ["trilogy", "Mysql2Adapter", "mysql2-adapter"],
  ["sqlite3", "SQLite3Adapter", "sqlite3-adapter"],
];

export function keyOf(name: string): string {
  if (name === "__proto__") return '["__proto__"]';
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

function isWritable(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isWritable);
  if (!isOptions(value)) return true;
  if (Object.hasOwn(value, "$code")) return /^(-?(\d+|Infinity)|NaN)$/.test(String(value.$code));
  return Object.values(value).every(isWritable);
}

const OPTIONAL_POSITIONAL =
  /^(remove(ForeignKey|CheckConstraint|ExclusionConstraint)|validateForeignKey)$/;

function render(value: unknown): string {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return `[${value.map(render).join(", ")}]`;
  if (!isOptions(value)) return JSON.stringify(value);
  if (Object.hasOwn(value, "$code")) return String(value.$code).replace(/\d$/, "$&n");
  if (Array.isArray(value.$range)) {
    const [from, to, isExclusive] = rangeOf(value.$range);
    const bounds = [from, to].map(render);
    const isBig = bounds.some((bound) => /^-?\d+n$/.test(bound));
    const [begin, end] = bounds.map((bound) => (isBig ? bound.replace(/^-?\d+$/, "$&n") : bound));
    return `new Range(${begin}, ${end}${isExclusive ? ", true" : ""})`;
  }
  if (Array.isArray(value.$bytes)) return `new Uint8Array(${render(value.$bytes)})`;
  if (Object.hasOwn(value, "$lambda")) return `() => ${render(value.$lambda)}`;
  const entries = Object.entries(value).map(([key, v]) => `${keyOf(key)}: ${render(v)}`);
  return entries.length === 0 ? "{}" : `{ ${entries.join(", ")} }`;
}

function writesRange({ call, args, body = [] }: SchemaStatement): boolean {
  if (call === null || !isWritable(args)) return false;
  return /"\$range":/.test(JSON.stringify(args)) || body.some(writesRange);
}

function withPrecision(call: string, args: unknown[]): unknown[] {
  const isColumn = call === "column" && args[1] === "datetime";
  if (!isColumn && call !== "datetime" && call !== "timestamps") return args;
  const last = args.at(-1);
  if (!isOptions(last)) return [...args, { precision: null }];
  return [...args.slice(0, -1), { precision: null, ...last }];
}

function renderStatement(
  { call, args, line, body }: SchemaStatement,
  receiver: string,
  indent: string,
  rubyFile: string,
  version = LATEST_MIGRATION,
): string[] {
  if (call === null || !isWritable(args)) {
    const source = call === null ? String(args[0]) : `${call} ${JSON.stringify(args)}`;
    return [`${indent}// TODO ${rubyFile}:${line}: ${source.replace(/\s+/g, " ")}`];
  }
  const name = snakeToCamel(call);
  const last = args.at(-1);
  const isOptionHash = isOptions(last) && !/^change(Column)?(Default|Null)$/.test(name);
  const read = isOptionHash ? [...args.slice(0, -1), camelizeKeys(last)] : args;
  const required = /\bt$/.test(receiver) ? 0 : 1;
  if (OPTIONAL_POSITIONAL.test(name) && args.length === required + 1 && isOptions(last)) {
    read.splice(required, 0, undefined);
  }
  const isPrecise = version >= (name === "timestamps" ? 6 : 7);
  const written = (isPrecise ? read : withPrecision(name, read)).map(render);
  const open = `${indent}${/\bt$/.test(receiver) ? "" : "await "}${receiver}.${name}(`;
  if (body === undefined) return [`${open}${written.join(", ")});`];
  const isAsync = name === "changeTable";
  const inner = body.flatMap((s) =>
    renderStatement(s, isAsync ? "await t" : "t", `${indent}  `, rubyFile, version),
  );
  const block = `${isAsync ? "async " : ""}(t) => {`;
  return [`${open}${[...written, block].join(", ")}`, ...inner, `${indent}});`];
}

function adapterFor(gems: Lockfile["gems"]): { adapter?: string; type: string } {
  const [, adapter, path] = ADAPTERS.find(([gem]) => gems.has(gem)) ?? [];
  const module = `@blazetrails/activerecord/connection-adapters/${path}.js`;
  return { adapter, type: `import type { ${adapter} } from "${module}";` };
}

const MIGRATION_CALL =
  /^((add|remove)_(columns?|index|reference|belongs_to|foreign_key|(check|exclusion|unique)_constraint|timestamps)|(create|drop)_(table|join_table|enum)|rename_(column|table|index|schema|enum_value)|change_(table|column|column_default|column_null|column_comment|table_comment)|(enable|disable)_extension|create_(virtual_table|schema)|add_enum_value|validate_(foreign_key|check_constraint)|execute)$/;

const TABLE_CALL =
  /^(string|text|integer|bigint|float|decimal|numeric|boolean|date|time|datetime|timestamp|binary|blob|json|virtual|column|index|references|belongs_to|timestamps|foreign_key|check_constraint|primary_key|rename|rename_index|change|change_default|change_null|remove|remove_(index|references|belongs_to|timestamps|foreign_key|check_constraint))$/;

const ADAPTER_CALL: Readonly<Record<string, RegExp>> = {
  PostgreSQLAdapter:
    /^(bigserial|bit|bit_varying|cidr|citext|daterange|hstore|inet|interval|int4range|int8range|jsonb|ltree|macaddr|money|numrange|oid|point|line|lseg|box|path|polygon|circle|serial|tsrange|tstzrange|tsvector|uuid|xml|timestamptz|enum|(remove_)?(exclusion|unique)_constraint|validate_(check_)?constraint)$/,
  Mysql2Adapter:
    /^(tinyblob|mediumblob|longblob|tinytext|mediumtext|longtext|unsigned_(integer|bigint))$/,
};

const LATEST_MIGRATION = 8.1;

export function renderMigration(
  rubyFile: string,
  migration: RubyMigration | null | undefined,
  gems: Lockfile["gems"],
): string {
  const { adapter, type } = adapterFor(gems);
  const ofAdapter = ADAPTER_CALL[adapter ?? ""] ?? /^$/;
  let isAdapterOnly = false;
  const isRead = ({ call, args, body }: SchemaStatement, calls: RegExp): boolean => {
    if (call === null || !isWritable(args)) return false;
    const isOfAdapter = calls === TABLE_CALL && ofAdapter.test(call);
    if (!calls.test(call) && !isOfAdapter) return false;
    isAdapterOnly ||= isOfAdapter;
    if (body === undefined) return true;
    return (
      /^(create_table|create_join_table|change_table|drop_table)$/.test(call) &&
      calls === MIGRATION_CALL &&
      body.every((s) => isRead(s, TABLE_CALL))
    );
  };
  const { version, unread, bodies = {}, disableDdlTransaction } = migration ?? {};
  const line = unread ?? (migration ? undefined : 1);
  const directions = Object.entries(bodies);
  if (directions.length === 0 && line) directions.push(["change", { line, statements: [] }]);
  let isRaised = false;
  let isRange = false;
  const methods = directions.map(([direction, body]) => {
    const isTranslated =
      line === undefined && body.statements.every((s) => isRead(s, MIGRATION_CALL));
    isRaised ||= !isTranslated;
    isRange ||= isTranslated && body.statements.some(writesRange);
    const written = isTranslated
      ? body.statements.flatMap((s) => renderStatement(s, "this", "    ", rubyFile))
      : [`    throw new NotImplementedError("${rubyFile}:${body.line}");`];
    return [`  async ${direction}(): Promise<void> {`, ...written, "  }"].join("\n");
  });
  if (disableDdlTransaction) {
    methods.unshift("  static {\n    this.disableDdlTransactionBang();\n  }");
  }
  const stem = File.basename(rubyFile, ".rb").replace(/^\d+_|\..*$/g, "");
  const name = migration?.name.split("::").at(-1) ?? snakeToCamel(`a_${stem}`).slice(1);
  const parsed = parseFloat(version ?? "");
  const compatible = Number.isNaN(parsed) ? LATEST_MIGRATION : Math.min(parsed, LATEST_MIGRATION);
  const parent = `Migration.get(${compatible.toFixed(1)})${isAdapterOnly ? `<${adapter}>` : ""}`;
  return [
    `import { Migration${isRange ? ", Range" : ""} } from "@blazetrails/activerecord";`,
    ...(isAdapterOnly ? [type] : []),
    ...(isRaised ? [`import { NotImplementedError } from "@blazetrails/ruby-compat";`] : []),
    "",
    `export class ${name} extends ${parent} {`,
    ...(methods.length > 0 ? [methods.join("\n\n")] : []),
    "}",
    "",
  ].join("\n");
}

export function renderSchema(schema: RubySchema, gems: Lockfile["gems"], rubyFile: string) {
  const rails = schema.schemaVersion ?? gems.get("activerecord")?.version;
  const version = parseFloat(rails ?? CURRENT_VERSION);
  const { adapter, type } = adapterFor(gems);
  const stamp = String((schema.info as { version?: unknown }).version ?? "");
  const digits = stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d{6})$/, "$1_$2_$3_$4");
  const info = digits === "" ? "" : `{ version: ${digits} }, `;
  return [
    `// Written from ${rubyFile} by \`trails-parity scaffold\`. \`ar db:schema:dump\` replaces it.`,
    "",
    `import { ${schema.statements.some(writesRange) ? "Range, " : ""}Schema } from "@blazetrails/activerecord";`,
    ...(adapter ? [type] : []),
    "",
    `await Schema.get(${CURRENT_VERSION}).define${adapter ? `<${adapter}>` : ""}(${info}async (ctx) => {`,
    ...schema.statements.flatMap((s) => renderStatement(s, "ctx", "  ", rubyFile, version)),
    "});",
    "",
  ].join("\n");
}
