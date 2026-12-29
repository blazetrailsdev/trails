/**
 * The per-package summary trailmap's package pages read (RFC 0222, "Data"):
 * `pnpm parity:packages` writes `package-summary.json` to `outputDirs.comparison`
 * with
 *
 *   - `packages[]` — one entry per `packages/<pkg>/package.json`: its Rails
 *     counterpart, description and `CLAUDE.md`, a count per JSDoc receipt tag
 *     and receipt token, the mark and baseline counts of the ratchet gates, the
 *     params / predicates gates as `matched` / `total`, and its `PERMANENT-SKIP`
 *     tests grouped by the `CLAUDE.md` section they cite;
 *   - `tagSites[]` — every counted tag at its `file:line`;
 *   - `files[]` — one row per Rails `.rb` file api-compare pairs with a
 *     package, its method counts beside the counts of the Rails test file
 *     test-compare maps onto the same TS path (`x.test.ts` for `x.ts`);
 *   - `claudeSections[]` — every `##` / `###` heading of the root and package
 *     `CLAUDE.md` files, with its GitHub anchor and first paragraph.
 *
 * A tag counts only on a line that OPENS it, by the parse the lint rules and
 * the extractor share (`packages/parity/eslint/jsdoc-tag-line.mjs`), inside a JSDoc comment
 * the TypeScript parser attaches to a node — so a tag named in prose or in a
 * string is not counted. A cited section that resolves to no heading fails the
 * run, so a renamed heading cannot strand its citations.
 *
 * The params and predicates figures read `packages/parity/lib/api-compare/output/`, which
 * `pnpm parity:api` writes; without it they are `null`, never 0. `coverage` says
 * per gate whether a package's figure was measured, and `scope` whether an output
 * came from a `--package` run, which {@link main} refuses without `--allow-scoped`.
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */

import * as fs from "fs/promises";
import * as path from "path";
import ts from "typescript-5";
import { ROOT_DIR, parityConfig } from "./root.js";
import { lineLeadingTag } from "../eslint/jsdoc-tag-line.mjs";
import { SOURCES, testPathsManifest } from "./vendored.js";
import {
  PACKAGES,
  PACKAGE_DIR_OVERRIDES,
  ROOT_PACKAGE_DIRS,
  ROOT_PACKAGE_NAME,
  TS_ONLY_PACKAGES,
  packageSrcDir,
  ROOT_DIR as API_ROOT_DIR,
} from "./api-compare/config.js";
import {
  isCount,
  isCounts,
  isCountsOver,
  isFileCounts,
  packageRegisterDirs,
  readPackageMarks,
} from "./api-compare/baseline-json.js";
import {
  GATED_PACKAGES as EXTRA_SURFACE_GATED,
  loadMarks,
} from "./api-compare/extra-surface-mark.js";
import { MARK_GATE as DEAD_PORT, SHAPES } from "./api-compare/lint-dead-ports.js";
import type { Counts as DeadPortCounts } from "./api-compare/lint-dead-ports.js";
import { VISIBILITY_MARK_GATE as VISIBILITY } from "./api-compare/lint-visibility.js";
import { MARK_GATE as RAISE } from "./api-compare/lint-raise-messages.js";
import { GATED_PACKAGES as PARAM_NAME_GATED } from "./api-compare/param-name-mark.js";
import { ARITY_MARK_GATE } from "./api-compare/lint-arity.js";
import { rowsOfKind } from "./api-compare/call-mismatch-baseline.js";
import type { RowKind } from "./api-compare/call-mismatch-baseline.js";
import { measure as measureSends } from "./send-count.js";
import { TOOLING_PACKAGES } from "./tooling-packages.js";
import { configOutputDir, enrolledUnits, packageFolders } from "./config.js";
import { outputDir } from "./output-dir.js";

export const description = "write the per-package summary trailmap's package pages read";

