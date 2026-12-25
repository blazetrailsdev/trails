/**
 * RFC 0208 § "The gate: `pnpm parity:api:naming-shape`".
 *
 * Labels every declaration of each enrolled package with its naming shape
 * (naming-shape.ts) at HEAD and at the merge-base with `origin/main`, counts
 * the debt rows per file and dimension, and fails when any count rises. This
 * is the `parity:api:sends` contract (trails#9129): the base tree is the mark,
 * so there is no mark file, no tighten step and no reseed. A rename pairs with
 * its old path; a file `-M` cannot pair falls back to the per-package sum over
 * every file the branch touches in that package.
 *
 * `--list [pkg] [dimension]` labels HEAD alone and prints every debt row with
 * its Ruby counterpart and a remedy, writing the totals to the gitignored
 * `output/naming-shape.json`.
 *
 * Hard rules: no node:* imports, no process.* but the environment `main`
 * passes on, async fs only. The entry point throws on failure, which is the
 * exit status.
 */
import { parityConfig } from "../root.js";
import { enrolledUnits } from "../config.js";
import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as path from "path";
import { promisify } from "util";
import type { ApiManifest, MethodInfo, PackageInfo } from "@blazetrails/parity/types";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "@blazetrails/parity/conventions";
import { DIR_TO_PACKAGES, ROOT_DIR, packageSrcDir } from "./config.js";
import { ensureMeasurableBuild } from "./build-freshness.js";
import { extractPackage } from "./extract-ts-api.js";
import { labelNamingShapes } from "./naming-shape.js";
import { outputDir } from "../output-dir.js";
import type { Manifests } from "./manifests.js";

export const description = "gate the naming-shape debt per changed file against the merge-base";

/** The packages the gate holds: every one its config does not exempt. */
export const ENROLLED: readonly string[] = enrolledUnits(parityConfig, "namingShape");

export const DIMENSIONS = [
  "invented",
  "ivarPublic",
  "privateHelper",
  "qSuffix",
  "quotedPredicate",
  "jsProtocol",
  "snake",
  "receiptedCounterpart",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

const REMEDY: Record<Dimension, string> = {
  invented: "rename to the Rails name, make it TS-private, or add a @noRailsEquivalent receipt",
  ivarPublic: "add @internal, or make it TS-private",
  privateHelper: "add @internal",
  qSuffix: "rename to is*",
  quotedPredicate: "rename to is* or the bare value-returning name",
  jsProtocol: "add a @noRailsEquivalent PERMANENT receipt",
  snake: "camelCase it",
  receiptedCounterpart:
    "drop the @noRailsEquivalent receipt: the name pairs with a Ruby counterpart",
};

/** The debt dimension a labelled declaration counts against, if any. */
export function dimensionOf(m: MethodInfo): Dimension | null {
  const hidden = m.internal === true || m.visibility !== "public";
  switch (m.shape) {
    case "invented":
      return m.visibility !== "public" ? null : "invented";
    case "ivar":
      return hidden ? null : "ivarPublic";
    case "private-helper":
      return m.internal === true ? null : "privateHelper";
    case "q-suffix":
      return "qSuffix";
    case "quoted-predicate":
      return "quotedPredicate";
    case "js-protocol":
      return "jsProtocol";
    case "snake":
      return "snake";
    case "receipted-counterpart":
      return "receiptedCounterpart";
    default:
      return null;
  }
}

export interface Row {
  pkg: string;
  file: string;
  line: number | undefined;
  name: string;
  dimension: Dimension;
}

/** Every debt row of a labelled package, keyed by package-relative file. */
export function debtRows(pkg: string, info: PackageInfo): Row[] {
  const rows: Row[] = [];
  const seen = new Set<string>();
  const visit = (m: MethodInfo, file: string | undefined): void => {
    const dimension = dimensionOf(m);
    const at = m.file ?? file;
    if (dimension === null || at === undefined) return;
    const key = `${at}\0${m.line}\0${m.name}\0${m.isStatic === true}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ pkg, file: at, line: m.line, name: m.name, dimension });
  };
  for (const cls of [...Object.values(info.classes), ...Object.values(info.modules)]) {
    if (cls.reExportedFrom !== undefined) continue;
    for (const m of [...cls.instanceMethods, ...cls.classMethods]) {
      if (m.declaredIn !== undefined) continue;
      visit(m, cls.file);
    }
  }
  for (const [file, fns] of Object.entries(info.fileFunctions ?? {})) {
    for (const m of fns) if (m.reExportedFrom === undefined) visit(m, file);
  }
  return rows;
}

export type Counts = Map<string, Partial<Record<Dimension, number>>>;

export function countRows(rows: readonly Row[]): Counts {
  const counts: Counts = new Map();
  for (const r of rows) {
    const c = counts.get(r.file) ?? {};
    c[r.dimension] = (c[r.dimension] ?? 0) + 1;
    counts.set(r.file, c);
  }
  return counts;
}

export interface Change {
  /** Package-relative path at the base, or null for an added file. */
  base: string | null;
  /** Package-relative path at HEAD, or null for a deleted file. */
  head: string | null;
}

export interface Rise {
  where: string;
  dimension: Dimension;
  base: number;
  head: number;
}

/**
 * Compares each paired file; an added or deleted file (a split or merge `-M`
 * did not pair) is compared through the per-package sum over every changed
 * file instead.
 */
export function rises(changes: readonly Change[], base: Counts, head: Counts): Rise[] {
  const out: Rise[] = [];
  const sum: Record<"base" | "head", Partial<Record<Dimension, number>>> = { base: {}, head: {} };
  let unpaired = false;
  for (const c of changes) {
    const b = c.base === null ? {} : (base.get(c.base) ?? {});
    const h = c.head === null ? {} : (head.get(c.head) ?? {});
    for (const d of DIMENSIONS) {
      sum.base[d] = (sum.base[d] ?? 0) + (b[d] ?? 0);
      sum.head[d] = (sum.head[d] ?? 0) + (h[d] ?? 0);
    }
    if (c.base === null || c.head === null) {
      unpaired = true;
      continue;
    }
    for (const d of DIMENSIONS) {
      if ((h[d] ?? 0) > (b[d] ?? 0)) {
        out.push({ where: c.head, dimension: d, base: b[d] ?? 0, head: h[d] ?? 0 });
      }
    }
  }
  if (unpaired) {
    for (const d of DIMENSIONS) {
      if ((sum.head[d] ?? 0) > (sum.base[d] ?? 0)) {
        out.push({
          where: "(package sum)",
          dimension: d,
          base: sum.base[d] ?? 0,
          head: sum.head[d] ?? 0,
        });
      }
    }
  }
  return out;
}

async function git(args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, { cwd: ROOT_DIR, maxBuffer: 1 << 28 });
  return stdout;
}

async function readRails(manifests?: Manifests): Promise<ApiManifest> {
  if (manifests) return manifests.ruby;
  const file = path.join(outputDir("api-compare"), "rails-api.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf-8")) as ApiManifest;
  } catch {
    throw new Error(`naming-shape: ${file} is missing; run \`pnpm parity:api\` first.`);
  }
}

