// Guard: `yaml` is an optional dependency of `@blazetrails/ruby-compat`, so
// nothing reachable from a package's `index.ts` may statically import it.
//
// Rails has no counterpart to this — Psych is stdlib, `require "yaml"` never
// fails, and `active_record.rb:31` / `coders/yaml_column.rb:3` require it
// unconditionally. In trails `yaml` is an npm package a consumer may
// legitimately omit, and ESM static imports are eager: one
// `export … from "yaml"` on a path reachable from `index.ts` turns every
// `import "@blazetrails/<pkg>"` into a hard `ERR_MODULE_NOT_FOUND`.
//
// Measured blast radius before this guard covered them: the root imports of
// `@blazetrails/activesupport` and `@blazetrails/activemodel` resolved, but the
// root imports of `@blazetrails/activerecord` (via `base.ts` →
// `coders/yaml-column.ts`) and `@blazetrails/actionview` (via
// `helpers/index.ts` → `debug-helper.ts`) did not. Both reach
// `@blazetrails/ruby-compat/psych-adapter`, which is why the ruby-compat Psych
// specifiers are followed into their source files rather than treated as
// offenders: `psych-adapter.ts` resolves `yaml` dynamically, so naming the YAML
// coders costs nothing at load time and the miss surfaces where Ruby would
// raise it, from the dump/load call.
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";
import { describe, it, expect } from "vitest";

const PACKAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages");

/** Each static `import` / `export … from` specifier, and whether it is type-only. */
function staticImports(source: string): { specifier: string; typeOnly: boolean }[] {
  const out: { specifier: string; typeOnly: boolean }[] = [];
  for (const statement of ts.createSourceFile("module.ts", source, ts.ScriptTarget.Latest, false)
    .statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      out.push({
        specifier: statement.moduleSpecifier.text,
        typeOnly: statement.importClause?.isTypeOnly ?? false,
      });
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      out.push({ specifier: statement.moduleSpecifier.text, typeOnly: statement.isTypeOnly });
    }
  }
  return out;
}

/** The optional package itself — a static import of it is the load-time hazard. */
const YAML_PACKAGE = "yaml";

/** Debt, only-shrink: vite-assets-default-config-loads-without-top-level-await. */
const TOP_LEVEL_AWAITS = ["vite-assets/lib/config.ts"];

/**
 * A `@blazetrails/<pkg>` specifier is followed into `<pkg>/lib/index.ts`, and
 * `@blazetrails/<pkg>/<sub>` into `<pkg>/lib/<sub>.ts`.
 */
const CROSS_PACKAGE_RE = /^@blazetrails\/([^/]+)(?:\/(.+))?$/;

/**
 * Whether `source` awaits outside every function body: an `await` expression
 * or a `for await` reached without crossing a function-like node.
 */
function hasTopLevelAwait(source: string): boolean {
  const visit = (node: ts.Node): boolean => {
    if (ts.isFunctionLike(node) || ts.isClassStaticBlockDeclaration(node)) return false;
    if (ts.isAwaitExpression(node)) return true;
    if (ts.isForOfStatement(node) && node.awaitModifier) return true;
    return ts.forEachChild(node, visit) ?? false;
  };
  return visit(ts.createSourceFile("module.ts", source, ts.ScriptTarget.Latest, false));
}

type Parsed = { imports: ReturnType<typeof staticImports>; topLevelAwait: boolean };
const parsed = new Map<string, Promise<Parsed>>();

/** Every root walks the same shared packages, so each file is parsed once. */
function parse(file: string): Promise<Parsed> {
  let result = parsed.get(file);
  if (!result) {
    result = readFile(file, "utf8").then((source) => ({
      imports: staticImports(source),
      topLevelAwait: hasTopLevelAwait(source),
    }));
    parsed.set(file, result);
  }
  return result;
}

async function tsFiles(dir: string, root = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await tsFiles(full, root)));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      out.push(path.relative(root, full));
    }
  }
  return out;
}

type Node = { pkg: string; file: string };

const key = (node: Node): string => `${node.pkg}/lib/${node.file}`;

/**
 * Files reachable from `<pkg>/lib/index.ts` over value-import edges that
 * statically import `yaml` or hold a top-level `await`. `import type` is erased
 * by tsc and carries no load-time edge.
 */