export { ROOT_DIR };
/** Repo-relative; `PARITY_OUTPUT_DIR` does not move it. */
export const OUTPUT_PATH = path.join(
  path.relative(ROOT_DIR, configOutputDir(parityConfig, ROOT_DIR, "comparison")),
  "package-summary.json",
);

export const TAGS = [
  "noRailsEquivalent",
  "missingRailsCall",
  "missingRailsArgs",
  "missingRailsName",
  "inventedArm",
  "missingRailsRaise",
  "perf",
  "inlinedFrom",
  "internal",
] as const;
export type Tag = (typeof TAGS)[number];
export type Receipt = "PERMANENT" | "CONVERGEABLE" | null;

export function packageDirOf(key: string): string {
  return PACKAGE_DIR_OVERRIDES[key] ?? key;
}

export interface ClaudeSection {
  file: string;
  heading: string;
  anchor: string;
  lede: string;
}

export interface TagSite {
  package: string;
  tag: Tag;
  receipt: Receipt;
  file: string;
  line: number;
  declaration: string | null;
  citedSection: string | null;
}

export interface SkipTest {
  file: string;
  line: number;
  testName: string | null;
}

export interface Ratio {
  matched: number;
  total: number;
}

export type CoveredGate =
  | "callMismatchesExclude"
  | "callArgsBaseline"
  | "rubyCompatBaseline"
  | "extraSurface"
  | "sends"
  | "params"
  | "predicates"
  | "api"
  | "tests";

/**
 * `enrolled`: the gate holds a unit of the package's directory; the rows of one it
 * exempts there (`racc` in `ruby-compat`) still count in the figure. `not-run`: it
 * holds the package, but no output read here measured every unit it holds.
 */
export type CoverageState = "enrolled" | "not-enrolled" | "not-run";

export interface Coverage {
  state: CoverageState;
  /** What enrolls a package: a gate of the package configs, or a `vendor/sources.ts` field. */
  enrollment: string | null;
}

export interface PackageSummary {
  name: string;
  railsCounterpart: string | null;
  vendorSource: string | null;
  compareKeys: string[];
  description: string | null;
  claudeMd: string | null;
  tags: Record<Tag, { PERMANENT: number; CONVERGEABLE: number; none: number }>;
  marks: {
    callMismatchesExclude: number;
    callArgsBaseline: number;
    rubyCompatBaseline: number;
    extraSurfaceNovel: number | null;
    extraSurfaceTotal: number | null;
    sends: number;
    /** dead-port-mark.json: exported ported functions nothing names. */
    uncalledPorts: number;
    /** dead-port-mark.json: the same, not exported either. */
    unwiredPorts: number;
    /** dead-port-mark.json: class members Ruby makes private that nothing reads. */
    unreadPrivates: number;
    /** dead-port-mark.json: Ruby methods a class and an ancestor of it spell two ways. */
    dualSpellings: number;
    /** arity-mark.json: matched pairs taking a number of arguments Rails' method does not. */
    arityMismatches: number;
    /** visibility-mark.json: Rails-private methods whose port is plain public. */
    publicPrivates: number;
    /** raise-message-mark.json: raises whose class or message the port does not throw. */
    raiseMessages: number;
  };
  /**
   * Every upstream test compared for the package, as parity:test counts it. The
   * `files` rows hold only the tests mapped onto a file api-compare lists.
   */
  tests: Ratio | null;
  params: Ratio | null;
  predicates: Ratio | null;
  permanentSkips: Record<string, SkipTest[]>;
  coverage: Record<CoveredGate, Coverage>;
}

export interface FileRow {
  package: string;
  rubyFile: string;
  /** The Ruby file at its upstream repository's vendored ref, or `null` for a source with no web origin. */
  rubyUrl: string | null;
  tsFile: string | null;
  /** `tsFile` from the repository root (`packages/activerecord/lib/base.ts`). */
  tsPath: string | null;
  methodsMatched: number;
  methodsMissing: number;
  /** The Ruby names api-compare reports missing from `tsFile`, in its order. */
  missingMethods: string[];
  /** Matched tests that run, over `testsTotal`: parity:test's `implemented / portable`. */
  testsMatched: number;
  /** parity:test's `P permanent`: permanent skips plus unported `tests:` rows, outside `testsTotal`. */
  testsPermanent: number;
  testsTotal: number;
}

