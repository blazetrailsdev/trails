import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

import { normalizeSnakeName } from "../generate-migration.js";
import { generateModelFiles, generateModels, type IntrospectedTable } from "../model-codegen.js";

import { parseSchemaForModels } from "../tsc-wrapper/schema-ts-model-parser.js";

interface Args {
  schemaPath?: string;
  outPath?: string;
  inflectionsPath?: string;
  ignore: readonly string[];
  only: readonly string[];
  stripPrefix?: string;
  stripSuffix?: string;
  noHeader: boolean;
  format: boolean;
  force: boolean;
  infer: boolean;
}

function usage(stream: NodeJS.WriteStream): void {
  stream.write(
    "Usage: ar models:dump [--schema <path>] [--out <path>]\n" +
      "                     [--ignore t1,t2] [--only t1,t2]\n" +
      "                     [--strip-prefix <str>] [--strip-suffix <str>]\n" +
      "                     [--inflections <path>] [--no-header] [--format]\n" +
      "                     [--infer]\n" +
      "       ar models:dump --out <directory>/ [--force]\n" +
      "                     one file per model; a file that exists is skipped without --force\n" +
      "  --infer            also write the associations that only column names show\n",
  );
}

function parseArgs(argv: readonly string[]): Args | number {
  const out: {
    schemaPath?: string;
    outPath?: string;
    inflectionsPath?: string;
    ignore: string[];
    only: string[];
    stripPrefix?: string;
    stripSuffix?: string;
    noHeader: boolean;
    format: boolean;
    force: boolean;
    infer: boolean;
  } = { ignore: [], only: [], noHeader: false, format: false, force: false, infer: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const readValue = (flag: string): string | number => {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        process.stderr.write(`ar models:dump: ${flag} expects a value.\n`);
        return 1;
      }
      i++;
      return next;
    };
    if (a === "--schema") {
      const v = readValue("--schema");
      if (typeof v === "number") return v;
      out.schemaPath = v;
    } else if (a.startsWith("--schema=")) {
      const v = a.slice("--schema=".length);
      if (!v) {
        process.stderr.write("ar models:dump: --schema expects a value.\n");
        return 1;
      }
      out.schemaPath = v;
    } else if (a === "--out") {
      const v = readValue("--out");
      if (typeof v === "number") return v;
      out.outPath = v;
    } else if (a.startsWith("--out=")) {
      out.outPath = a.slice("--out=".length);
    } else if (a === "--inflections") {
      const v = readValue("--inflections");
      if (typeof v === "number") return v;
      out.inflectionsPath = v;
    } else if (a.startsWith("--inflections=")) {
      const v = a.slice("--inflections=".length);
      if (!v) {
        process.stderr.write("ar models:dump: --inflections expects a value.\n");
        return 1;
      }
      out.inflectionsPath = v;
    } else if (a === "--ignore") {
      const v = readValue("--ignore");
      if (typeof v === "number") return v;
      out.ignore.push(...v.split(",").filter(Boolean));
    } else if (a.startsWith("--ignore=")) {
      out.ignore.push(...a.slice("--ignore=".length).split(",").filter(Boolean));
    } else if (a === "--only") {
      const v = readValue("--only");
      if (typeof v === "number") return v;
      out.only.push(...v.split(",").filter(Boolean));
    } else if (a.startsWith("--only=")) {
      out.only.push(...a.slice("--only=".length).split(",").filter(Boolean));
    } else if (a === "--strip-prefix") {
      const v = readValue("--strip-prefix");
      if (typeof v === "number") return v;
      out.stripPrefix = v;
    } else if (a.startsWith("--strip-prefix=")) {
      out.stripPrefix = a.slice("--strip-prefix=".length);
    } else if (a === "--strip-suffix") {
      const v = readValue("--strip-suffix");
      if (typeof v === "number") return v;
      out.stripSuffix = v;
    } else if (a.startsWith("--strip-suffix=")) {
      out.stripSuffix = a.slice("--strip-suffix=".length);
    } else if (a === "--no-header") {
      out.noHeader = true;
    } else if (a === "--format") {
      out.format = true;
    } else if (a === "--force") {
      out.force = true;
    } else if (a === "--infer") {
      out.infer = true;
    } else if (a === "-h" || a === "--help") {
      usage(process.stdout);
      return 0;
    } else {
      process.stderr.write(`ar models:dump: unknown argument: ${a}\n`);
      return 1;
    }
  }
  if (out.ignore.length > 0 && out.only.length > 0) {
    process.stderr.write("ar models:dump: --only and --ignore are mutually exclusive\n");
    return 1;
  }
  return out;
}

const STRUCTURE_SQL_HELP =
  "ar models:dump reads db/schema.ts, not SQL: " +
  "load the SQL into a database and run `ar db:schema:dump` to create db/schema.ts.\n";

const BUILTIN_IGNORE = new Set(["schema_migrations", "ar_internal_metadata"]);

