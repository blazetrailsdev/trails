#!/usr/bin/env node

import {
  formatDiagnostics,
  formatDiagnosticsWithColorAndContext,
  type CompilerOptions,
  type Diagnostic,
  type FormatDiagnosticsHost,
} from "typescript/sync";
import * as path from "node:path";
import * as fs from "node:fs";
import type * as ts from "typescript/ast";
import { tsApi } from "../type-virtualization/ts-api.js";
import {
  classKey,
  classKeyFile,
  collectBaseDescendants,
} from "../type-virtualization/transitive-extends-walker.js";
import {
  virtualize,
  missingTables,
  type ModelTable,
  type SchemaScopes,
} from "../type-virtualization/virtualize.js";
import {
  createArTrailsProgram,
  createArSolutionBuilder,
  getPreEmitDiagnostics,
  remapDiagnostics,
  type ArTrailsProgram,
  sortAndDeduplicateDiagnostics,
} from "./ar-program.js";
import { tseLines } from "@blazetrails/tsc-core";
import type { SchemaColumnValue } from "../type-virtualization/synthesize.js";
import { readTimeZoneAwareAttributes } from "../type-virtualization/time-zone-aware-attributes.js";
import { registeredMacros } from "./registered-macros.js";
import { associationTargetsOf, macroAssociationsOf } from "./ar-models-plugin.js";
import { promiseConditionDiagnostics } from "./promise-conditions.js";
import { parseSchemaTs } from "./schema-ts-parser.js";
import type { FixtureFile } from "./fixture-sets-plugin.js";
import type { TseSourceMap } from "./ar-program.js";

type RichColumnValue = Extract<SchemaColumnValue, object>;

type SchemaColumns = Record<string, Record<string, SchemaColumnValue>>;

interface SchemaFlag {
  file: string;
  base?: string;
}

function schemaFlags(args: string[]): SchemaFlag[] {
  const flags: SchemaFlag[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--schema" || a.startsWith("--schema=")) {
      const value = a === "--schema" ? args[++i] : a.slice("--schema=".length);
      if (!value || value.startsWith("-")) {
        process.stderr.write("trails-tsc: --schema expects a file path.\n");
        process.exit(1);
      }
      if (value.endsWith("=")) {
        process.stderr.write("trails-tsc: --schema expects <path>=<Base>.\n");
        process.exit(1);
      }
      const scoped = /^(.+)=([A-Za-z_$][\w$]*)$/.exec(value);
      flags.push(
        scoped ? { file: path.resolve(scoped[1]), base: scoped[2] } : { file: path.resolve(value) },
      );
    }
  }
  return flags;
}

export function loadSchemaScopes(args: string[]): SchemaScopes | undefined {
  const scopes = new Map<string, SchemaColumns>();
  for (const { file, base } of schemaFlags(args)) {
    if (!base) continue;
    const tables = loadSchemaFile(file);
    if (!tables) continue;
    if (scopes.has(base)) {
      process.stderr.write(`trails-tsc: two --schema files name the base ${base}.\n`);
      process.exit(1);
    }
    scopes.set(base, tables);
  }
  return scopes.size > 0 ? scopes : undefined;
}

export function loadSchemaColumns(args: string[]): SchemaColumns | undefined {
  const schemaPaths = schemaFlags(args)
    .filter((flag) => !flag.base)
    .map((flag) => flag.file);
  let merged: SchemaColumns | undefined;
  const sourceOf = new Map<string, string>();
  for (const resolved of schemaPaths) {
    const tables = loadSchemaFile(resolved);
    if (!tables) continue;
    merged ??= Object.create(null) as SchemaColumns;
    for (const table of Object.keys(tables)) {
      const first = sourceOf.get(table);
      if (first !== undefined) {
        process.stderr.write(
          `trails-tsc: table "${table}" is defined in both ${first} and ${resolved}; ` +
            `a model cannot be typed against two schemas.\n`,
        );
        process.exit(1);
      }
      sourceOf.set(table, resolved);
      merged[table] = tables[table];
    }
  }
  return merged;
}

