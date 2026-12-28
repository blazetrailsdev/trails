/**
 * The one reader of `packages/parity/lib/output/package-summary.json` for the site
 * (RFC 0247 § Design 3). The VitePress config, which renders each package's
 * `/api/` page, and the SvelteKit landing load both call {@link loadParity}, so every
 * figure on the site comes from the same file and carries the commit it was
 * measured at.
 *
 * Paths are relative to `packages/website/`, the working directory of every
 * build and of vitest. The Pages workflow downloads the summary from CI's
 * `parity-outputs-<sha>` artifact and writes that sha beside it as
 * `package-summary.sha`, and the build's own commit as `build.sha`. A missing
 * or unreadable file renders "—" and never fails the build.
 */

import * as fs from "fs/promises";
import * as path from "path";
import type {
  ClaudeSection,
  Coverage,
  CoveredGate,
  FileRow,
  PackageSummary,
  Ratio,
  Summary,
} from "../../../parity/lib/package-summary.js";
import {
  npmDependencies,
  npmDependencyLines,
  type NpmDependency,
  type PackageJsonDeps,
} from "./npm-dependencies.js";

export const REPO_ROOT = "../..";
export const SUMMARY_PATH = "packages/parity/lib/output/package-summary.json";
export const SUMMARY_SHA_PATH = "packages/parity/lib/output/package-summary.sha";
export const BUILD_SHA_PATH = "packages/parity/lib/output/build.sha";
export const GITHUB_REPO = "https://github.com/blazetrailsdev/trails";

/** The gems of the Rails repository, the top-level directories of `vendor/rails/v8.1.4.1/`. */
export const RAILS_FRAMEWORKS: ReadonlySet<string> = new Set([
  "actioncable",
  "actionmailbox",
  "actionmailer",
  "actionpack",
  "actiontext",
  "actionview",
  "activejob",
  "activemodel",
  "activerecord",
  "activestorage",
  "activesupport",
  "railties",
]);

export interface PackageFigures {
  name: string;
  description: string | null;
  railsCounterpart: string | null;
  railsVersion: string | null;
  api: Ratio | null;
  tests: Ratio | null;
  /** Of `tests`, the permanently skipped or unported Rails tests. */
  testsPermanent: number;
  npmDependencies: NpmDependency[];
}

export interface ParityData {
  measuredAt: string | null;
  buildRef: string;
  summary: Summary | null;
  /** Every upstream test compared, over all packages, or `null` when the summary predates the figure. */
  tests: Ratio | null;
  packages: PackageFigures[];
}

async function readText(rel: string, root: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(root, rel), "utf8");
  } catch {
    return null;
  }
}