export interface Summary {
  /** `scoped` when an output read here was written by a `--package` run. */
  scope: "full" | "scoped";
  packages: PackageSummary[];
  tagSites: TagSite[];
  files: FileRow[];
  claudeSections: ClaudeSection[];
}

/** GitHub's heading anchor: lowercased, punctuation dropped, spaces to hyphens. */
export function githubAnchor(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

export function parseClaudeSections(file: string, text: string): ClaudeSection[] {
  const out: ClaudeSection[] = [];
  const seen = new Map<string, number>();
  const lines = text.split("\n");
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) fenced = !fenced;
    const m = fenced ? null : /^(##|###) (.+)$/.exec(lines[i]);
    if (m === null) continue;
    const heading = m[2].trim();
    const base = githubAnchor(heading);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const lede: string[] = [];
    for (let j = i + 1; j < lines.length && !/^#{1,6} /.test(lines[j]); j++) {
      if (lines[j].trim() === "") {
        if (lede.length > 0) break;
        continue;
      }
      lede.push(lines[j].trim());
    }
    out.push({ file, heading, anchor: n === 0 ? base : `${base}-${n}`, lede: lede.join(" ") });
  }
  return out;
}

const CITATION =
  /((?:packages\/[\w-]+\/)?CLAUDE\.md|docs\/porting\/[\w-]+\.md)(?:,|\s*§)\s*"([^"]+)"/g;

/**
 * The `file#anchor` of every `CLAUDE.md` section `text` cites. A citation names
 * the heading whole or by its leading words (the parenthesised Rails names are
 * often left off); one resolving to no heading throws.
 */
export function citedSections(text: string, sections: ClaudeSection[], where: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CITATION)) {
    const [, file, cited] = m;
    const want = cited.trim();
    const inFile = sections.filter((s) => s.file === file);
    const hit =
      inFile.find((s) => s.heading === want) ??
      inFile.find((s) => s.heading.startsWith(want)) ??
      sections.find((s) => s.heading === want) ??
      sections.find((s) => s.heading.startsWith(want));
    if (hit === undefined) {
      throw new Error(`package-summary: ${where} cites ${file}, "${want}", which no heading names`);
    }
    out.push(`${hit.file}#${hit.anchor}`);
  }
  return out;
}

function receiptOf(text: string): Receipt {
  const m = /\b(PERMANENT|CONVERGEABLE)\b/.exec(text);
  return m === null ? null : (m[1] as Receipt);
}

function declarationName(node: ts.Node): string | null {
  if (ts.isConstructorDeclaration(node)) return "constructor";
  if (ts.isVariableStatement(node)) {
    const d = node.declarationList.declarations[0];
    return d !== undefined && ts.isIdentifier(d.name) ? d.name.text : null;
  }
  const name = (node as { name?: ts.Node }).name;
  if (name === undefined) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name)) {
    return name.text;
  }
  return null;
}

