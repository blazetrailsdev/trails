/**
 * Generates the TS definition modules `TZInfo::DataSources::RubyDataSource`
 * loads from a tzinfo-data Format 1 or Format 2 tree (`<src>/tzinfo/data/**.rb`), one TS
 * module per Ruby file, plus `load-path.ts`, which imports every module
 * statically and `rbProvide`s its feature, and exports the `TZInfo.loadPath`
 * table `RubyDataSource.load` awaits. Each module opens its Ruby modules on the
 * `TZInfo` namespace and makes the same definer calls, in the same order.
 *
 * With `js`, each module imports no package: it exports its body as a function
 * of `TopLevel` and `include`. `packages/tzinfo/lib/index.ts` loads one with
 * Node's `require` on the first lookup of its zone and passes its own
 * ruby-compat, which in a bundle or under vitest is not the copy Node would
 * resolve. `load-path.js`, exported as `@blazetrails/tzinfo/data/all`, runs
 * and provides them all, for a bundle with no filesystem. It imports tzinfo,
 * which a bundler would otherwise be free to evaluate after it.
 *
 * Run with `pnpm tsx scripts/generate-tzinfo-data.ts <src> <out> <location> [js]`;
 * `<location>` is `TZInfo::Data::LOCATION`, the root of the load-path keys,
 * or `-` for none. `packages/tzinfo`'s `build:data` writes the vendored
 * tzinfo-data gem to `dist/tzinfo-data` this way.
 * The checked-in fixtures are
 * `vendor/tzinfo/v2.0.6/test/tzinfo-data2` → `packages/tzinfo/test/tzinfo-data2`
 * (location `tzinfo-data2`), formatted with prettier after generation.
 */
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

const MIXINS: Record<string, [format: "Format1" | "Format2", mixin: string]> = {
  TimezoneDefinition: ["Format1", "TimezoneDefinition"],
  TimezoneIndexDefinition: ["Format1", "TimezoneIndexDefinition"],
  CountryIndexDefinition: ["Format1", "CountryIndexDefinition"],
  "Format2::TimezoneDefinition": ["Format2", "TimezoneDefinition"],
  "Format2::TimezoneIndexDefinition": ["Format2", "TimezoneIndexDefinition"],
  "Format2::CountryIndexDefinition": ["Format2", "CountryIndexDefinition"],
};

function rubyString(literal: string): string {
  return JSON.stringify(literal.slice(1, -1).replace(/\\(.)/g, "$1"));
}

function translateArgs(args: string): string {
  const tokens = args.match(/'(?:[^'\\]|\\.)*'|:\w+|-?\d+/g) ?? [];
  return tokens
    .map((t) => (t.startsWith("'") ? rubyString(t) : t.startsWith(":") ? `"${t.slice(1)}"` : t))
    .join(", ");
}