async function readJson<T>(rel: string, root: string): Promise<T | null> {
  const text = await readText(rel, root);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Every `packages/<pkg>` whose `package.json` is not `private`, by name. */
export async function publishedPackages(
  root = REPO_ROOT,
): Promise<{ dir: string; description: string | null; npmDependencies: NpmDependency[] }[]> {
  const dirs = (await fs.readdir(path.join(root, "packages"))).sort();
  const out: { dir: string; description: string | null; npmDependencies: NpmDependency[] }[] = [];
  for (const dir of dirs) {
    const pkg = await readJson<PackageJsonDeps & { private?: boolean; description?: string }>(
      `packages/${dir}/package.json`,
      root,
    );
    if (pkg === null || pkg.private === true) continue;
    out.push({ dir, description: pkg.description ?? null, npmDependencies: npmDependencies(pkg) });
  }
  return out;
}

function sum(rows: FileRow[], matched: (r: FileRow) => number, total: (r: FileRow) => number) {
  if (rows.length === 0) return null;
  const r = { matched: 0, total: 0 };
  for (const row of rows) {
    r.matched += matched(row);
    r.total += total(row);
  }
  return r.total === 0 ? null : r;
}

export async function loadParity(root = REPO_ROOT): Promise<ParityData> {
  const summary = await readJson<Summary>(SUMMARY_PATH, root);
  const valid = summary !== null && Array.isArray(summary.packages) ? summary : null;
  const measuredAt = valid ? ((await readText(SUMMARY_SHA_PATH, root))?.trim() ?? null) : null;
  const buildRef = (await readText(BUILD_SHA_PATH, root))?.trim() || "main";
  const lock = await readJson<{ sources: Record<string, { ref: string }> }>(
    "vendor/sources.lock.json",
    root,
  );
  const packages: PackageFigures[] = [];
  for (const { dir, description, npmDependencies } of await publishedPackages(root)) {
    const entry: PackageSummary | undefined = valid?.packages.find((p) => p.name === dir);
    const files = valid?.files.filter((f) => f.package === dir) ?? [];
    const counterpart = entry?.railsCounterpart ?? null;
    const source =
      counterpart === null
        ? null
        : (lock?.sources[entry?.vendorSource ?? counterpart] ??
          (RAILS_FRAMEWORKS.has(counterpart) ? lock?.sources.rails : null));
    packages.push({
      name: dir,
      description,
      railsCounterpart: counterpart,
      railsVersion: source?.ref ?? null,
      api: sum(
        files,
        (f) => f.methodsMatched,
        (f) => f.methodsMatched + f.methodsMissing,
      ),
      tests: sum(
        files,
        (f) => f.testsMatched,
        (f) => f.testsTotal,
      ),
      testsPermanent: files.reduce((n, f) => n + (f.testsPermanent ?? 0), 0),
      npmDependencies,
    });
  }
  const tests = (valid?.packages ?? []).flatMap((p) => p.tests ?? []);
  return {
    measuredAt: valid ? measuredAt || "local" : null,
    buildRef,
    summary: valid,
    tests:
      tests.length === 0
        ? null
        : {
            matched: tests.reduce((n, t) => n + t.matched, 0),
            total: tests.reduce((n, t) => n + t.total, 0),
          },
    packages,
  };
}

export function percent(r: Ratio | null): string {
  return r === null ? "—" : `${Math.floor((r.matched / r.total) * 100)}%`;
}

export function shortSha(sha: string | null): string {
  return sha === null ? "—" : sha.slice(0, 10);
}

/**
 * The `CLAUDE.md` sections a package page lists: every section of the
 * package's own `CLAUDE.md`, then each other section its receipts or
 * `PERMANENT-SKIP` lines cite, in the order the summary lists them. A root
 * heading kept only as a "Moved to" pointer is replaced by the section it
 * points at, and each section is listed once.
 */
export function sectionsFor(summary: Summary, pkg: string): ClaudeSection[] {
  const own = `packages/${pkg}/CLAUDE.md`;
  const cited = new Set<string>();
  for (const t of summary.tagSites)
    if (t.package === pkg && t.citedSection) cited.add(t.citedSection);
  const entry = summary.packages.find((p) => p.name === pkg);
  for (const key of Object.keys(entry?.permanentSkips ?? {})) if (key !== "") cited.add(key);
  const byKey = new Map(summary.claudeSections.map((s) => [`${s.file}#${s.anchor}`, s]));
  const wanted = new Set<ClaudeSection>();
  for (const key of cited) {
    let s = byKey.get(key);
    const moved = s && /^Moved to \[[^\]]*\]\(([^)#]+)#([^)]+)\)/.exec(s.lede);
    if (moved) s = byKey.get(`${moved[1]}#${moved[2]}`);
    if (s) wanted.add(s);
  }
  return summary.claudeSections.filter((s) => s.file === own || wanted.has(s));
}

function renderLede(s: ClaudeSection, ref: string): string {
  const linked = s.lede.replace(/\]\((?!https?:)([^)]+)\)/g, (_m, link: string) => {
    const target = link.startsWith("#")
      ? `${s.file}${link}`
      : path.posix.join(path.posix.dirname(s.file), link);
    return `](${GITHUB_REPO}/blob/${ref}/${target})`;
  });
  return linked
    .split("`")
    .map((part, i) => (i % 2 === 0 ? part.replace(/</g, "&lt;") : part))
    .join("`");
}

const DASH = "—";

function escapeCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/</g, "&lt;");
}

function link(text: string, url: string | null | undefined): string {
  const code = `\`${text}\``;
  return url ? `[${code}](${url})` : code;
}

