import { once } from "node:events";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import ts from "typescript-5";
import { ActionController } from "../packages/actionpack/dist/index.js";
import { Base } from "../packages/activerecord/dist/index.js";
import { constSet } from "../packages/ruby-compat/dist/include.js";
import { TopLevel } from "../packages/ruby-compat/dist/object.js";
import {
  CORE_CLASSES,
  splitKey,
  tableRows,
} from "../packages/parity/lib/api-compare/class-paths.js";
import type { Receiver } from "./ported-constants-owners.js";

/**
 * Writes packages/app-parity/lib/ported-constants.json: for each package that ports a gem of
 * gem-registry.json, the export that holds each Ruby class or module, as `<subpath>#<name>`. The
 * constants come from the class-path tables, the `const_set` calls and the `TopLevel` seats of the
 * sources, and each export is found in the built package, so `pnpm build` comes first. `--check` fails if the file is out of date.
 */

const ROOT = path.resolve(import.meta.dirname, "..");
const LIB = path.join(ROOT, "packages/app-parity/lib");
const TABLE = path.join(LIB, "ported-constants.json");

const RUBY_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bTrailtie(?=s?\b)/g, "Railtie"],
  [/\bTrails(?=[A-Z]|\b)/g, "Rails"],
  [/^ViteTrails\b/g, "ViteRails"],
  [/^ViteAssets\b/g, "ViteRuby"],
  [/(?<![A-Za-z])TSE(?![a-z])/g, "ERB"],
  [/(?<![A-Za-z])Tse(?![a-z])/g, "Erb"],
];

/** Modules that load only in a generator run or under Vitest. */
const UNLOADED = /^inertia\/(generators\/|rspec$)/;

const CONST_SET = /^constSet\(\s*([\w.]+),\s*"(\w+)",\s*(\w+),?\s*\);/gm;

const TOP_LEVEL = /^TopLevel\.(\w+) = (\w+);/gm;

const IMPORT = /^import \{([^}]*)\} from "([^"]+)";/gm;

type Resolve = (subpath: string) => string | undefined;

/** The file an `exports` subpath of the package opens, as Node resolves it. */
function resolverOf(name: string, dir: string): Resolve {
  const { resolve } = createRequire(path.join(dir, "package.json"));
  return (subpath) => {
    try {
      return resolve(`${name}${subpath}`);
    } catch {
      return undefined;
    }
  };
}

const read = (space: unknown, name: string): unknown =>
  name.split(".").reduce<unknown>((owner, key) => {
    return owner != null && Object.hasOwn(owner, key) ? Reflect.get(owner, key) : undefined;
  }, space);

const isModule = (value: unknown): boolean =>
  typeof value === "function" || (typeof value === "object" && value !== null);

type ConstSet = { file: string; name: string; value: string; space: string; receiver: Receiver };

function receiverOf(space: string, text: string, built: string): Receiver {
  const [local, ...rest] = space.split(".");
  for (const [, names, from] of text.matchAll(IMPORT)) {
    for (const name of names.split(",")) {
      const [exported, as = exported] = name.trim().split(" as ");
      if (as === local) return { built, from, name: [exported, ...rest].join(".") };
    }
  }
  return { built, from: null, name: space };
}

type Sources = readonly { file: string; text: string }[];

async function sourcesOf(lib: string): Promise<Sources> {
  const found = await readdir(lib, { recursive: true }).catch(() => []);
  const files = found.filter((f) => f.endsWith(".ts")).sort();
  const texts = await Promise.all(files.map((file) => readFile(path.join(lib, file), "utf8")));
  return files.map((file, i) => ({ file, text: texts[i] }));
}

const constSetsOf = (dir: string, sources: Sources): ConstSet[] =>
  sources.flatMap(({ file, text }) =>
    [...text.matchAll(CONST_SET)].map(([, space, name, value]) => {
      const built = path.join(dir, "dist", file.replace(/\.ts$/, ".js"));
      return { file, name, value, space, receiver: receiverOf(space, text, built) };
    }),
  );

async function ownersOf(constSets: readonly ConstSet[]): Promise<(string | null)[]> {
  const workerData = constSets.map(({ receiver }) => receiver);
  const worker = new Worker(new URL("./ported-constants-owners.ts", import.meta.url), {
    workerData,
  });
  const [owners] = (await once(worker, "message")) as [(string | null)[]];
  await worker.terminate();
  return owners;
}

function rowsOf(
  dir: string,
  sources: Sources,
  constSets: readonly (ConstSet & { owner: string | null })[],
): Map<string, readonly [file: string, name: string]> {
  const rows = new Map<string, readonly [string, string]>();
  const isCore = path.basename(dir) === "ruby-compat";
  const roots = new Set([
    ...sources.flatMap(({ text }) => [...text.matchAll(TOP_LEVEL)].map(([, name]) => name)),
    ...constSets.flatMap(({ space, name }) => (space === "TopLevel" ? [name] : [])),
  ]);
  for (const { file, text } of isCore ? [] : sources) {
    for (const [, name, value] of text.matchAll(TOP_LEVEL)) rows.set(name, [file, value]);
  }
  for (const { file, name, value, space, owner } of constSets) {
    const isRoot = space === "TopLevel" || roots.has(space.split(".")[0]);
    if (owner === null && !isRoot) throw new Error(`${file}: ${space} has no Ruby class path`);
    const path = space === "TopLevel" ? [] : [owner ?? space.replaceAll(".", "::")];
    rows.set([...path, name].join("::"), [file, value]);
  }
  const seated = sources.filter(({ text }) => text.includes("defineConstants"));
  for (const [key, constant] of tableRows(seated)) rows.set(constant, splitKey(key));
  if (isCore) {
    for (const [constant, file, name] of CORE_CLASSES) {
      if (file !== null && constant.includes("::")) rows.set(constant, [file, name]);
    }
  }
  return rows;
}