export async function loadFixtureFiles(appRoot: string): Promise<FixtureFile[]> {
  const dir = path.join(appRoot, "test", "fixtures");
  const entries = await fs.promises.readdir(dir, { recursive: true }).catch(() => [] as string[]);
  const files = entries
    .map((entry) => entry.split(path.sep).join("/"))
    .filter((entry) => /\.(yml|ts)$/.test(entry) && !entry.endsWith(".d.ts"))
    .sort();
  return Promise.all(
    files.map(async (file) => ({
      path: file,
      text: await fs.promises.readFile(path.join(dir, file), "utf8"),
    })),
  );
}

export async function loadTimeZoneAwareAttributes(appRoot: string): Promise<boolean | undefined> {
  const configDir = path.join(appRoot, "config");
  const initializers = path.join(configDir, "initializers");
  const application = path.join(configDir, "application.ts");
  if (!(await fs.promises.stat(application).catch(() => null))) return undefined;
  const files = [application];
  const entries = await fs.promises.readdir(initializers).catch(() => [] as string[]);
  for (const entry of entries.sort()) {
    if (/\.[cm]?ts$/.test(entry)) files.push(path.join(initializers, entry));
  }
  return readTimeZoneAwareAttributes(
    await Promise.all(
      files.map(
        async (file) => [file, await fs.promises.readFile(file, "utf8").catch(() => "")] as const,
      ),
    ),
  );
}

function loadSchemaFile(resolved: string): SchemaColumns | undefined {
  if (!fs.existsSync(resolved)) {
    process.stderr.write(
      `trails-tsc: --schema file not found: ${resolved}; ` +
        `proceeding without schema-driven declares.\n`,
    );
    return undefined;
  }
  let source: string;
  try {
    source = fs.readFileSync(resolved, "utf8");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    process.stderr.write(`trails-tsc: failed to read --schema file: ${msg}\n`);
    process.exit(1);
  }
  const ext = path.extname(resolved).toLowerCase();
  if (ext === ".ts" || ext === ".js") {
    const result = parseSchemaTs(source, resolved);
    if (Object.keys(result).length === 0) {
      process.stderr.write(
        `trails-tsc: --schema ${resolved}: no createTable() calls found; ` +
          `proceeding without schema-driven declares.\n`,
      );
    }
    return result;
  }
  if (ext !== ".json" && ext !== "") {
    process.stderr.write(
      `trails-tsc: --schema: extension "${ext}" is not supported. ` +
        `Use db/schema.ts (TypeScript) or a legacy .json column-dump.\n`,
    );
    process.exit(1);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    process.stderr.write(`trails-tsc: --schema file is not valid JSON: ${msg}\n`);
    process.exit(1);
  }
  return validateSchemaShape(parsed, resolved);
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function validateSchemaShape(
  value: unknown,
  path: string,
): Record<string, Record<string, SchemaColumnValue>> {
  const fail = (reason: string): never => {
    process.stderr.write(`trails-tsc: --schema file ${path} is malformed: ${reason}\n`);
    process.exit(1);
  };
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    fail("expected a top-level object of { [table]: { [column]: trailsType | richValue } }");
  }
  const out: Record<string, Record<string, SchemaColumnValue>> = Object.create(null);
  for (const table of Object.keys(value as object)) {
    if (UNSAFE_KEYS.has(table)) fail(`table name "${table}" is not allowed`);
    const cols = (value as Record<string, unknown>)[table];
    if (cols === null || typeof cols !== "object" || Array.isArray(cols)) {
      fail(`table "${table}" must map to an object of column definitions`);
    }
    const colMap: Record<string, SchemaColumnValue> = Object.create(null);
    for (const col of Object.keys(cols as object)) {
      if (UNSAFE_KEYS.has(col)) fail(`column name "${table}.${col}" is not allowed`);
      const raw = (cols as Record<string, unknown>)[col];
      colMap[col] = validateColumnValue(raw, `${table}.${col}`, fail);
    }
    out[table] = colMap;
  }
  return out;
}