function details(summary: string, body: string[]): string[] {
  return ["<details>", `<summary>${summary}</summary>`, "", ...body, "", "</details>", ""];
}

/** The permanent count beside a tests ratio, linked to the page's list of them. */
function permanentNote(n: number): string {
  return n === 0 ? "" : ` ([${n} permanent](#permanently-skipped-tests))`;
}

function fileGap(f: FileRow): number {
  return f.methodsMissing + (f.testsTotal - f.testsMatched);
}

function tsUrl(f: FileRow, ref: string): string | null {
  return f.tsPath ? `${GITHUB_REPO}/blob/${ref}/${f.tsPath}` : null;
}

const UNCOVERED = { "not-enrolled": "not enrolled", "not-run": "not run" } as const;

/**
 * `value`, or why the gate has no figure when it is blank or 0. A summary
 * written before `coverage` shows `value` as it is.
 */
function covered(value: string, coverage: Coverage | undefined): string {
  const blank = value === DASH || value === "0";
  if (!blank || coverage === undefined || coverage.state === "enrolled") return value;
  return UNCOVERED[coverage.state];
}

function gateLines(entry: PackageSummary | undefined | null): string[] {
  const lines = ["### Parity gates", ""];
  if (!entry?.marks) return [...lines, DASH, ""];
  const { marks, params, predicates, coverage } = entry;
  const count = (n: number | null) => (n === null ? DASH : String(n));
  const pinned = coverage?.extraSurface.state === "enrolled" ? 0 : null;
  const ratio = (r: Ratio | null) => (r === null ? DASH : `${r.matched} of ${r.total}`);
  const rows: [string, string, CoveredGate][] = [
    ["Baselined missing calls", count(marks.callMismatchesExclude), "callMismatchesExclude"],
    ["Baselined call arguments", count(marks.callArgsBaseline), "callArgsBaseline"],
    ["Baselined ruby-compat calls", count(marks.rubyCompatBaseline), "rubyCompatBaseline"],
    ["Names Rails does not have", count(marks.extraSurfaceNovel ?? pinned), "extraSurface"],
    ["Extra names, moved ones included", count(marks.extraSurfaceTotal ?? pinned), "extraSurface"],
    ["Sends by a literal name", count(marks.sends), "sends"],
    ["Parameter names matched", ratio(params), "params"],
    ["Predicates matched", ratio(predicates), "predicates"],
  ];
  return [
    ...lines,
    "| Gate | Figure |",
    "| --- | ---: |",
    ...rows.map(([label, value, gate]) => `| ${label} | ${covered(value, coverage?.[gate])} |`),
    "",
  ];
}

function statsLines(
  data: ParityData,
  fig: PackageFigures | undefined,
  files: FileRow[] | null,
  coverage: PackageSummary["coverage"] | undefined,
) {
  const counterpart =
    fig?.railsCounterpart == null
      ? "none (TypeScript-only package)"
      : `\`${fig.railsCounterpart}\` ${fig.railsVersion ?? ""}`.trim();
  const ratio = (r: Ratio | null) =>
    r === null ? DASH : `${percent(r)} (${r.matched} of ${r.total})`;
  const ported = files === null ? DASH : String(files.filter((f) => f.tsFile !== null).length);
  const unported = files === null ? DASH : String(files.filter((f) => f.tsFile === null).length);
  return [
    "| Measure | Value |",
    "| --- | --- |",
    `| Rails counterpart | ${counterpart} |`,
    `| API methods matched | ${covered(ratio(fig?.api ?? null), coverage?.api)} |`,
    `| Rails tests matched | ${covered(ratio(fig?.tests ?? null), coverage?.tests)}${permanentNote(fig?.testsPermanent ?? 0)} |`,
    `| Ruby files ported | ${ported} |`,
    `| Ruby files unported | ${unported} |`,
    `| Measured at | ${shortSha(data.measuredAt)} |`,
    "",
  ];
}