/** The counted tags of one source file, each at the declaration its JSDoc documents. */
export function tagSitesIn(
  pkg: string,
  file: string,
  text: string,
  sections: ClaudeSection[],
): TagSite[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const seen = new Set<number>();
  const out: TagSite[] = [];
  const visit = (node: ts.Node): void => {
    for (const r of ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []) {
      if (seen.has(r.pos) || !text.startsWith("/**", r.pos)) continue;
      seen.add(r.pos);
      const startLine = sf.getLineAndCharacterOfPosition(r.pos).line + 1;
      const lines = text.slice(r.pos, r.end).split("\n");
      lines.forEach((raw, i) => {
        const opened = lineLeadingTag(raw);
        if (opened === null || !(TAGS as readonly string[]).includes(opened.name)) return;
        let body = opened.text;
        for (let j = i + 1; j < lines.length && lineLeadingTag(lines[j]) === null; j++) {
          body += " " + lines[j].replace(/^\s*\*?\/?\s?/, "");
        }
        const line = startLine + i;
        out.push({
          package: pkg,
          tag: opened.name as Tag,
          receipt: receiptOf(opened.text),
          file,
          line,
          declaration: declarationName(node),
          citedSection: citedSections(body, sections, `${file}:${line}`)[0] ?? null,
        });
      });
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return out;
}

/**
 * The `permanentSkips` key of a test upstream itself leaves empty or skipped
 * (`PERMANENT-SKIP: upstream`): fugit's pending `it 'parses @reboot'`
 * (`vendor/fugit/v1.12.1/spec/cron_spec.rb:1126`), mail's `skip "fails randomly"`
 * (`vendor/mail/2.9.0/spec/mail/encodings_spec.rb:531`).
 */
export const UPSTREAM_SKIP = "upstream";

/**
 * Every `PERMANENT-SKIP:` comment in a test file, keyed by the section it
 * cites (`""` when it cites none), with the name of the test it parks. A
 * comment runs over its `//` continuation lines, so a citation may wrap.
 */
export function permanentSkipsIn(
  file: string,
  text: string,
  sections: ClaudeSection[],
): Record<string, SkipTest[]> {
  const out: Record<string, SkipTest[]> = {};
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const at = lines[i].indexOf("PERMANENT-SKIP:");
    if (at < 0) continue;
    let comment = lines[i].slice(at);
    let j = i + 1;
    for (; j < lines.length && /^\s*(\/\/|\*)/.test(lines[j]); j++) {
      comment += " " + lines[j].replace(/^\s*(\/\/|\*)\s?/, "");
    }
    const name = /^\s*(?:it|test|describe)(?:\.skip|\.todo)?\(\s*(["'`])(.*?)\1/.exec(
      lines[j] ?? "",
    );
    const skip = { file, line: i + 1, testName: name === null ? null : name[2] };
    const anchor = /^PERMANENT-SKIP:\s*upstream\b/.test(comment)
      ? UPSTREAM_SKIP
      : (citedSections(comment, sections, `${file}:${i + 1}`)[0] ?? "");
    (out[anchor] ??= []).push(skip);
  }
  return out;
}

async function exists(p: string): Promise<boolean> {
  return fs.stat(p).then(
    () => true,
    () => false,
  );
}

async function readJson<T>(p: string): Promise<T | null> {
  return (await exists(p)) ? (JSON.parse(await fs.readFile(p, "utf-8")) as T) : null;
}

async function listFiles(dir: string, keep: (name: string) => boolean): Promise<string[]> {
  if (!(await exists(dir))) return [];
  const out: string[] = [];
  for (const d of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) {
      if (d.name === "node_modules" || d.name === "dist") continue;
      out.push(...(await listFiles(full, keep)));
    } else if (d.isFile() && keep(d.name)) {
      out.push(full);
    }
  }
  return out.sort();
}

const isSource = (n: string) =>
  n.endsWith(".ts") && !n.endsWith(".test.ts") && !n.endsWith(".d.ts");
const isTest = (n: string) => n.endsWith(".test.ts");

function entriesOf(dir: string) {
  return SOURCES.flatMap((s) => s.packages.map((p) => ({ source: s.name, p }))).filter(
    (e) => (e.p.portedBy ?? packageDirOf(e.p.name)) === dir,
  );
}

function counterpartEntryOf(dir: string) {
  const own = entriesOf(dir);
  return own.find((e) => e.p.name === dir) ?? own[0];
}

/** The `vendor/sources.ts` source holding the gem `dir` ports, keyed as in `sources.lock.json`. */
export function vendorSourceOf(dir: string): string | null {
  if (TS_ONLY_PACKAGES.includes(dir)) return null;
  return counterpartEntryOf(dir)?.source ?? null;
}

/**
 * The gem `dir` ports: its own key's entry first. An entry api-compare skips
 * still names one, since the package is a port all the same; only
 * {@link TS_ONLY_PACKAGES} have none. In a monorepo source (rails,
 * vite_ruby) the gem is the directory holding `lib/`.
 */
export function railsCounterpartOf(dir: string): string | null {
  if (TS_ONLY_PACKAGES.includes(dir)) return null;
  const pick = counterpartEntryOf(dir);
  if (pick === undefined) return null;
  return /^([^/]+)\/lib(\/|$)/.exec(pick.p.libPath)?.[1] ?? pick.source;
}

/**
 * The keys parity:api and parity:test write `dir`'s rows under
 * (`actionpack` → `actiondispatch`, `actioncontroller`, ...), so a reader can
 * sum them; a package no source names is keyed by its own name.
 */
export function compareKeysOf(dir: string): string[] {
  const keys = entriesOf(dir).map((e) => e.p.name);
  return keys.length > 0 ? keys : [dir];
}

function withExclusion(
  description: string | null,
  excluded: string | null,
  gate = "parity:api",
): string | null {
  if (excluded === null) return description;
  return `${description ?? ""}${description ? " " : ""}(Not in ${gate}: ${excluded})`;
}

/** Why api-compare skips `dir`'s own entry, if it does. */
export function apiExcludedReasonOf(dir: string): string | null {
  return entriesOf(dir).find((e) => e.p.compareApi === false)?.p.apiExcludedReason ?? null;
}

/** Why test-compare skips `dir`'s own entry, if it does. */
export function testsExcludedReasonOf(dir: string): string | null {
  return entriesOf(dir).find((e) => e.p.compareTests === false)?.p.testsExcludedReason ?? null;
}

/**
 * The state of a gate holding `held` for the package whose units are `units`.
 * `measured` is the units an output covers, or `null` where the figure is read
 * from the tree.
 */
function coverageOf(
  enrollment: string,
  held: readonly string[],
  units: readonly string[],
  measured: readonly string[] | null,
): Coverage {
  const own = units.filter((unit) => held.includes(unit));
  if (own.length === 0) return { state: "not-enrolled", enrollment };
  const ran = measured === null || own.every((unit) => measured.includes(unit));
  return { state: ran ? "enrolled" : "not-run", enrollment };
}

interface ApiComparison {
  scopedTo?: string | null;
  results: {
    package: string;
    paramNames?: { compared: number };
    predicatesCompared?: number;
    predicateKindMismatches?: unknown[];
    files?: {
      rubyFile: string;
      expectedTsFile: string;
      tsFileExists: boolean;
      matched: number;
      missing: number;
      missingMethods?: { rubyName: string }[];
    }[];
  }[];
}

interface TestComparison {
  scopedTo?: string | null;
  results: {
    package: string;
    files: {
      conventionTsFile: string;
      conventionTsPackage?: string;
      rubyTestCount: number;
      matched: number;
      matchedSkipped?: number;
      matchedPermanent?: number;
      unportedTests?: number;
    }[];
  }[];
}

/** `rubyFile` of compare key `key` on its upstream's web host, at the vendored ref. */
export function rubyUrlOf(key: string, rubyFile: string): string | null {
  for (const s of SOURCES) {
    const entry = s.packages.find((p) => p.name === key);
    if (entry === undefined) continue;
    const repo = s.origin.url.replace(/\.git$/, "");
    if (!/^https:\/\/github\.com\//.test(repo)) return null;
    return `${repo}/blob/${s.origin.ref}/${entry.libPath}/${rubyFile}`;
  }
  return null;
}

/** `tsFile` of compare key `key`, from the repository root. */
export function tsPathOf(key: string, tsFile: string): string {
  return path.posix.join(
    path.relative(API_ROOT_DIR, packageSrcDir(key)).split(path.sep).join("/"),
    tsFile,
  );
}

function testCounts(f: TestComparison["results"][number]["files"][number]): Ratio {
  return {
    matched: f.matched - (f.matchedSkipped ?? 0),
    total: f.rubyTestCount - (f.matchedPermanent ?? 0),
  };
}

function testRatio(tests: TestComparison | null, keys: (k: string) => boolean): Ratio | null {
  const files = tests?.results.filter((r) => keys(r.package)).flatMap((r) => r.files) ?? [];
  if (files.length === 0) return null;
  const counts = files.map(testCounts);
  return {
    matched: counts.reduce((n, c) => n + c.matched, 0),
    total: counts.reduce((n, c) => n + c.total, 0),
  };
}

/**
 * One row per api-compare file. Its tests are those of every Rails test file
 * test-compare maps onto the row's `x.test.ts` in the package owning that
 * path; none, or no test-compare output, leaves `testsTotal` 0.
 */
export function fileRows(api: ApiComparison | null, tests: TestComparison | null): FileRow[] {
  const byTsTest = new Map<string, { matched: number; permanent: number; total: number }>();
  for (const r of tests?.results ?? []) {
    for (const f of r.files) {
      const key = `${packageDirOf(f.conventionTsPackage ?? r.package)} ${f.conventionTsFile}`;
      const t = byTsTest.get(key) ?? { matched: 0, permanent: 0, total: 0 };
      const { matched, total } = testCounts(f);
      t.matched += matched;
      t.permanent += (f.matchedPermanent ?? 0) + (f.unportedTests ?? 0);
      t.total += total;
      byTsTest.set(key, t);
    }
  }
  const out: FileRow[] = [];
  for (const r of api?.results ?? []) {
    for (const f of r.files ?? []) {
      const t = byTsTest.get(
        `${packageDirOf(r.package)} ${f.expectedTsFile.replace(/\.ts$/, ".test.ts")}`,
      );
      out.push({
        package: packageDirOf(r.package),
        rubyFile: f.rubyFile,
        rubyUrl: rubyUrlOf(r.package, f.rubyFile),
        tsFile: f.tsFileExists ? f.expectedTsFile : null,
        tsPath: f.tsFileExists ? tsPathOf(r.package, f.expectedTsFile) : null,
        methodsMatched: f.matched,
        methodsMissing: f.missing,
        missingMethods: (f.missingMethods ?? []).map((m) => m.rubyName),
        testsMatched: t?.matched ?? 0,
        testsPermanent: t?.permanent ?? 0,
        testsTotal: t?.total ?? 0,
      });
    }
  }
  return out;
}

export async function summarize(root = ROOT_DIR): Promise<Summary> {
  const rel = (p: string) => path.relative(root, p).split(path.sep).join("/");
  const folders = new Map<string, string>();
  for (const dir of packageFolders(root).sort()) {
    const name = dir === root && ROOT_PACKAGE_NAME ? ROOT_PACKAGE_NAME : path.basename(dir);
    if (TOOLING_PACKAGES.has(name)) continue;
    if (await exists(path.join(dir, "package.json"))) folders.set(name, dir);
  }
  const claudeMdOf = (dir: string) => path.posix.join(rel(dir), "CLAUDE.md");

  const claudeSections: ClaudeSection[] = [];
  const porting = (
    (await exists(path.join(root, "docs/porting")))
      ? await fs.readdir(path.join(root, "docs/porting"))
      : []
  )
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => `docs/porting/${f}`);
  const claudeFiles = ["CLAUDE.md", ...porting, ...[...folders.values()].map(claudeMdOf)];
  for (const file of new Set(claudeFiles)) {
    const p = path.join(root, file);
    if (await exists(p))
      claudeSections.push(...parseClaudeSections(file, await fs.readFile(p, "utf-8")));
  }

  const baseline: {
    package: string;
    tsFile: string;
    rubyName: string;
    call: string;
    kind?: RowKind;
  }[] = [];
  for (const registerDir of packageRegisterDirs("call-mismatches-exclude", parityConfig, root)) {
    for (const f of await listFiles(registerDir, (n) => n.endsWith(".json"))) {
      baseline.push(...(JSON.parse(await fs.readFile(f, "utf-8")) as typeof baseline));
    }
  }
  const extraMark = await loadMarks(root);
  const deadMark = await readPackageMarks(DEAD_PORT, isCountsOver(SHAPES), parityConfig, root);
  const arityMark = await readPackageMarks(ARITY_MARK_GATE, isFileCounts, parityConfig, root);
  const visibilityMark = await readPackageMarks(VISIBILITY, isCount, parityConfig, root);
  const raiseMark = await readPackageMarks(RAISE, isCounts, parityConfig, root);
  const comparison = await readJson<ApiComparison>(
    path.join(outputDir("api-compare", root), "api-comparison.json"),
  );
  const testComparison = await readJson<TestComparison>(
    path.join(outputDir("test-compare", root), "convention-comparison.json"),
  );
  const paramArtifact = await readJson<{
    packages: string[];
    mismatches: { package: string; rubyFile: string; rubyName: string }[];
  }>(path.join(outputDir("api-compare", root), "param-name-mismatches.json"));

  const compared = comparison?.results.map((r) => r.package) ?? [];
  const tested = testComparison?.results.map((r) => r.package) ?? [];
  const testUnits = Object.keys(testPathsManifest());
  const rubyCompat = enrolledUnits(parityConfig, "rubyCompatCalls");

  const single = folders.get(ROOT_PACKAGE_NAME ?? "") === root;
  const [sourceDir, testDir = sourceDir] = single ? ROOT_PACKAGE_DIRS : ["lib", "."];
  const sendCounts = await measureSends(path.join(root, single ? sourceDir : "packages"));

  const packages: PackageSummary[] = [];
  const tagSites: TagSite[] = [];
  for (const [name, dir] of folders) {
    const pkgJson = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf-8")) as {
      description?: string;
    };
    const claudeMd = (await exists(path.join(dir, "CLAUDE.md"))) ? claudeMdOf(dir) : null;

    const tags = Object.fromEntries(
      TAGS.map((t) => [t, { PERMANENT: 0, CONVERGEABLE: 0, none: 0 }]),
    ) as PackageSummary["tags"];
    for (const f of await listFiles(path.join(dir, sourceDir), isSource)) {
      const text = await fs.readFile(f, "utf-8");
      for (const site of tagSitesIn(name, rel(f), text, claudeSections)) {
        tags[site.tag][site.receipt ?? "none"]++;
        tagSites.push(site);
      }
    }

    const permanentSkips: Record<string, SkipTest[]> = {};
    for (const f of await listFiles(path.join(dir, testDir), isTest)) {
      const text = await fs.readFile(f, "utf-8");
      if (!text.includes("PERMANENT-SKIP:")) continue;
      for (const [anchor, rows] of Object.entries(permanentSkipsIn(rel(f), text, claudeSections))) {
        (permanentSkips[anchor] ??= []).push(...rows);
      }
    }

    const keys = (k: string) => packageDirOf(k) === name;
    const units = parityConfig.packages.map((unit) => unit.name).filter(keys);
    const ownRows = baseline.filter((r) => keys(r.package));
    const extra = Object.entries(extraMark).filter(([k]) => keys(k));
    const marked = <T>(marks: Record<string, T>, count: (mark: T) => number | undefined) =>
      Object.entries(marks).reduce((n, [k, m]) => n + (keys(k) ? (count(m) ?? 0) : 0), 0);
    const deadPorts = (shape: keyof DeadPortCounts) => marked(deadMark, (m) => m[shape]);
    const results = comparison?.results.filter((r) => keys(r.package)) ?? [];
    const measured = results.length > 0;
    const paramTotal = results.reduce((n, r) => n + (r.paramNames?.compared ?? 0), 0);
    const paramMismatched = new Set(
      (paramArtifact?.mismatches ?? [])
        .filter((m) => keys(m.package))
        .map((m) => `${m.package} ${m.rubyFile} ${m.rubyName}`),
    ).size;
    const predicateTotal = results.reduce((n, r) => n + (r.predicatesCompared ?? 0), 0);
    const predicateMismatched = results.reduce(
      (n, r) => n + (r.predicateKindMismatches?.length ?? 0),
      0,
    );

    packages.push({
      name,
      railsCounterpart: railsCounterpartOf(name),
      vendorSource: vendorSourceOf(name),
      compareKeys: compareKeysOf(name),
      description: withExclusion(
        withExclusion(pkgJson.description ?? null, apiExcludedReasonOf(name)),
        testsExcludedReasonOf(name),
        "parity:test",
      ),
      claudeMd,
      tags,
      marks: {
        callMismatchesExclude: rowsOfKind(ownRows, "calls").length,
        callArgsBaseline: rowsOfKind(ownRows, "args").length,
        rubyCompatBaseline: rowsOfKind(ownRows, "rubyCompat").length,
        extraSurfaceNovel: extra.length > 0 ? extra.reduce((n, [, m]) => n + m.novel, 0) : null,
        extraSurfaceTotal: extra.length > 0 ? extra.reduce((n, [, m]) => n + m.total, 0) : null,
        sends: Object.entries(sendCounts)
          .filter(([f]) => single || f.split("/")[0] === name)
          .reduce((n, [, c]) => n + c, 0),
        uncalledPorts: deadPorts("uncalled"),
        unwiredPorts: deadPorts("unwired"),
        unreadPrivates: deadPorts("unreadPrivate"),
        dualSpellings: deadPorts("dualSpelling"),
        arityMismatches: Object.entries(arityMark).reduce(
          (n, [k, m]) => n + (keys(k) ? m.total : 0),
          0,
        ),
        publicPrivates: Object.keys(visibilityMark)
          .filter(keys)
          .reduce((n, k) => n + visibilityMark[k], 0),
        raiseMessages: marked(raiseMark, (m) => Object.values(m).reduce((a, b) => a + b, 0)),
      },
      tests: testRatio(testComparison, keys),
      params:
        measured && paramArtifact !== null
          ? { matched: paramTotal - paramMismatched, total: paramTotal }
          : null,
      predicates: measured
        ? { matched: predicateTotal - predicateMismatched, total: predicateTotal }
        : null,
      permanentSkips,
      coverage: {
        callMismatchesExclude: coverageOf("compareApi", PACKAGES, units, null),
        callArgsBaseline: coverageOf("compareApi", PACKAGES, units, null),
        rubyCompatBaseline: coverageOf("rubyCompatCalls", rubyCompat, units, null),
        extraSurface: coverageOf("extraSurface", EXTRA_SURFACE_GATED, units, null),
        sends: { state: "enrolled", enrollment: null },
        params: coverageOf("paramNames", PARAM_NAME_GATED, units, paramArtifact?.packages ?? []),
        predicates: coverageOf("compareApi", PACKAGES, units, compared),
        api: coverageOf("compareApi", PACKAGES, units, compared),
        tests: coverageOf("compareTests", testUnits, units, tested),
      },
    });
  }
  const scoped = [comparison, testComparison].some((output) => output?.scopedTo != null);
  return {
    scope: scoped ? "scoped" : "full",
    packages,
    tagSites,
    files: fileRows(comparison, testComparison),
    claudeSections,
  };
}

export async function main(argv: readonly string[] = [], root = ROOT_DIR): Promise<string> {
  const summary = await summarize(root);
  if (summary.scope === "scoped" && !argv.includes("--allow-scoped")) {
    throw new Error(
      "package-summary: the parity:api or parity:test output is of one package (--package). " +
        "Rerun both over every package, or pass --allow-scoped to write a summary marked `scoped`.",
    );
  }
  const out = path.join(root, OUTPUT_PATH);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(summary, null, 2) + "\n");
  return (
    `package-summary: wrote ${OUTPUT_PATH} — ${summary.packages.length} packages, ` +
    `${summary.tagSites.length} tag sites, ${summary.files.length} files, ${summary.claudeSections.length} CLAUDE.md sections`
  );
}