function validateColumnValue(
  raw: unknown,
  fqColumn: string,
  fail: (reason: string) => never,
): SchemaColumnValue {
  if (typeof raw === "string") return raw;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    const got = raw === null ? "null" : Array.isArray(raw) ? "array" : typeof raw;
    fail(
      `column "${fqColumn}" must be a Trails type string or an object ` +
        `with at least { type: string } (got ${got})`,
    );
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.type !== "string") {
    fail(`column "${fqColumn}" rich shape requires { type: string } (got ${typeof r.type})`);
  }
  if (r.null !== undefined && typeof r.null !== "boolean") {
    fail(`column "${fqColumn}" rich shape: \`null\` must be a boolean when present`);
  }
  if (r.arrayElementType !== undefined) {
    if (typeof r.arrayElementType !== "string") {
      fail(`column "${fqColumn}" rich shape: \`arrayElementType\` must be a string when present`);
    }
    if (r.type !== "array") {
      fail(
        `column "${fqColumn}" rich shape: \`arrayElementType\` is only valid when ` +
          `\`type\` is "array" (got type: "${r.type}")`,
      );
    }
  }
  const out: RichColumnValue = { type: r.type };
  if (r.null !== undefined) out.null = r.null;
  if (r.arrayElementType !== undefined) {
    out.arrayElementType = r.arrayElementType;
  }
  return out;
}

export interface MissingTableReporter {
  onModel: (model: ModelTable) => void;
  flush: () => void;
}

export function missingTableReporter(
  schema: Readonly<Record<string, unknown>> | undefined,
  scopes?: SchemaScopes,
): MissingTableReporter {
  const models = new Map<string, ModelTable>();
  return {
    onModel: (m) => {
      if (schema || scopes) models.set(`${m.fileName}#${m.className}`, m);
    },
    flush: () => {
      if (!schema && !scopes) return;
      for (const { className, tableName, fileName } of missingTables(
        [...models.values()],
        schema ?? {},
        scopes,
      )) {
        process.stderr.write(
          `trails-tsc: warning: ${className} (${fileName}) reads table "${tableName}", ` +
            `which is in no --schema file; mark it @trails-typegen no-schema if that is intended.\n`,
        );
      }
      models.clear();
    },
  };
}

export function handleHelp(args: string[]): void {
  if (!args.includes("--help") && !args.includes("-h")) return;
  process.stdout.write(
    "Usage: trails-tsc [tsc-options] [--schema <path>]...\n\n" +
      "  --schema <path>  Schema source: db/schema.ts (TypeScript) or a legacy .json\n" +
      "                   column-dump. Drives attribute virtualization. Repeat it\n" +
      "                   for a multi-database app (--schema db/schema.ts\n" +
      "                   --schema db/hub_schema.ts); a table in two files is an error.\n" +
      "  --schema <path>=<Base>  That schema applies only to descendants of <Base>, the\n" +
      "                   abstract class that connects to its database. Such a file\n" +
      "                   may repeat another's table name.\n\n" +
      "  All other options are passed through to tsc. Run tsc --help for the full list.\n",
  );
  process.exit(0);
}

