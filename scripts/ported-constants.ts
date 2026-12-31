import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript-5";
import {
  CORE_CLASSES,
  splitKey,
  tableRows,
} from "../packages/parity/lib/api-compare/class-paths.js";

/**
 * Writes packages/app-parity/lib/ported-constants.json: for each package that ports a gem of
 * gem-registry.json, the export that holds each Ruby class or module, as `<subpath>#<name>`. The
 * constants come from the class-path tables and `const_set` calls of the sources, and each export is
 * found in the built package, so `pnpm build` comes first. `--check` fails if the file is out of date.
 */

const ROOT = path.resolve(import.meta.dirname, "..");
const LIB = path.join(ROOT, "packages/app-parity/lib");
const TABLE = path.join(LIB, "ported-constants.json");

const RUBY_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bTrailtie(?=s?\b)/g, "Railtie"],
  [/\bTrails\b/g, "Rails"],
  [/(?<![A-Za-z])TSE(?![a-z])/g, "ERB"],
  [/(?<![A-Za-z])Tse(?![a-z])/g, "Erb"],
];

const CONST_SET = /^constSet\(\s*([\w.]+),\s*"(\w+)",\s*(\w+),?\s*\);/gm;

type Conditions = string | null | { [condition: string]: Conditions };
type Exports = Record<string, Conditions>;
type Table = Record<string, Record<string, string>>;

const opens = (value: Conditions | undefined): string | undefined =>
  typeof value === "string" ? value : value ? opens(value.default) : undefined;

function subpathOf(file: string, exports: Exports): string | undefined {
  const built = `./dist/${file}.js`;
  const open = Object.keys(exports).filter((key) => !key.endsWith(".js"));
  const own = open.find((key) => !key.includes("*") && opens(exports[key]) === built);
  if (own !== undefined) return own.slice(1);
  const deep = `./${file}`;
  const [wild] = open
    .filter((key) => key.includes("*") && deep.startsWith(key.slice(0, -1)))
    .sort((a, b) => b.length - a.length);
  if (wild === undefined || deep in exports) return undefined;
  const isOpen = opens(exports[wild])?.replace("*", deep.slice(wild.length - 1)) === built;
  return isOpen ? deep.slice(1) : undefined;
}

const read = (space: unknown, name: string): unknown =>
  name.split(".").reduce<unknown>((owner, key) => {
    const isOwn = owner != null && Object.hasOwn(owner, key);
    return isOwn ? (owner as Record<string, unknown>)[key] : undefined;
  }, space);

const isModule = (value: unknown): boolean =>
  typeof value === "function" || (typeof value === "object" && value !== null);

async function rowsOf(lib: string): Promise<Map<string, readonly [file: string, name: string]>> {
  const found = await readdir(lib, { recursive: true }).catch(() => []);
  const files = found.filter((f) => f.endsWith(".ts")).sort();
  const texts = await Promise.all(files.map((file) => readFile(path.join(lib, file), "utf8")));
  const sources = files.map((file, i) => ({ file, text: texts[i] }));
  const rows = new Map<string, readonly [string, string]>();
  for (const { file, text } of sources) {
    for (const [, space, name, value] of text.matchAll(CONST_SET)) {
      const owner = space === "TopLevel" ? "" : `${space.replaceAll(".", "::")}::`;
      rows.set(`${owner}${name}`, [file, value]);
    }
  }
  const seated = sources.filter(({ text }) => text.includes("defineConstants"));
  for (const [key, constant] of tableRows(seated)) rows.set(constant, splitKey(key));
  if (path.basename(path.dirname(lib)) === "ruby-compat") {
    for (const [constant, file, name] of CORE_CLASSES) {
      if (file !== null && constant.includes("::")) rows.set(constant, [file, name]);
    }
  }
  return rows;
}

const load = (file: string): Promise<object> => import(pathToFileURL(file).href) as Promise<object>;

type Rows = Awaited<ReturnType<typeof rowsOf>>;

/** What the package's own entry seats, read before a deep module can seat more on its namespaces. */
const seatsOf = (root: object, rows: Rows): Map<string, unknown> =>
  new Map([...rows.keys()].map((name) => [name, read(root, name.replaceAll("::", "."))]));

async function constantsOf(
  dir: string,
  exports: Exports,
  root: object,
  rows: Rows,
  seats: ReadonlyMap<string, unknown>,
) {
  const found: Record<string, string> = {};
  const add = (constant: string, space: object, file: string, name: string): void => {
    const port = read(space, name);
    const dotted = constant.replaceAll("::", ".");
    const flat = port && [name, ...Object.keys(root)].find((key) => read(root, key) === port);
    const subpath = port ? subpathOf(file, exports) : undefined;
    const seat = seats.get(constant);
    const isSeated = isModule(seat) && (port === undefined || seat === port);
    if (/(^|::)(ClassMethods\b|[A-Z\d_]+_[A-Z\d_]+$|VERSION$)/.test(constant)) return;
    const ruby = RUBY_WORDS.reduce((all, [word, own]) => all.replace(word, own), constant);
    if (flat && isModule(port)) found[ruby] = `#${flat}`;
    else if (subpath !== undefined && isModule(port)) found[ruby] = `${subpath}#${name}`;
    else if (isSeated) found[ruby] = `#${dotted}`;
  };
  for (const [constant, [source, name]] of rows) {
    const file = source.replace(/\.ts$/, "");
    const space = await load(path.join(dir, `dist/${file}.js`)).catch(() => ({}));
    add(constant, space, file, name);
    const isSpace = path.basename(file).replaceAll("-", "") === name.toLowerCase();
    if (!isSpace || read(space, name) !== undefined) continue;
    for (const own of Object.keys(space).filter((key) => /^[A-Z]/.test(key))) {
      if (!rows.has(`${constant}::${own}`)) add(`${constant}::${own}`, space, file, own);
    }
  }
  return found;
}