function packageKeys(dirs: readonly string[]): string[] {
  return dirs.flatMap((dir) => DIR_TO_PACKAGES[dir] ?? [dir]);
}

function label(
  pkg: string,
  rails: ApiManifest,
  overrides?: ReadonlyMap<string, string | null>,
): PackageInfo {
  const { package: info } = extractPackage(pkg, packageSrcDir(pkg), overrides);
  const ts: ApiManifest = { source: "typescript", generatedAt: "", packages: { [pkg]: info } };
  labelNamingShapes(ts, rails);
  return info;
}

/** `pkg`'s src-relative path of a repo-relative `.ts` source, or null. */
function inPackage(pkg: string, repoRel: string): string | null {
  if (!repoRel.endsWith(".ts") || repoRel.endsWith(".test.ts") || repoRel.endsWith(".d.ts"))
    return null;
  const src = path.relative(ROOT_DIR, packageSrcDir(pkg)).split(path.sep).join("/") + "/";
  return repoRel.startsWith(src) ? repoRel.slice(src.length) : null;
}

/** The changed files of `pkg` between `ref` and HEAD, renames paired. */
export function parseNameStatus(pkg: string, nameStatus: string): Change[] {
  const changes: Change[] = [];
  for (const line of nameStatus.split("\n")) {
    if (line === "") continue;
    const [status, a, b] = line.split("\t");
    if (status.startsWith("R")) {
      const base = inPackage(pkg, a);
      const head = inPackage(pkg, b);
      if (base !== null || head !== null) changes.push({ base, head });
    } else {
      const rel = inPackage(pkg, a);
      if (rel === null) continue;
      changes.push({
        base: status.startsWith("A") ? null : rel,
        head: status.startsWith("D") ? null : rel,
      });
    }
  }
  return changes;
}

/** `text` of the merge base, without what the extractor throws on in a receipt written before its shape was held. */
export function receiptsUnjudged(text: string): string {
  return text
    .replaceAll("@missingRails", "@base")
    .replace(/(@noRailsEquivalent PERMANENT)\b(?:(?!\*\/|\n[\s*]*(?:@|\n))[^])*/g, "$1 ");
}