function gapLines(files: FileRow[] | null, ref: string): string[] {
  const lines = ["### Gaps by file", ""];
  if (files === null) return [...lines, DASH, ""];
  const gaps = files.filter((f) => f.tsFile !== null && fileGap(f) > 0);
  if (gaps.length === 0) return [...lines, "No gaps recorded for this package.", ""];
  gaps.sort((a, b) => fileGap(b) - fileGap(a) || a.rubyFile.localeCompare(b.rubyFile));
  lines.push("Ported files with Rails methods or tests still missing, largest gap first.", "");
  const table = [
    "| Ruby file | TypeScript file | Methods missing | Tests matched |",
    "| --- | --- | ---: | ---: |",
    ...gaps.map(
      (f) =>
        `| ${link(f.rubyFile, f.rubyUrl)} | ${link(f.tsFile!, tsUrl(f, ref))} | ${f.methodsMissing} | ${
          f.testsTotal === 0
            ? DASH
            : `${f.testsMatched} / ${f.testsTotal}${permanentNote(f.testsPermanent ?? 0)}`
        } |`,
    ),
  ];
  if (gaps.length > 20) lines.push(...details(`All ${gaps.length} files`, table));
  else lines.push(...table, "");
  return lines;
}

function missingLines(files: FileRow[] | null): string[] {
  const lines = ["### Missing methods", ""];
  if (files === null) return [...lines, DASH, ""];
  const withNames = files
    .filter((f) => f.tsFile !== null && (f.missingMethods ?? []).length > 0)
    .sort((a, b) => b.missingMethods.length - a.missingMethods.length);
  if (withNames.length === 0) return [...lines, "None recorded for this package.", ""];
  lines.push(
    "The Rails methods `parity:api` finds no TypeScript counterpart for, by Ruby file.",
    "",
  );
  const blocks = withNames.flatMap((f) =>
    details(`<code>${escapeCell(f.rubyFile)}</code>: ${f.missingMethods.length} missing`, [
      f.missingMethods.map((m) => `\`${m}\``).join(", "),
    ]),
  );
  if (withNames.length > 20) lines.push(...details(`All ${withNames.length} files`, blocks));
  else lines.push(...blocks);
  return lines;
}

function unportedLines(files: FileRow[] | null): string[] {
  const lines = ["### Unported Ruby files", ""];
  if (files === null) return [...lines, DASH, ""];
  const unported = files
    .filter((f) => f.tsFile === null)
    .sort((a, b) => a.rubyFile.localeCompare(b.rubyFile));
  if (unported.length === 0)
    return [...lines, "Every compared Ruby file has a TypeScript file.", ""];
  const items = unported.map(
    (f) => `- ${link(f.rubyFile, f.rubyUrl)} (${f.methodsMatched + f.methodsMissing} methods)`,
  );
  if (items.length > 20) lines.push(...details(`All ${items.length} files`, items));
  else lines.push(...items, "");
  return lines;
}

function tagLines(entry: PackageSummary | undefined | null): string[] {
  const lines = ["### Deviation receipts", ""];
  if (!entry?.tags) return [...lines, DASH, ""];
  const rows = Object.entries(entry.tags).filter(
    ([, c]) => c.PERMANENT + c.CONVERGEABLE + c.none > 0,
  );
  if (rows.length === 0) return [...lines, "No receipt tags in this package.", ""];
  lines.push(
    "JSDoc receipt tags in the package's source, by the receipt each carries.",
    "",
    "| Tag | PERMANENT | CONVERGEABLE | none |",
    "| --- | ---: | ---: | ---: |",
    ...rows.map(([t, c]) => `| \`@${t}\` | ${c.PERMANENT} | ${c.CONVERGEABLE} | ${c.none} |`),
    "",
  );
  return lines;
}

function skipLines(data: ParityData, entry: PackageSummary | undefined | null): string[] {
  const lines = ["### Permanently skipped tests", ""];
  if (!entry) return [...lines, DASH, ""];
  const groups = Object.entries(entry.permanentSkips ?? {}).filter(([, t]) => t.length > 0);
  if (groups.length === 0) return [...lines, "None.", ""];
  const headings = new Map(
    (data.summary?.claudeSections ?? []).map((s) => [`${s.file}#${s.anchor}`, s.heading]),
  );
  for (const [key, tests] of groups) {
    const title =
      key === ""
        ? "No section cited"
        : escapeCell(headings.get(key) ?? key).replace(/`([^`]+)`/g, "<code>$1</code>");
    const items = tests.map((t) => {
      const url = `${GITHUB_REPO}/blob/${data.buildRef}/${t.file}#L${t.line}`;
      return `- [${escapeCell(t.testName ?? `${t.file}:${t.line}`)}](${url})`;
    });
    lines.push(...details(`${title} (${tests.length})`, items));
  }
  return lines;
}