function camelize(name: string): string {
  return name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

/** Translates one tzinfo-data Ruby file into its TS module. */
export function translate(source: string): string {
  const out: string[] = [];
  const modules: string[] = [];
  const blocks: ("module" | "block")[] = [];
  let mixin: [format: string, mixin: string] | null = null;
  const indent = () => "  ".repeat(blocks.filter((b) => b === "block").length);

  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (line === "" || /^# (encoding|frozen_string_literal):/.test(line)) continue;
    let m: RegExpMatchArray | null;
    if (line.startsWith("#")) {
      continue;
    } else if ((m = line.match(/^module (\w+)$/))) {
      const name = m[1];
      const parent = modules.at(-1);
      out.push(
        parent === undefined
          ? `const ${name} = TopLevel.${name}! as NonNullable<typeof TopLevel.${name}> & Namespace;`
          : `const ${name} = (${parent}.${name} ??= {}) as Namespace;`,
      );
      modules.push(name);
      blocks.push("module");
    } else if ((m = line.match(/^include (\S+)$/))) {
      mixin = MIXINS[m[1]];
      if (mixin === undefined) throw new Error(`unknown mixin ${m[1]}`);
      out.push(`include(${modules.at(-1)}, TZInfo.${mixin[0]}.${mixin[1]});`);
    } else if ((m = line.match(/^([A-Z]\w*) = (.+)$/))) {
      const value = m[2].startsWith("'")
        ? rubyString(m[2])
        : /^\d+$/.test(m[2])
          ? m[2]
          : `${[...modules].reverse().find((mod) => out.some((l) => l.startsWith(`${mod}.${m![2]} =`)))}.${m[2]}`;
      out.push(`${modules.at(-1)}.${m[1]} = ${value};`);
    } else if (line === "end") {
      if (blocks.pop() === "block") out.push(`${indent()}});`);
      else modules.pop();
    } else if ((m = line.match(/^(?:(\w+)\.)?(\w+)(?: (?!do \|)(.*?))?(?: do \|(\w+)\|)?$/))) {
      const [, recv, meth, args = "", param] = m;
      const target =
        recv ??
        `(${modules.at(-1)} as unknown as Extended<${mixin![0]}["${mixin![1]}"]["ClassMethods"]>)`;
      const call = `${indent()}${target}.${camelize(meth)}(${translateArgs(args)}`;
      if (param !== undefined) {
        out.push(`${call}${args ? ", " : ""}(${param}) => {`);
        blocks.push("block");
      } else {
        out.push(`${call});`);
      }
    } else {
      throw new Error(`cannot translate: ${line}`);
    }
  }
  const uses = out.join("\n");
  const includes = [
    ...(uses.includes("include(") ? ["include"] : []),
    ...(uses.includes("Extended<") ? ["type Extended"] : []),
  ];
  return [
    'import { TopLevel } from "@blazetrails/ruby-compat/object";',
    ...(includes.length > 0
      ? [`import { ${includes.join(", ")} } from "@blazetrails/ruby-compat/include";`]
      : []),
    "",
    "type Namespace = { [name: string]: unknown };",
    ...(["Format1", "Format2"] as const)
      .filter((format) => uses.includes(`Extended<${format}[`))
      .map((format) => `type ${format} = NonNullable<typeof TopLevel.TZInfo>["${format}"];`),
    "",
    ...out,
    "",
  ].join("\n");
}

/** The JS module that exports the statements of `ts` as a function of the bindings it imports. */
function definition(ts: string): string {
  const lines = stripTypeScriptTypes(ts)
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line !== "");
  const isImport = (line: string) => line.startsWith("import ");
  const required = lines.flatMap((line) => /^import "(\..+)";$/.exec(line)?.[1] ?? []);
  return [
    ...required.map((file, i) => `import required${i} from "${file}";`),
    "export default (TopLevel, include) => {",
    ...required.map((_, i) => `required${i}(TopLevel, include);`),
    ...lines.filter((line) => !isImport(line)),
    "};",
    "",
  ].join("\n");
}

async function rubyFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".rb"))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/**
 * Writes every module under `out`, answering the paths written. Each file is
 * renamed into place, so a concurrent reader never finds one missing. A `null`
 * location writes no `LOCATION`, as the tzinfo-data gem's own `data.rb` has
 * none, and `"js"` writes each module as a {@link definition}.
 */