async function offendersReachableFromIndex(pkg: string): Promise<string[]> {
  const known = new Map<string, Set<string>>();
  const filesOf = async (name: string): Promise<Set<string>> => {
    let files = known.get(name);
    if (!files) {
      files = new Set(await tsFiles(path.join(PACKAGES, name, "lib")));
      known.set(name, files);
    }
    return files;
  };

  const seen = new Set<string>();
  const offenders: string[] = [];
  const stack: Node[] = [{ pkg, file: "index.ts" }];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (seen.has(key(node))) continue;
    seen.add(key(node));

    const { imports, topLevelAwait } = await parse(path.join(PACKAGES, node.pkg, "lib", node.file));
    if (topLevelAwait && !TOP_LEVEL_AWAITS.includes(key(node))) {
      offenders.push(`${key(node)} (top-level await)`);
    }
    for (const { specifier, typeOnly } of imports) {
      if (typeOnly) continue;
      if (specifier === YAML_PACKAGE) {
        offenders.push(key(node));
        continue;
      }
      const crossPackage = CROSS_PACKAGE_RE.exec(specifier);
      if (crossPackage) {
        const [, name, sub = "index"] = crossPackage;
        const file = `${sub}.ts`;
        if (await exists(path.join(PACKAGES, name, "lib", file))) stack.push({ pkg: name, file });
        continue;
      }
      if (!specifier.startsWith(".")) continue;
      const file = path
        .normalize(path.join(path.dirname(node.file), specifier))
        .replace(/\.js$/, ".ts");
      if ((await filesOf(node.pkg)).has(file)) stack.push({ pkg: node.pkg, file });
    }
  }
  return [...new Set(offenders)].sort();
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false,
  );
}

const DIRS = (await readdir(PACKAGES, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const holding = async (file: string): Promise<string[]> => {
  const held = await Promise.all(DIRS.map((pkg) => exists(path.join(PACKAGES, pkg, file))));
  return DIRS.filter((_, i) => held[i]);
};
const ROOTS = await holding("lib/index.ts");
/** A private package is never installed by a consumer, so its `yaml` is not optional. */
const isPublished = async (pkg: string): Promise<boolean> =>
  !JSON.parse(await readFile(path.join(PACKAGES, pkg, "package.json"), "utf8")).private;
const LIBS: string[] = [];
for (const pkg of await holding("lib")) if (await isPublished(pkg)) LIBS.push(pkg);

describe("yaml optional dependency", () => {
  it("finds the packages to check", () => {
    expect(ROOTS).toEqual(expect.arrayContaining(["activerecord", "actionview", "ruby-compat"]));
    expect(LIBS).toEqual(expect.arrayContaining(ROOTS));
  });

  it.each(ROOTS)(
    "is not reachable from the %s root import",
    async (pkg) => {
      expect(await offendersReachableFromIndex(pkg)).toEqual([]);
    },
    30_000,
  );

  it("follows a side-effect import beside an export from", () => {
    expect(staticImports('import "./a.js";\nexport { x } from "./b.js";')).toEqual([
      { specifier: "./a.js", typeOnly: false },
      { specifier: "./b.js", typeOnly: false },
    ]);
  });

  it("detects a top-level await in any position", () => {
    expect(hasTopLevelAwait('const backend = (await import("yaml")).default;')).toBe(true);
    expect(hasTopLevelAwait("export default await getBackend();")).toBe(true);
    expect(hasTopLevelAwait("for await (const x of xs) {}")).toBe(true);
    expect(hasTopLevelAwait("async function f() { await g(); }")).toBe(false);
    expect(hasTopLevelAwait("const f = async () => await g();")).toBe(false);
  });

  it("lists only files that still hold a top-level await", async () => {
    for (const file of TOP_LEVEL_AWAITS) {
      expect((await parse(path.join(PACKAGES, file))).topLevelAwait, file).toBe(true);
    }
  });

  it("is imported for its values only by psych-yaml.ts", async () => {
    const importers: string[] = [];
    for (const pkg of LIBS) {
      const lib = path.join(PACKAGES, pkg, "lib");
      for (const file of await tsFiles(lib)) {
        if (`${pkg}/${file}` === "ruby-compat/psych-yaml.ts") continue;
        const { imports } = await parse(path.join(lib, file));
        for (const { specifier, typeOnly } of imports) {
          if (specifier === YAML_PACKAGE && !typeOnly) importers.push(`${pkg}/${file}`);
        }
      }
    }
    expect(importers).toEqual([]);
  });
});