export async function run(argv: readonly string[]): Promise<number> {
  const parsed = parseArgs(argv);
  if (typeof parsed === "number") return parsed;
  const args = parsed;

  const ignoreSet = new Set([...BUILTIN_IGNORE, ...args.ignore]);
  const onlySet = args.only.length > 0 ? new Set(args.only) : null;
  const keep = (name: string): boolean => {
    if (ignoreSet.has(name)) return false;
    if (onlySet) return onlySet.has(name);
    return true;
  };

  let schemaFilePath: string;
  if (args.schemaPath) {
    schemaFilePath = File.expandPath(args.schemaPath);
  } else {
    const conventionPath = File.join(Dir.pwd(), "db", "schema.ts");
    if (File.isExist(conventionPath)) {
      schemaFilePath = conventionPath;
    } else if (File.isExist(File.join(Dir.pwd(), "db", "structure.sql"))) {
      process.stderr.write(`ar models:dump: found only db/structure.sql. ${STRUCTURE_SQL_HELP}`);
      return 1;
    } else {
      process.stderr.write(
        "ar models:dump: no schema file found — pass --schema <path> or run `ar db:schema:dump` to create db/schema.ts.\n",
      );
      return 1;
    }
  }

  let source: string;
  try {
    source = File.read(schemaFilePath);
  } catch {
    process.stderr.write(`ar models:dump: cannot read schema file: ${schemaFilePath}\n`);
    return 1;
  }
  if (File.extname(schemaFilePath) === ".sql") {
    process.stderr.write(`ar models:dump: ${schemaFilePath} is SQL. ${STRUCTURE_SQL_HELP}`);
    return 1;
  }
  if (!(await loadInflections(args.inflectionsPath))) return 1;
  const sourceHint = new Pathname(schemaFilePath).relativePathFrom(Dir.pwd()).toString();
  const parsedTables = parseSchemaForModels(source, schemaFilePath);
  if (parsedTables.length === 0) {
    process.stderr.write(
      `ar models:dump: no createTable found in ${schemaFilePath} — is it a db/schema.ts?\n`,
    );
    return 1;
  }
  const introspected = parsedTables.filter((t) => keep(t.name));

  if (introspected.length === 0) {
    process.stderr.write("ar models:dump: no tables to generate (check --only/--ignore)\n");
    return 1;
  }

  if (args.outPath && (args.outPath.endsWith("/") || File.isDirectory(args.outPath))) {
    return await writeModelFiles(File.expandPath(args.outPath), introspected, args);
  }

  let output = generateModels(introspected, {
    sourceHint,
    stripPrefix: args.stripPrefix,
    stripSuffix: args.stripSuffix,
    infer: args.infer,
    noHeader: args.noHeader,
  });

  if (args.format) {
    output = await maybePrettierFormat(output);
  }

  if (args.outPath) {
    const resolved = File.expandPath(args.outPath);
    FileUtils.mkdirP(File.dirname(resolved));
    File.write(resolved, output);
    process.stdout.write(`ar models:dump: wrote ${resolved}\n`);
  } else {
    process.stdout.write(output);
  }
  return 0;
}

async function writeModelFiles(
  directory: string,
  tables: IntrospectedTable[],
  args: Args,
): Promise<number> {
  const { models, notes } = generateModelFiles(tables, {
    stripPrefix: args.stripPrefix,
    stripSuffix: args.stripSuffix,
    infer: args.infer,
  });
  if (File.isExist(directory) && !File.isDirectory(directory)) {
    process.stderr.write(`ar models:dump: --out is not a directory: ${directory}\n`);
    return 1;
  }
  FileUtils.mkdirP(directory);
  for (const { className, source } of models) {
    const path = File.join(directory, `${normalizeSnakeName(className)}.ts`);
    if (!args.force && File.isExist(path)) {
      process.stdout.write(`ar models:dump: skipped ${path} (it exists; --force overwrites it)\n`);
      continue;
    }
    File.write(path, args.format ? await maybePrettierFormat(source) : source);
    process.stdout.write(`ar models:dump: wrote ${path}\n`);
  }
  for (const note of notes) process.stdout.write(`ar models:dump: ${note}\n`);
  return 0;
}

async function loadInflections(inflectionsPath: string | undefined): Promise<boolean> {
  const path =
    inflectionsPath != null
      ? File.expandPath(inflectionsPath)
      : ["ts", "js"]
          .map((ext) => File.join(Dir.pwd(), "config", "initializers", `inflections.${ext}`))
          .find((file) => File.isExist(file));
  if (path == null) return true;
  if (!File.isFile(path)) {
    process.stderr.write(`ar models:dump: cannot read inflections file: ${path}\n`);
    return false;
  }
  try {
    await import(getPath().pathToFileURL!(path).href);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`ar models:dump: ${path} failed to load: ${message}\n`);
    return false;
  }
}

async function maybePrettierFormat(code: string): Promise<string> {
  try {
    const prettier = (await import("prettier")) as {
      format(src: string, opts: { parser: string }): Promise<string>;
    };
    return await prettier.format(code, { parser: "typescript" });
  } catch {
    process.stderr.write(
      "ar models:dump: warning: --format requested but prettier is not installed; writing unformatted output\n",
    );
    return code;
  }
}
