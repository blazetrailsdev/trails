import type { SchemaStatement } from "../../activerecord-cli/lib/tsc-wrapper/schema-ts-parser.js";
import { snakeToCamel } from "./conventions.js";
import type { Lockfile } from "./deps.js";
import { CURRENT_VERSION, camelizeKeys, isOptions, type RubySchema } from "./schema.js";

const ADAPTERS: readonly (readonly [gem: string, name: string, path: string])[] = [
  ["pg", "PostgreSQLAdapter", "postgresql-adapter"],
  ["mysql2", "Mysql2Adapter", "mysql2-adapter"],
  ["trilogy", "Mysql2Adapter", "mysql2-adapter"],
  ["sqlite3", "SQLite3Adapter", "sqlite3-adapter"],
];

export function keyOf(name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) && name !== "__proto__" ? name : JSON.stringify(name);
}

function isWritable(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isWritable);
  if (!isOptions(value)) return true;
  if (Object.hasOwn(value, "$code")) return /^-?\d+$/.test(String(value.$code));
  return Object.values(value).every(isWritable);
}

function render(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(render).join(", ")}]`;
  if (!isOptions(value)) return JSON.stringify(value);
  if (Object.hasOwn(value, "$code")) return `${value.$code}n`;
  if (Object.hasOwn(value, "$lambda")) return `() => ${render(value.$lambda)}`;
  const entries = Object.entries(value).map(([key, v]) => `${keyOf(key)}: ${render(v)}`);
  return entries.length === 0 ? "{}" : `{ ${entries.join(", ")} }`;
}

function withPrecision(call: string, args: unknown[]): unknown[] {
  const isColumn = call === "column" && args[1] === "datetime";
  if (!isColumn && call !== "datetime" && call !== "timestamps") return args;
  const last = args.at(-1);
  if (!isOptions(last)) return [...args, { precision: null }];
  return [...args.slice(0, -1), { precision: null, ...last }];
}

export function renderSchema(schema: RubySchema, gems: Lockfile["gems"]) {
  const rails = schema.schemaVersion ?? gems.get("activerecord")?.version;
  const version = parseFloat(rails ?? CURRENT_VERSION);
  const statement = (
    { call, args, line, body }: SchemaStatement,
    receiver: string,
    indent: string,
  ): string[] => {
    if (call === null || !isWritable(args)) {
      const source = call === null ? String(args[0]) : `${call} ${JSON.stringify(args)}`;
      return [`${indent}// TODO db/schema.rb:${line}: ${source.replace(/\s+/g, " ")}`];
    }
    const name = snakeToCamel(call);
    const last = args.at(-1);
    const read = isOptions(last) ? [...args.slice(0, -1), camelizeKeys(last)] : args;
    const isPrecise = version >= (name === "timestamps" ? 6 : 7);
    const written = (isPrecise ? read : withPrecision(name, read)).map(render);
    const open = `${indent}${receiver === "ctx" ? "await " : ""}${receiver}.${name}(`;
    if (body === undefined) return [`${open}${written.join(", ")});`];
    const inner = body.flatMap((s) => statement(s, "t", `${indent}  `));
    return [`${open}${[...written, "(t) => {"].join(", ")}`, ...inner, `${indent}});`];
  };
  const [, adapter, path] = ADAPTERS.find(([gem]) => gems.has(gem)) ?? [];
  const type = `import type { ${adapter} } from "@blazetrails/activerecord/connection-adapters/${path}.js";`;
  const stamp = String((schema.info as { version?: unknown }).version ?? "");
  const digits = stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d{6})$/, "$1_$2_$3_$4");
  const info = digits === "" ? "" : `{ version: ${digits} }, `;
  return [
    "// Written from db/schema.rb by `trails-parity scaffold`. `ar db:schema:dump` replaces it.",
    "",
    `import { Schema } from "@blazetrails/activerecord";`,
    ...(adapter ? [type] : []),
    "",
    `await Schema.get(${CURRENT_VERSION}).define${adapter ? `<${adapter}>` : ""}(${info}async (ctx) => {`,
    ...schema.statements.flatMap((s) => statement(s, "ctx", "  ")),
    "});",
    "",
  ].join("\n");
}
