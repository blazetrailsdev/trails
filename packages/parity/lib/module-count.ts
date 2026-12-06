/**
 * The ruby-compat `Module` ratchet (RFC 0197).
 *
 * Counts, per package outside ruby-compat, the `new Module` expressions,
 * `superMethod(` calls, `class X extends Module` declarations, and `import` /
 * `export … from` statements naming `Module` from `@blazetrails/ruby-compat`,
 * or from `@blazetrails/activesupport`, which re-exports it, or one of their
 * subpaths in the `.ts` files under its `lib` and `test`, and fails when any count is above its mark in
 * each package's `parity/module-count-mark.json`, or below it (a stale mark). The marks only go down: `--tighten`
 * writes each one DOWN to the current count and never up, and there is no
 * reseed. The files are deleted together with the class
 * (`delete-ruby-compat-module-class-final`).
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import parityConfig from "../../../parity.config.js";
import { readPackageMarks, writePackageMarks } from "./api-compare/baseline-json.js";
import { TOOLING_PACKAGES } from "./tooling-packages.js";

export const description = "gate the per-package ruby-compat Module counts (--tighten narrows)";

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const MARK_GATE = "module-count";

export const KINDS = ["newModule", "superMethod", "moduleImport", "extendsModule"] as const;
export type Kind = (typeof KINDS)[number];
export type Counts = Record<Kind, number>;
export type Marks = Record<string, Counts>;

const NEW_MODULE_RE = /\bnew\s+Module\b/g;
const SUPER_METHOD_RE = /\bsuperMethod\s*\(/g;
const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s*from\s*"@blazetrails\/(?:ruby-compat|activesupport)(?:\/[^"]+)?"/g;
const EXTENDS_MODULE_RE = /\bclass\s+\w+(?:<[^>]*>)?\s+extends\s+Module\b/g;
const MODULE_SPECIFIER_RE = /^(?:type\s+)?Module(?:\s+as\s+\w+)?$/;

export function countText(text: string): Counts {
  const counts: Counts = { newModule: 0, superMethod: 0, moduleImport: 0, extendsModule: 0 };
  counts.newModule = text.match(NEW_MODULE_RE)?.length ?? 0;
  counts.superMethod = text.match(SUPER_METHOD_RE)?.length ?? 0;
  counts.extendsModule = text.match(EXTENDS_MODULE_RE)?.length ?? 0;
  for (const [, specifiers] of text.matchAll(IMPORT_RE)) {
    if (specifiers.split(",").some((s) => MODULE_SPECIFIER_RE.test(s.trim()))) {
      counts.moduleImport++;
    }
  }
  return counts;
}

async function listSources(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const d of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) {
      if (d.name === "node_modules" || d.name === "dist") continue;
      out.push(...(await listSources(full)));
    } else if (d.isFile() && d.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

/** The working tree's counts, per package with any non-zero count. */
export async function measure(root = ROOT_DIR): Promise<Marks> {
  const out: Marks = {};
  const packagesDir = path.join(root, "packages");
  for (const pkg of (await fs.readdir(packagesDir)).sort()) {
    if (pkg === "ruby-compat" || TOOLING_PACKAGES.has(pkg)) continue;
    const counts: Counts = { newModule: 0, superMethod: 0, moduleImport: 0, extendsModule: 0 };
    for (const root of ["lib", "test"]) {
      const src = path.join(packagesDir, pkg, root);
      if (!(await fs.stat(src).catch(() => null))?.isDirectory()) continue;
      for (const file of await listSources(src)) {
        const c = countText(await fs.readFile(file, "utf-8"));
        for (const k of KINDS) counts[k] += c[k];
      }
    }
    if (KINDS.some((k) => counts[k] > 0)) out[pkg] = counts;
  }
  return out;
}

export interface Exceedance {
  pkg: string;
  kind: Kind;
  mark: number;
  current: number;
}

/** Counts above their mark; a package with no mark row has marks of 0. */
export function exceedances(marks: Marks, current: Marks): Exceedance[] {
  const out: Exceedance[] = [];
  for (const pkg of Object.keys(current).sort()) {
    for (const kind of KINDS) {
      const mark = marks[pkg]?.[kind] ?? 0;
      if (current[pkg][kind] > mark) out.push({ pkg, kind, mark, current: current[pkg][kind] });
    }
  }
  return out;
}

/** Each mark lowered to the current count, never raised; an all-zero row is dropped. */
export function tighten(marks: Marks, current: Marks): Marks {
  const out: Marks = {};
  for (const pkg of Object.keys(marks).sort()) {
    const row = {} as Counts;
    for (const kind of KINDS) {
      row[kind] = Math.min(marks[pkg][kind], current[pkg]?.[kind] ?? 0);
    }
    if (KINDS.some((k) => row[k] > 0)) out[pkg] = row;
  }
  return out;
}

export async function main(args: string[] = [], root = ROOT_DIR): Promise<string> {
  const marks = await readPackageMarks<Counts>(MARK_GATE, parityConfig, root);
  const current = await measure(root);
  if (args.includes("--tighten")) {
    await writePackageMarks(
      MARK_GATE,
      tighten(marks, current),
      parityConfig,
      Object.keys(marks),
      root,
    );
    return `module-count: marks tightened in each package's ${MARK_GATE}-mark.json`;
  }
  const grew = exceedances(marks, current);
  if (grew.length > 0) {
    throw new Error(
      `module-count gate: ${grew.length} count(s) above their mark. Build a plain-object ` +
        `or class module and reach \`super\` through \`rbCallSuper\` (CLAUDE.md § "A Ruby ` +
        `module is a JS object or a JS class"); never raise the mark:\n` +
        grew.map((v) => `  ${v.pkg} ${v.kind}: ${v.mark} → ${v.current}`).join("\n"),
    );
  }
  if (JSON.stringify(tighten(marks, current)) !== JSON.stringify(marks)) {
    throw new Error(
      "module-count gate: STALE high-water mark (a count fell below its mark). " +
        "Run `pnpm parity:modules:tighten` and commit the mark file.",
    );
  }
  return "module-count gate: OK";
}