export async function generate(
  src: string,
  out: string,
  location: string | null,
  ext: "ts" | "js" = "ts",
): Promise<string[]> {
  await mkdir(dirname(out), { recursive: true });
  const stage = await mkdtemp(`${out}-`);
  try {
    const written: string[] = [];
    for (const staged of await write(src, stage, location, ext)) {
      const target = join(out, relative(stage, staged));
      await mkdir(dirname(target), { recursive: true });
      await rename(staged, target);
      written.push(target);
    }
    const kept = new Set(written);
    for (const entry of await readdir(out, { withFileTypes: true, recursive: true })) {
      const file = join(entry.parentPath, entry.name);
      if (!entry.isDirectory() && !kept.has(file)) await rm(file, { force: true });
    }
    return written;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

async function write(
  src: string,
  out: string,
  location: string | null,
  ext: "ts" | "js",
): Promise<string[]> {
  const emit = async (target: string, ts: string) => {
    await writeFile(target, ext === "js" ? definition(ts) : ts);
  };
  const dataDir = join(src, "tzinfo", "data");
  const written: string[] = [];
  const loadPath: string[] = [`  "tzinfo/data": () => import("./tzinfo/data.js"),`];
  const provided: [key: string, rel: string][] = [["tzinfo/data", "tzinfo/data"]];
  for (const file of await rubyFiles(dataDir)) {
    const rel = relative(src, file).replace(/\.rb$/, "");
    if (!/^tzinfo\/data\/(definitions\/|indexes\/|version$)/.test(rel)) continue;
    const target = join(out, `${rel}.${ext}`);
    await mkdir(dirname(target), { recursive: true });
    await emit(target, translate(await readFile(file, "utf8")));
    written.push(target);
    if (!rel.startsWith("tzinfo/data/version")) {
      const key = location === null ? rel : `${location}/${rel}`;
      loadPath.push(`  ${JSON.stringify(key)}: () => import("./${rel}.js"),`);
      provided.push([key, rel]);
    }
  }
  const data = join(out, "tzinfo", `data.${ext}`);
  await mkdir(dirname(data), { recursive: true });
  await emit(
    data,
    [
      'import { TopLevel } from "@blazetrails/ruby-compat/object";',
      'import "./data/version.js";',
      "",
      "type Namespace = { [name: string]: unknown };",
      "",
      "const TZInfo = TopLevel.TZInfo! as NonNullable<typeof TopLevel.TZInfo> & Namespace;",
      "const Data = (TZInfo.Data ??= {}) as Namespace;",
      ...(location === null ? [] : [`Data.LOCATION = ${JSON.stringify(location)};`]),
      "",
    ].join("\n"),
  );
  written.push(data);
  const loadPathFile = join(out, `load-path.${ext}`);
  if (ext === "js") {
    await writeFile(
      loadPathFile,
      [
        'import { include } from "@blazetrails/ruby-compat/include";',
        'import { rbProvide } from "@blazetrails/ruby-compat/load";',
        'import { TopLevel } from "@blazetrails/ruby-compat/object";',
        'import "@blazetrails/tzinfo";',
        ...provided.map(([, rel], i) => `import definition${i} from "./${rel}.js";`),
        "",
        ...provided.flatMap(([key], i) => [
          `definition${i}(TopLevel, include);`,
          `rbProvide(${JSON.stringify(key)});`,
        ]),
        "",
      ].join("\n"),
    );
    const declarations = join(out, "load-path.d.ts");
    await writeFile(declarations, "export {};\n");
    return [...written, loadPathFile, declarations].sort();
  }
  await emit(
    loadPathFile,
    [
      'import { rbProvide } from "@blazetrails/ruby-compat/load";',
      ...provided.map(([, rel]) => `import "./${rel}.js";`),
      "",
      ...provided.map(([key]) => `rbProvide(${JSON.stringify(key)});`),
      "",
      `export const loadPath: Record<string, () => Promise<unknown>> = {\n${loadPath.join("\n")}\n};\n`,
    ].join("\n"),
  );
  written.push(loadPathFile);
  return written.sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [src, out, location, ext] = process.argv.slice(2);
  if (!src || !out || !location || (ext !== undefined && ext !== "js")) {
    console.error("usage: generate-tzinfo-data.ts <src> <out> <location|-> [js]");
    process.exit(1);
  }
  generate(src, out, location === "-" ? null : location, ext === "js" ? "js" : "ts").catch(
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    },
  );
}