function handlePrintVirtualized(args: string[]): void {
  const idx = args.indexOf("--print-virtualized");
  if (idx === -1) return;
  const filePath = args[idx + 1];
  if (!filePath) {
    process.stderr.write("trails-tsc: --print-virtualized expects a file path.\n");
    process.exit(1);
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    process.stderr.write(`trails-tsc: File not found: ${resolved}\n`);
    process.exit(1);
  }
  const text = fs.readFileSync(resolved, "utf8");
  const schemaColumnsByTable = loadSchemaColumns(args);
  const schemaScopes = loadSchemaScopes(args);
  const reporter = missingTableReporter(schemaColumnsByTable, schemaScopes);
  const configPath = findConfigFile(path.dirname(resolved), fs.existsSync);
  const modelMacros = registeredMacros(path.dirname(configPath ?? resolved));
  const {
    modelFiles,
    superKeys,
    mailerKeys,
    constantTable,
    inheritedDeclarations,
    modelRegistry,
    defaultModels,
    renamedModels,
  } =
    configPath === undefined
      ? {
          modelRegistry: new Set<string>(),
          modelFiles: new Set<string>(),
          superKeys: new Map<string, string>(),
          mailerKeys: new Set<string>(),
        }
      : collectBaseDescendants(configPath, modelMacros);
  const real = fs.realpathSync(resolved);
  const fileName =
    [...modelFiles, ...[...mailerKeys].map(classKeyFile)].find(
      (file) => fs.realpathSync(file) === real,
    ) ?? resolved;
  const isModelClass = (cls: ts.ClassDeclaration): boolean =>
    cls.name !== undefined && superKeys.has(classKey(fileName, cls.name.text));
  const root = configPath && path.dirname(configPath);
  const macroAssociations = macroAssociationsOf(fileName, text, {
    isModelClass,
    modelKeys: superKeys,
    inheritedDeclarations,
    modelRegistry,
    renamedModels,
    modelMacros,
    constantTable,
    root,
  });
  const associationTargets = associationTargetsOf(
    constantTable,
    fileName,
    text,
    isModelClass,
    superKeys,
    inheritedDeclarations,
    modelRegistry,
    defaultModels,
    root,
    macroAssociations,
    modelMacros,
    renamedModels,
  );
  const { text: virtualized } = virtualize(text, fileName, {
    isModelClass,
    isMailerClass: (cls) =>
      cls.name !== undefined && mailerKeys.has(classKey(fileName, cls.name.text)),
    associationTargets,
    macroAssociations,
    constantTable,
    modelSuperKeys: superKeys,
    inheritedDeclarations,
    schemaColumnsByTable,
    schemaScopes,
    modelMacros,
    onModel: reporter.onModel,
  });
  reporter.flush();
  process.stdout.write(virtualized);
  process.exit(0);
}

function parsePretty(args: string[], options: CompilerOptions & { pretty?: unknown }): boolean {
  const parseValue = (value: string | undefined): boolean | undefined => {
    if (value === undefined) return true;
    if (value === "true") return true;
    if (value === "false") return false;
    return undefined;
  };
  let prettyFromArgs: boolean | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--pretty") {
      prettyFromArgs = parseValue(args[i + 1]) ?? true;
      break;
    }
    if (arg.startsWith("--pretty=")) {
      const parsed = parseValue(arg.slice("--pretty=".length));
      if (parsed !== undefined) {
        prettyFromArgs = parsed;
        break;
      }
    }
  }
  const prettyFromOpts = typeof options.pretty === "boolean" ? options.pretty : undefined;
  return prettyFromArgs ?? prettyFromOpts ?? process.stdout.isTTY ?? false;
}

function formatHost(): FormatDiagnosticsHost {
  return {
    getCurrentDirectory: () => process.cwd(),
    getCanonicalFileName: (f) => tsApi().getCanonicalFileName(f),
    getNewLine: () => tsApi().getNewLine(),
  };
}

function findConfigFile(
  searchPath: string,
  fileExists: (fileName: string) => boolean,
): string | undefined {
  for (let dir = searchPath; ; dir = path.dirname(dir)) {
    const fileName = path.join(dir, "tsconfig.json");
    if (fileExists(fileName)) return fileName;
    if (path.dirname(dir) === dir) return undefined;
  }
}

function flattenDiagnosticMessageText(d: Diagnostic, newLine: string, indent = 0): string {
  let result = indent ? newLine + "  ".repeat(indent) : "";
  result += d.text;
  for (const chain of d.messageChain ?? []) {
    result += flattenDiagnosticMessageText(chain, newLine, indent + 1);
  }
  return result;
}