export async function gate(
  baseBranch = "origin/main",
  manifests?: Manifests,
  ensureBuild: () => Promise<void> = async () => {},
): Promise<string> {
  let ref: string;
  try {
    ref = (await git(["merge-base", baseBranch, "HEAD"])).trim();
  } catch {
    throw new Error(
      `naming-shape gate: no merge-base with ${baseBranch}; run ` +
        "`git fetch --no-tags --depth=30 origin main:refs/remotes/origin/main` first.",
    );
  }
  const nameStatus = await git(["diff", "-M", "--name-status", ref, "HEAD"]);
  const changed = ENROLLED.map((pkg) => ({
    pkg,
    changes: parseNameStatus(pkg, nameStatus),
  })).filter(({ changes }) => changes.length > 0);
  const rails = await readRails(manifests);
  if (changed.length > 0) await ensureBuild();
  const failures: string[] = [];
  let checked = 0;
  for (const { pkg, changes } of changed) {
    checked += changes.length;
    const srcDir = packageSrcDir(pkg);
    const overrides = new Map<string, string | null>();
    for (const c of changes) {
      if (c.head !== null) overrides.set(path.join(srcDir, c.head), null);
    }
    const srcRepo = path.relative(ROOT_DIR, srcDir).split(path.sep).join("/");
    for (const c of changes) {
      if (c.base === null) continue;
      const text = await git(["show", `${ref}:${srcRepo}/${c.base}`]);
      overrides.set(path.join(srcDir, c.base), receiptsUnjudged(text));
    }
    const headRows = debtRows(pkg, label(pkg, rails));
    const baseRows = debtRows(pkg, label(pkg, rails, overrides));
    for (const r of rises(changes, countRows(baseRows), countRows(headRows))) {
      const rows = headRows.filter(
        (row) =>
          row.dimension === r.dimension && (r.where === "(package sum)" || row.file === r.where),
      );
      failures.push(
        `  ${pkg}/${r.where} ${r.dimension}: ${r.base} → ${r.head} (${REMEDY[r.dimension]})\n` +
          rows.map((row) => `    ${row.file}:${row.line ?? "?"} ${row.name}`).join("\n"),
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `naming-shape gate: debt rose against ${baseBranch} (${ref.slice(0, 10)}); ` +
        `docs/porting/naming-shape.md § "A \`?\` or \`_\` in a name":\n${failures.join("\n")}`,
    );
  }
  return `naming-shape gate: OK (${checked} changed file(s), ${ENROLLED.length} packages held)`;
}

/** The Ruby `file:line` a row's name pairs with, or null for an invented name. */
function rubyCounterpart(rails: ApiManifest, row: Row): string | null {
  const rubyPkg = rails.packages[row.pkg];
  if (rubyPkg === undefined) return null;
  for (const info of [...Object.values(rubyPkg.classes), ...Object.values(rubyPkg.modules)]) {
    if (info.file === undefined || rubyFileToTs(info.file, row.pkg) !== row.file) continue;
    for (const m of [...info.instanceMethods, ...info.classMethods]) {
      if (rubyMethodToTs(m.name)?.includes(row.name) === true)
        return `${m.file ?? info.file}:${m.line}`;
    }
    for (const ivar of info.ivars ?? []) {
      if (`_${snakeToCamel(ivar)}` === row.name) return `${info.file} @${ivar}`;
    }
  }
  return null;
}

export async function list(
  pkgFilter?: string,
  dimension?: string,
  manifests?: Manifests,
): Promise<string> {
  const rails = await readRails(manifests);
  const keys = pkgFilter === undefined ? Object.keys(rails.packages) : packageKeys([pkgFilter]);
  const totals: Record<string, Partial<Record<Dimension, number>>> = {};
  const lines: string[] = [];
  for (const pkg of keys) {
    let info: PackageInfo;
    try {
      info = label(pkg, rails);
    } catch {
      continue;
    }
    const rows = debtRows(pkg, info)
      .filter((r) => dimension === undefined || r.dimension === dimension)
      .sort((a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
    const t: Partial<Record<Dimension, number>> = {};
    for (const r of rows) t[r.dimension] = (t[r.dimension] ?? 0) + 1;
    totals[pkg] = t;
    let dir: string | null = null;
    for (const r of rows) {
      const d = path.posix.dirname(`${pkg}/${r.file}`);
      if (d !== dir) lines.push(`${(dir = d)}/`);
      const ruby = rubyCounterpart(rails, r) ?? "no Rails counterpart";
      lines.push(
        `  ${r.file}:${r.line ?? "?"} ${r.name} → ${r.dimension}, ${ruby}; ${REMEDY[r.dimension]}`,
      );
    }
  }
  const out = path.join(outputDir("api-compare"), "naming-shape.json");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify({ totals }, null, 2) + "\n");
  for (const [pkg, t] of Object.entries(totals)) {
    lines.push(`${pkg}: ${DIMENSIONS.map((d) => `${d} ${t[d] ?? 0}`).join(", ")}`);
  }
  return lines.join("\n");
}

export async function main(argv: readonly string[] = [], manifests?: Manifests): Promise<string> {
  const i = argv.indexOf("--list");
  const ensureBuild = () => ensureMeasurableBuild(process.env);
  if (i === -1) return gate(undefined, manifests, ensureBuild);
  await ensureBuild();
  const [pkg, dimension] = argv.slice(i + 1).filter((a) => !a.startsWith("--"));
  return list(pkg, dimension, manifests);
}