/**
 * The markdown of a package's `/api/@blazetrails/<pkg>/README` page: TypeDoc's
 * page for the package, or a title and description where TypeDoc writes none,
 * with the package's facts after its title and its port status at the end.
 */
export function packagePage(data: ParityData, pkg: string, typedoc: string | null = null): string {
  const fig = data.packages.find((p) => p.name === pkg);
  const entry = data.summary?.packages.find((p) => p.name === pkg);
  const files = data.summary ? data.summary.files.filter((f) => f.package === pkg) : null;
  const title = `# @blazetrails/${pkg}`;
  let head: string;
  let body: string;
  const at = typedoc === null ? -1 : typedoc.search(new RegExp(`^${title}$`, "m"));
  if (typedoc !== null && at >= 0) {
    head = typedoc.slice(0, at + title.length);
    body = typedoc.slice(at + title.length).replace(/^\n+/, "");
  } else {
    const description = fig?.description ? `${fig.description}\n` : "";
    const crumb =
      typedoc === null
        ? null
        : new RegExp(`^\\[Documentation\\]\\(.*\\) / @blazetrails/${pkg}$`, "m").exec(typedoc);
    const split = crumb ? crumb.index + crumb[0].length : 0;
    head = `${typedoc?.slice(0, split) ?? ""}${crumb ? "\n\n" : ""}${title}`;
    body = `${description}\n${typedoc?.slice(split).replace(/^\n+/, "") ?? ""}`;
  }
  const lines = [head, "", ...statsLines(data, fig, files, entry?.coverage)];
  lines.push(
    ...npmDependencyLines(fig?.npmDependencies ?? []),
    `[packages/${pkg} on GitHub →](${GITHUB_REPO}/tree/${data.buildRef}/packages/${pkg})`,
    "",
    body,
    "## Port status",
    "",
    "::: v-pre",
    "",
    ...gapLines(files, data.buildRef),
    ...missingLines(files),
    ...unportedLines(files),
    ...gateLines(data.summary ? entry : null),
    ...tagLines(data.summary ? entry : null),
    ...skipLines(data, data.summary ? entry : null),
    ":::",
    "",
    "### Ratified deviations",
    "",
    "Each rule below is ratified in the repository's `CLAUDE.md` files. The first",
    "paragraph is quoted; the link opens the full section at this build's commit.",
    "",
  );
  const sections = data.summary ? sectionsFor(data.summary, pkg) : null;
  if (sections === null) lines.push(DASH, "");
  else if (sections.length === 0) lines.push("None recorded for this package.", "");
  if (sections !== null && sections.length > 0) lines.push("::: v-pre", "");
  for (const s of sections ?? []) {
    const url = `${GITHUB_REPO}/blob/${data.buildRef}/${s.file}#${s.anchor}`;
    lines.push(
      `#### ${s.heading}`,
      "",
      renderLede(s, data.buildRef),
      "",
      `[${s.file} →](${url})`,
      "",
    );
  }
  if (sections !== null && sections.length > 0) lines.push(":::", "");
  return lines.join("\n");
}

/** The port-status table that heads `/api/README`, one row per published package. */
export function portStatusTable(data: ParityData): string {
  return [
    "## Port status",
    "",
    `Measured by CI's \`parity:api\` and \`parity:test\` gates at commit ${shortSha(data.measuredAt)}; "—" means no measurement was available to this build.`,
    "",
    "| Package | Rails counterpart | API methods | Rails tests |",
    "| --- | --- | ---: | ---: |",
    ...data.packages.map(
      (p) =>
        `| [${p.name}](@blazetrails/${p.name}/README.md) | ${p.railsCounterpart ? `\`${p.railsCounterpart}\`` : DASH} | ${percent(p.api)} | ${percent(p.tests)} |`,
    ),
    "",
  ].join("\n");
}