async function handleBuildMode(args: string[]): Promise<void> {
  const buildIdx = args.findIndex((a) => a === "--build" || a === "-b");
  if (buildIdx === -1) return;

  const buildArgs = args.slice(buildIdx + 1);
  const verbose = args.includes("--verbose");
  const clean = args.includes("--clean");
  const flagsWithValues = new Set(["--pretty", "--schema"]);
  const rest: string[] = [];
  for (let i = 0; i < buildArgs.length; i++) {
    const arg = buildArgs[i];
    if (arg === "--verbose" || arg === "--clean") continue;
    if (arg.startsWith("--pretty=") || arg.startsWith("--schema=")) continue;
    if (flagsWithValues.has(arg)) {
      if (i + 1 < buildArgs.length && !buildArgs[i + 1].startsWith("-")) i++;
      continue;
    }
    if (arg.startsWith("-")) continue;
    rest.push(arg);
  }
  const rootConfigs =
    rest.length > 0
      ? rest.map((p) => path.resolve(p))
      : [findConfigFile(process.cwd(), fs.existsSync) ?? path.resolve("tsconfig.json")];

  const fh = formatHost();
  const pretty = parsePretty(args, {});
  const schemaColumnsByTable = loadSchemaColumns(args);
  const schemaScopes = loadSchemaScopes(args);
  const reporter = missingTableReporter(schemaColumnsByTable, schemaScopes);
  const appRoots = await Promise.all(
    rootConfigs.map(async (root) =>
      (await fs.promises.stat(root).catch(() => null))?.isDirectory() ? root : path.dirname(root),
    ),
  );
  const timeZoneAwareAttributes = await loadTimeZoneAwareAttributes(appRoots[0]);
  const fixtureFilesByAppRoot = new Map(
    await Promise.all(appRoots.map(async (root) => [root, await loadFixtureFiles(root)] as const)),
  );
  const builder = createArSolutionBuilder(rootConfigs, {
    verbose,
    schemaColumnsByTable,
    schemaScopes,
    timeZoneAwareAttributes,
    fixtureFilesByAppRoot,
    onModel: reporter.onModel,
    onDiagnostic: (d) => {
      const out = pretty
        ? formatDiagnosticsWithColorAndContext([d], fh)
        : formatDiagnostics([d], fh);
      process.stderr.write(out);
    },
    onStatus: (d) => {
      const msg = flattenDiagnosticMessageText(d, fh.getNewLine());
      process.stdout.write(`${msg}${fh.getNewLine()}`);
    },
  });

  const status = clean ? builder.clean() : builder.build();
  reporter.flush();
  process.exit(status);
}

interface TrailsTsc {
  decodeLineMappings: typeof import("@blazetrails/tse-compiler").decodeLineMappings;
}

async function importTrailsTsc(): Promise<TrailsTsc | undefined> {
  const specifier = "@blazetrails/trails-tsc";
  return (import(specifier) as Promise<TrailsTsc>).catch((error: unknown) => {
    const missing =
      error instanceof Error &&
      (error as { code?: unknown }).code === "ERR_MODULE_NOT_FOUND" &&
      error.message.includes(`'${specifier}'`);
    if (missing) return undefined;
    throw error;
  });
}

async function loadTseSourceMaps(
  program: ArTrailsProgram["program"],
): Promise<Map<string, TseSourceMap>> {
  const maps = new Map<string, TseSourceMap>();
  const shims = program
    .getSourceFileNames()
    .filter((f) => f.endsWith(".tse.ts") || f.endsWith(".jbuilder.ts"));
  if (shims.length === 0) return maps;
  const trailsTsc = await importTrailsTsc();
  if (trailsTsc === undefined) return maps;
  await Promise.all(
    shims.map(async (fileName) => {
      const text = program.getSourceFile(fileName)?.text ?? "";
      const url = /\/\/# sourceMappingURL=(\S+)\s*$/u.exec(text)?.[1];
      if (url === undefined) return;
      const mapPath = path.resolve(path.dirname(fileName), url);
      let raw: { sources: string[]; sourcesContent: (string | null)[]; mappings: string };
      try {
        raw = JSON.parse(await fs.promises.readFile(mapPath, "utf8"));
      } catch {
        return;
      }
      const sourceContent = raw.sourcesContent[0];
      if (sourceContent == null) return;
      maps.set(fileName, {
        source: path.resolve(path.dirname(mapPath), raw.sources[0]),
        sourceContent,
        lines: tseLines(trailsTsc.decodeLineMappings(raw.mappings)),
      });
    }),
  );
  return maps;
}