/** The dotted exports, `ActionController.Base`, that the declarations of their package do not have. */
function untyped(exports: readonly (readonly [main: string, name: string])[]): Set<string> {
  const file = path.join(ROOT, "scripts/dotted.ts");
  const lines = exports.map(([main, name], i) => {
    const [head, ...rest] = name.split(".");
    return `import { ${head} as x${i} } from "${main}"; x${i}.${rest.join(".")};`;
  });
  const options = { module: ts.ModuleKind.Node16, strict: true, skipLibCheck: true, noEmit: true };
  const target = ts.ScriptTarget.ESNext;
  const host = ts.createCompilerHost({ ...options, target });
  const { getSourceFile } = host;
  host.getSourceFile = (name, ...rest) =>
    name === file
      ? ts.createSourceFile(file, lines.join("\n"), target)
      : getSourceFile.call(host, name, ...rest);
  const program = ts.createProgram([file], { ...options, target, types: ["node"] }, host);
  const source = program.getSourceFile(file)!;
  const errors = program.getSemanticDiagnostics(source).map(({ start }) => {
    return exports[source.getLineAndCharacterOfPosition(start!).line].join("#");
  });
  return new Set(errors);
}

async function portedConstants(): Promise<string> {
  const registry = JSON.parse(
    await readFile(path.join(LIB, "gem-registry.json"), "utf8"),
  ) as Record<string, { package: string; framework?: boolean; unpublished?: string }>;
  const published = Object.values(registry).filter((gem) => gem.unpublished === undefined);
  const names = [...new Set(published.map((gem) => gem.package))].sort();
  const dirOf = (name: string) => path.join(ROOT, "packages", path.basename(name));
  const compat = path.join(dirOf("ruby-compat"), "dist");
  const { constSet } = (await load(`${compat}/include.js`)) as {
    constSet(space: object, name: string, value: unknown): void;
  };
  const { TopLevel } = (await load(`${compat}/object.js`)) as { TopLevel: object };
  for (const [name, gem, port] of [
    ["ApplicationController", "actionpack", "ActionController.Base"],
    ["ApplicationRecord", "activerecord", "Base"],
  ]) {
    constSet(TopLevel, name, read(await load(path.join(dirOf(gem), "dist/index.js")), port));
  }
  const table: Table = {};
  const mains = new Map<string, string>();
  const packages: [name: string, ...rest: Parameters<typeof constantsOf>][] = [];
  for (const name of names) {
    const dir = dirOf(name);
    const manifest = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8")) as {
      main?: string;
      exports?: Exports;
    };
    const { exports = { ".": manifest.main ?? null } } = manifest;
    const own = opens(exports["."]);
    const main = own && path.join(dir, own);
    if (main) mains.set(name, main);
    const root = main === undefined ? {} : await load(main);
    const rows = await rowsOf(path.join(dir, "lib"));
    packages.push([name, dir, exports, root, rows, seatsOf(root, rows)]);
  }
  for (const [name, ...rest] of packages) table[name] = await constantsOf(...rest);
  const dotted = Object.entries(table).flatMap(([name, ports]) => {
    const own = Object.values(ports).filter((port) => /^#.*\./.test(port));
    return own.map((port) => [mains.get(name)!, port.slice(1)] as const);
  });
  const wrong = untyped(dotted);
  const taken = new Set<string>();
  const isFramework = (name: string) => published.some((g) => g.package === name && g.framework);
  const rowOf = (name: string): string[] => {
    const ports = Object.entries(table[name]).filter(([constant, port]) => {
      const isTaken = taken.has(constant) || wrong.has(`${mains.get(name)}${port}`);
      return !isTaken && taken.add(constant);
    });
    const own = ports.sort(([a], [b]) => (a < b ? -1 : 1));
    const row = `${JSON.stringify(name)}: ${JSON.stringify(Object.fromEntries(own))}`;
    return own.length === 0 ? [] : [row];
  };
  const rows = [...names.filter(isFramework).flatMap(rowOf)];
  rows.push(
    names
      .filter((name) => !isFramework(name))
      .flatMap(rowOf)
      .join(","),
  );
  return `{\n${rows.join(",\n")}\n}\n`;
}

const text = await portedConstants();
const isCheck = process.argv.includes("--check");
if (!isCheck) await writeFile(TABLE, text);
const isStale = isCheck && (await readFile(TABLE, "utf8")) !== text;
if (isStale) {
  console.error(
    `${path.relative(ROOT, TABLE)} is out of date; run pnpm build, then pnpm tsx scripts/ported-constants.ts, and commit the file`,
  );
}
process.exit(isStale ? 1 : 0);