const load = (file: string): Promise<object> => import(pathToFileURL(file).href) as Promise<object>;

type Rows = ReturnType<typeof rowsOf>;

/** What the package's own entry seats, read before a deep module can seat more on its namespaces. */
const seatsOf = (root: object, rows: Rows): Map<string, unknown> =>
  new Map([...rows.keys()].map((name) => [name, read(root, name.replaceAll("::", "."))]));

async function constantsOf(
  dir: string,
  subpaths: readonly string[],
  resolve: Resolve,
  root: object,
  rows: Rows,
  seats: ReadonlyMap<string, unknown>,
) {
  const found: Record<string, string> = {};
  const add = (constant: string, space: object, file: string, name: string): void => {
    const port = read(space, name);
    const dotted = constant.replaceAll("::", ".");
    const flat = port && [name, ...Object.keys(root)].find((key) => read(root, key) === port);
    const built = path.join(dir, `dist/${file}.js`);
    const subpath = port && [...subpaths, `/${file}`].find((own) => resolve(own) === built);
    const seat = seats.get(constant);
    const isSeated = isModule(seat) && (port === undefined || seat === port);
    if (/(^|::)(ClassMethods\b|[A-Z\d_]+_[A-Z\d_]+$|VERSION$)/.test(constant)) return;
    const ruby = RUBY_WORDS.reduce((all, [word, own]) => all.replace(word, own), constant);
    if (flat && isModule(port)) found[ruby] = `#${flat}`;
    else if (typeof subpath === "string" && isModule(port)) found[ruby] = `${subpath}#${name}`;
    else if (isSeated) found[ruby] = `#${dotted}`;
  };
  for (const [constant, [source, name]] of rows) {
    const file = source.replace(/\.ts$/, "");
    const space = await load(path.join(dir, `dist/${file}.js`)).catch((error: unknown) => {
      if (!UNLOADED.test(`${path.basename(dir)}/${file}`)) throw error;
      return {};
    });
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
  const errors = program.getSemanticDiagnostics(source);
  const lineOf = (at: number) => source.getLineAndCharacterOfPosition(at).line;
  return new Set(errors.map(({ start }) => exports[lineOf(start!)].join("#")));
}

type Gem = { package: string; framework?: boolean; unpublished?: string };
type Manifest = { main?: string; exports?: object };
const jsonOf = async <T>(file: string) => JSON.parse(await readFile(file, "utf8")) as T;

async function portedConstants(): Promise<string> {
  const registry = await jsonOf<Record<string, Gem>>(path.join(LIB, "gem-registry.json"));
  const published = Object.values(registry).filter((gem) => gem.unpublished === undefined);
  const names = [...new Set(published.map((gem) => gem.package))].sort();
  const dirOf = (name: string) => path.join(ROOT, "packages", path.basename(name));
  constSet(TopLevel, "ApplicationController", ActionController.Base);
  constSet(TopLevel, "ApplicationRecord", Base);
  const table: Record<string, Record<string, string>> = {};
  const mains = new Map<string, string>();
  const packages: [name: string, ...rest: Parameters<typeof constantsOf>][] = [];
  const sources = await Promise.all(names.map((name) => sourcesOf(path.join(dirOf(name), "lib"))));
  const constSets = names.map((name, i) => constSetsOf(dirOf(name), sources[i]));
  const owners = await ownersOf(constSets.flat());
  for (const [i, name] of names.entries()) {
    const dir = dirOf(name);
    const manifest = await jsonOf<Manifest>(path.join(dir, "package.json"));
    const exports = Object.keys(manifest.exports ?? {});
    const subpaths = exports.filter((key) => !/\.js$|\*/.test(key)).map((key) => key.slice(1));
    const resolve = resolverOf(name, dir);
    const main = resolve("") ?? (manifest.main && path.join(dir, manifest.main));
    if (main) mains.set(name, main);
    const root = main ? await load(main) : {};
    const owned = constSets[i].map((constSet) => ({ ...constSet, owner: owners.shift()! }));
    const rows = rowsOf(dir, sources[i], owned);
    packages.push([name, dir, subpaths, resolve, root, rows, seatsOf(root, rows)]);
  }
  for (const [name, ...rest] of packages) table[name] = await constantsOf(...rest);
  const dotted = Object.entries(table).flatMap(([name, ports]) => {
    const own = Object.values(ports).filter((port) => /^#.*\./.test(port));
    return own.map((port) => [mains.get(name)!, port.slice(1)] as const);
  });
  const wrong = untyped(dotted);
  const taken = new Set<string>();
  const written = (isFramework: boolean) =>
    names.flatMap((name) => {
      if (published.some((g) => g.package === name && g.framework) !== isFramework) return [];
      const ports = Object.entries(table[name]).filter(([constant, port]) => {
        const isTaken = taken.has(constant) || wrong.has(`${mains.get(name)}${port}`);
        return !isTaken && taken.add(constant);
      });
      const own = Object.fromEntries(ports.sort(([a], [b]) => (a < b ? -1 : 1)));
      return ports.length === 0 ? [] : [`${JSON.stringify(name)}: ${JSON.stringify(own)}`];
    });
  return `{\n${[...written(true), written(false).join(",")].join(",\n")}\n}\n`;
}

const text = await portedConstants();
const isStale = (await readFile(TABLE, "utf8").catch(() => "")) !== text;
const isCheck = process.argv.includes("--check");
if (!isCheck) await writeFile(TABLE, text);
else if (isStale)
  console.error(`${TABLE} is out of date; run this after pnpm build, and commit it`);
process.exit(isCheck && isStale ? 1 : 0);