export async function main(): Promise<void> {
  const args = process.argv.slice(2);

  handleHelp(args);
  handlePrintVirtualized(args);
  await handleBuildMode(args);

  let configPath: string | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "-p" || args[i] === "--project") {
      if (!args[i + 1] || args[i + 1].startsWith("-")) {
        process.stderr.write("trails-tsc: Compiler option '--project' expects an argument.\n");
        process.exit(1);
      }
      configPath = args[i + 1];
    }
  }
  if (!configPath) {
    configPath = findConfigFile(process.cwd(), fs.existsSync) ?? path.resolve("tsconfig.json");
  } else {
    configPath = path.resolve(configPath);
    if (fs.existsSync(configPath) && fs.statSync(configPath).isDirectory()) {
      configPath = path.join(configPath, "tsconfig.json");
    }
  }

  const schema = schemaFlags(args).map(({ file, base }) => (base ? `${file}=${base}` : file));
  const { exitStatus, output } = await typecheck({
    configPath,
    schema,
    noEmit: args.includes("--noEmit"),
    pretty: args.some((a) => a === "--pretty" || a.startsWith("--pretty="))
      ? parsePretty(args, {})
      : undefined,
  });
  process.stderr.write(output);
  process.exit(exitStatus);
}

export interface TypecheckOptions {
  configPath: string;
  schema?: string | readonly string[];
  noEmit?: boolean;
  pretty?: boolean;
  tableNamePrefixes?: Readonly<Record<string, string>>;
}

export interface TypecheckResult {
  diagnostics: Diagnostic[];
  exitStatus: number;
  output: string;
}

/** @noRailsEquivalent PERMANENT */
export async function typecheck({
  configPath,
  schema = [],
  noEmit = false,
  pretty,
  tableNamePrefixes,
}: TypecheckOptions): Promise<TypecheckResult> {
  const args = (typeof schema === "string" ? [schema] : schema).flatMap((s) => ["--schema", s]);
  const schemaColumnsByTable = loadSchemaColumns(args);
  const schemaScopes = loadSchemaScopes(args);
  const reporter = missingTableReporter(schemaColumnsByTable, schemaScopes);

  const { program, host, configDiagnostics } = createArTrailsProgram(configPath, {
    schemaColumnsByTable,
    schemaScopes,
    timeZoneAwareAttributes: await loadTimeZoneAwareAttributes(path.dirname(configPath)),
    fixtureFiles: await loadFixtureFiles(path.dirname(configPath)),
    tableNamePrefixes,
    onModel: reporter.onModel,
  });
  reporter.flush();

  const format = (diagnostics: readonly Diagnostic[]): string =>
    diagnostics.length === 0
      ? ""
      : parsePretty([], {
            pretty: pretty ?? (program.getCompilerOptions() as { pretty?: unknown }).pretty,
          })
        ? formatDiagnosticsWithColorAndContext(diagnostics, formatHost())
        : formatDiagnostics(diagnostics, formatHost());
  if (configDiagnostics.length > 0) {
    return {
      diagnostics: [...configDiagnostics],
      exitStatus: 1,
      output: format(configDiagnostics),
    };
  }

  const diagnostics = getPreEmitDiagnostics(program);

  if (!noEmit && !program.getCompilerOptions().noEmit) {
    const emitResult = program.emit();
    diagnostics.push(...emitResult.diagnostics);
  }

  const tseSourceMaps = await loadTseSourceMaps(program);
  diagnostics.push(
    ...promiseConditionDiagnostics(
      [...tseSourceMaps.keys()].map((fileName) => program.getSourceFile(fileName)!),
      program.getProject().checker,
    ).filter(
      (found) =>
        !diagnostics.some(
          (d) => d.code === found.code && d.fileName === found.fileName && d.pos === found.pos,
        ),
    ),
  );
  const remapped = remapDiagnostics(diagnostics, {
    ...host,
    getTseSourceMap: (fileName) => tseSourceMaps.get(fileName),
  });
  const sorted = sortAndDeduplicateDiagnostics(remapped);
  return { diagnostics: sorted, exitStatus: sorted.length > 0 ? 1 : 0, output: format(sorted) };
}
