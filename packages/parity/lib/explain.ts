/**
 * `parity explain <gate> <package> <ts file> <name>`: a finding's Ruby and TS
 * `file:line`, whether the ratchet already holds it, and its gate's fix text.
 * `parity explain <method or test name>`: what `rails:find` answers. It reads the
 * artifacts the last comparison wrote and runs no gate; `--json` prints either
 * answer as data.
 */
import * as fs from "fs/promises";
import { existsSync } from "fs";
import * as path from "path";
import { ROOT_DIR, parityConfig } from "./root.js";
import { outputDir } from "./output-dir.js";
import { packageRegisterDir } from "./config.js";
import { rubyFileToTs, rubyMethodToTsIgnoringSkip } from "./conventions.js";
import { locate, scopedOutputDir } from "./comparison.js";
import { LIB_BASE, lookup } from "./rails-find.js";
import type { ApiManifest } from "./types.js";
import { libEntryFilesManifest } from "./vendored.js";
import {
  GATED_PACKAGES as ARM_PACKAGES,
  MARK_GATE as ARM_MARK,
  GATED_TOKEN,
} from "./api-compare/arm-throw-mark.js";
import { registerDirOfKey, readPackageMarks } from "./api-compare/baseline-json.js";
import { loadLedgerScope } from "./api-compare/bump-ledger.js";
import {
  flattenArtifact,
  rowsOfKind,
  shardKeyOf,
  type Artifact,
  type CallMismatchKey,
  type RowKind,
} from "./api-compare/call-mismatch-baseline.js";
import { loadConcernHooks, buildReport } from "./api-compare/extra-surface.js";
import {
  GATED_PACKAGES as EXTRA_PACKAGES,
  MARK_GATE as EXTRA_MARK,
  type SurfaceMark,
} from "./api-compare/extra-surface-mark.js";
import { gatedRows, type CallArgArtifact } from "./api-compare/call-args-baseline.js";
import {
  FIX as ARGS_FIX,
  NAMING_FIX,
  namingFindings,
  namingGatedPackages,
} from "./api-compare/lint-call-args.js";
import { thisTypedFunctionsByPackage } from "./api-compare/report-call-args.js";
import { PACKAGES } from "./api-compare/config.js";
import { FIX as ARMS_FIX } from "./api-compare/lint-arm-throws.js";
import { BLOCK_MARK_GATE, FIX as BLOCKS_FIX } from "./api-compare/lint-block-params.js";
import {
  BASELINE_DIRS,
  FIX as CALLS_FIX,
  loadSplitBaseline,
} from "./api-compare/lint-call-mismatches.js";
import { FIX as EXTRA_FIX } from "./api-compare/lint-extra-surface-ratchet.js";
import { FIX as PARAMS_FIX } from "./api-compare/lint-param-names.js";
import { FIX as PREDICATES_FIX, PREDICATE_MARK_GATE } from "./api-compare/lint-predicate-kinds.js";
import {
  ENROLLED_PACKAGES as RUBY_COMPAT_PACKAGES,
  FIX as RUBY_COMPAT_FIX,
} from "./api-compare/lint-ruby-compat-calls.js";
import {
  GATED_PACKAGES as PARAM_PACKAGES,
  MARK_GATE as PARAM_MARK,
  type PackageMark,
} from "./api-compare/param-name-mark.js";
import { compareArms, type SkeletonArtifact } from "./api-compare/report-arms.js";
import { reverseRows } from "./api-compare/report-ruby-compat.js";

export const description = "locate a gate's finding, or a method or test name, in Rails and here";

type State =
  | { in: "baseline"; reason: string }
  | { in: "mark"; file: string; mark: number; current: number }
  | { in: "ledger" }
  | { in: "receipt" }
  | { in: "ungated" }
  | { in: "new"; mark?: number; current?: number };

interface Row {
  rubyName: string | null;
  tsName?: string;
  rubyFile?: string;
  /** The package that defines it, where that is not the finding's own. */
  rubyPackage?: string;
  detail: string;
  state: State;
  /** Where this row's fix is not its gate's. */
  fix?: string;
}

interface Finding extends Omit<Row, "rubyFile" | "rubyPackage" | "detail"> {
  gate: string;
  finding: string;
  ruby: string[];
  ts: string;
  fix: string;
}

interface Site {
  pkg: string;
  tsFile: string;
  artifact: <T>(name: string) => Promise<T>;
}

interface FindingGate {
  fix: string;
  /** The packages the gate holds. A finding in another is reported by the comparison and fails nothing. */
  gated: readonly string[];
  rows: (site: Site) => Promise<Row[]>;
}

interface ArtifactRow {
  package: string;
  rubyFile: string;
  rubyName: string;
  tsName: string;
}

type Ledger = Awaited<ReturnType<typeof loadLedgerScope>>;

/** The mark holds a count, not rows: a row is held while the count is within it. */
export function markState(gate: string, pkg: string, mark: number, current: number): State {
  if (current > mark) return { in: "new", mark, current };
  const file = path.join(registerDirOfKey(pkg, parityConfig), `${gate}-mark.json`);
  return { in: "mark", file, mark, current };
}

const samePort = (site: Site, row: { package: string; rubyFile: string; tsFile?: string }) =>
  row.package === site.pkg && (row.tsFile ?? rubyFileToTs(row.rubyFile, site.pkg)) === site.tsFile;

/** A gate whose mark counts rows per file: `key` is the side it names files on. */
async function fileMarked<R extends ArtifactRow & { tsFile?: string }>(
  site: Site,
  gate: string,
  rows: R[],
  detail: (row: R) => string,
  inLedger: (ledger: Ledger, row: R) => boolean,
  key: "rubyFile" | "tsFile" = "rubyFile",
): Promise<Row[]> {
  const ledger = await loadLedgerScope();
  const marks = await readPackageMarks<PackageMark>(gate, parityConfig);
  const counted = rows.filter((r) => !inLedger(ledger, r));
  return rows
    .filter((row) => samePort(site, row))
    .map((row) => {
      const mark = marks[site.pkg]?.byFile[row[key]!] ?? 0;
      const current = counted.filter((r) => r.package === site.pkg && r[key] === row[key]).length;
      return {
        rubyName: row.rubyName,
        tsName: row.tsName,
        rubyFile: row.rubyFile,
        detail: detail(row),
        state: counted.includes(row) ? markState(gate, site.pkg, mark, current) : { in: "ledger" },
      };
    });
}

/** A gate whose baseline holds one reasoned row per finding. */
async function baselined(
  site: Site,
  kind: RowKind,
  rows: CallMismatchKey[],
  detail: (row: CallMismatchKey) => string,
): Promise<Row[]> {
  const ledger = await loadLedgerScope();
  const held = rowsOfKind(await loadSplitBaseline(BASELINE_DIRS), kind);
  const reasons = new Map(held.map((e) => [shardKeyOf(e), e.reason]));
  return rows
    .filter((row) => row.package === site.pkg && row.tsFile === site.tsFile)
    .map((row) => {
      const reason = reasons.get(shardKeyOf({ ...row, kind }));
      const state: State = ledger.ts(row)
        ? { in: "ledger" }
        : reason === undefined
          ? { in: "new" }
          : { in: "baseline", reason };
      return { rubyName: row.rubyName, detail: detail(row), state };
    });
}

const PARAM = "param-name-mismatches.json";
const BLOCK = "block-param-mismatches.json";
type ParamRow = ArtifactRow & { tsFile: string; rubyParam: string; tsParam: string };

/** The gates whose findings a mark or a baseline holds, by `parity:api:<name>`. */
export const FINDING_GATES: Readonly<Record<string, FindingGate>> = {
  calls: {
    fix: CALLS_FIX,
    gated: PACKAGES,
    rows: async (site) =>
      baselined(
        site,
        "calls",
        flattenArtifact(await site.artifact<Artifact>("call-mismatches.json")),
        (row) => `omits ${row.call}`,
      ),
  },
  "calls:args": {
    fix: ARGS_FIX,
    gated: PACKAGES,
    rows: async (site) => {
      const artifact = await site.artifact<CallArgArtifact>("call-arg-mismatches.json");
      const passed = new Map(
        artifact.mismatches.map((m) => [shardKeyOf({ ...m, kind: "args" }), m.tsArgs.join()]),
      );
      const shape = await baselined(
        site,
        "args",
        gatedRows(artifact),
        (row) => `passes ${row.call} (${passed.get(shardKeyOf(row))}), not (${row.rubyArgs})`,
      );
      const naming = artifact.mismatches.filter(
        (m) => m.class === "naming" && m.package === site.pkg && m.tsFile === site.tsFile,
      );
      if (naming.length === 0) return shape;
      const gated = namingGatedPackages(await site.artifact("ar-closure.json"));
      const typed = thisTypedFunctionsByPackage(await site.artifact("ts-api.json"));
      return [
        ...shape,
        ...naming.map((m): Row => {
          const open = namingFindings(
            { ...artifact, mismatches: [m], staleNameTags: [] },
            typed,
            gated,
          );
          const held: State = open.length > 0 ? { in: "new" } : { in: "receipt" };
          return {
            rubyName: m.rubyName,
            tsName: m.tsName,
            detail: `passes ${m.call} (${m.tsArgs}), which Rails names (${m.rubyArgs})`,
            state: gated.includes(m.package) ? held : { in: "ungated" },
            fix: NAMING_FIX,
          };
        }),
      ];
    },
  },
  "calls:ruby-compat": {
    fix: RUBY_COMPAT_FIX,
    gated: RUBY_COMPAT_PACKAGES,
    rows: async (site) => {
      const rows = reverseRows(await site.artifact<Artifact>("call-mismatches.json"));
      const exports = new Map(rows.map((r) => [shardKeyOf(r), r.tsExport]));
      const detail = (r: CallMismatchKey) => `${r.call} → ${exports.get(shardKeyOf(r))}`;
      return baselined(site, "rubyCompat", rows, detail);
    },
  },
  params: {
    fix: PARAMS_FIX,
    gated: PARAM_PACKAGES,
    rows: async (site) =>
      fileMarked(
        site,
        PARAM_MARK,
        (await site.artifact<{ mismatches: ParamRow[] }>(PARAM)).mismatches,
        (row) => `${row.rubyParam} is spelled ${row.tsParam}`,
        (ledger, row) => ledger.signaturePair(row),
      ),
  },
  blocks: {
    fix: BLOCKS_FIX,
    gated: PARAM_PACKAGES,
    rows: async (site) =>
      fileMarked(
        site,
        BLOCK_MARK_GATE,
        (await site.artifact<{ mismatches: ArtifactRow[] }>(BLOCK)).mismatches,
        () => "takes no block",
        (ledger, row) => ledger.signaturePair(row),
      ),
  },
  "arms:throws": {
    fix: ARMS_FIX,
    gated: ARM_PACKAGES,
    rows: async (site) => {
      const { skeletons } = await site.artifact<SkeletonArtifact>("call-skeletons.json");
      const rows = skeletons
        .flatMap((s) => compareArms(s) ?? [])
        .filter((r) => r.missing.includes(GATED_TOKEN));
      const detail = () => "does not raise where Rails does";
      return fileMarked(site, ARM_MARK, rows, detail, (ledger, row) => ledger.pair(row), "tsFile");
    },
  },
  predicates: {
    fix: PREDICATES_FIX,
    gated: PACKAGES,
    rows: async (site) => {
      const { results } = await site.artifact<{
        results: { package: string; predicateKindMismatches: Omit<ArtifactRow, "package">[] }[];
      }>("api-comparison.json");
      const rows = results.find((r) => r.package === site.pkg)?.predicateKindMismatches ?? [];
      const marks = await readPackageMarks<number>(PREDICATE_MARK_GATE, parityConfig);
      const state = markState(PREDICATE_MARK_GATE, site.pkg, marks[site.pkg] ?? 0, rows.length);
      return rows
        .filter((row) => samePort(site, { package: site.pkg, ...row }))
        .map((row) => ({ ...row, detail: `answered by ${row.tsName}`, state }));
    },
  },
  extra: {
    fix: EXTRA_FIX,
    gated: EXTRA_PACKAGES,
    rows: async (site) => {
      const ruby = await site.artifact<ApiManifest>("rails-api.json");
      const ts = await site.artifact<ApiManifest>("ts-api.json");
      const { pkg } = site;
      const [report] = buildReport(ruby, ts, {
        filterPkg: pkg,
        excludeGlobs: [],
        novelOnly: false,
        topN: 0,
        concernHooks: await loadConcernHooks(ruby, pkg),
      }).packages;
      const mark = (await readPackageMarks<SurfaceMark>(EXTRA_MARK, parityConfig))[pkg];
      const total = markState(EXTRA_MARK, pkg, mark?.total ?? 0, report?.totalExtras ?? 0);
      const novel = markState(EXTRA_MARK, pkg, mark?.novel ?? 0, report?.totalNovel ?? 0);
      return (report?.extraFiles ?? [])
        .filter((file) => file.tsFile === site.tsFile)
        .flatMap((file) => file.extras)
        .map(({ name, kind, owners }) => ({
          rubyName: owners?.[0]?.rubyName.split(/::|[#.]/).at(-1) ?? null,
          rubyFile: owners?.[0]?.file,
          rubyPackage: owners?.[0]?.package,
          tsName: name,
          detail: kind === "novel" ? "Rails has no such name" : "Rails defines it in another file",
          state: kind === "novel" && total.in === "mark" ? novel : total,
        }));
    },
  },
};

/** `parity:api:calls`, `api:calls` and `calls` are one gate, and `extra:gate` is `extra`. */
export const gateName = (name: string): string =>
  name.replace(/^(?:parity:)?(?:api:)?/, "").replace(/^extra:gate$/, "extra");

/** A gem's entry file sits beside the lib directory every other file is relative to. */
function rubyPath(pkg: string, file: string): string {
  const entry = libEntryFilesManifest()[pkg];
  const own = path.posix.join(LIB_BASE[pkg], file);
  if (entry === undefined || path.basename(entry) !== file) return own;
  return existsSync(path.join(ROOT_DIR, own)) ? own : path.relative(ROOT_DIR, entry);
}

async function rubyLocations(site: Site, row: Row): Promise<string[]> {
  const pkg = row.rubyPackage ?? site.pkg;
  const info = (await site.artifact<ApiManifest>("rails-api.json")).packages[pkg];
  if (info === undefined || row.rubyName === null) return [];
  const methods = [...Object.values(info.classes), ...Object.values(info.modules)]
    .flatMap((owner) => [...owner.instanceMethods, ...owner.classMethods])
    .filter((m) => m.name === row.rubyName && m.file !== undefined);
  const own = methods.filter((m) =>
    row.rubyFile === undefined
      ? rubyFileToTs(m.file!, pkg) === site.tsFile
      : m.file === row.rubyFile,
  );
  const found = own.length > 0 ? own : methods;
  return [...new Set(found.map((m) => `${rubyPath(pkg, m.file!)}:${m.line}`))];
}

/** `dir` holds the comparison's artifacts. A `name` is a method's Ruby or TS spelling. */
export async function explainFinding(
  [gate, pkg, file, name]: readonly string[],
  dir: string,
): Promise<Finding[]> {
  const { fix, gated, rows } = FINDING_GATES[gateName(gate)];
  const site: Site = {
    pkg,
    tsFile: file.replace(/^(?:packages\/[^/]+\/)?lib\//, ""),
    artifact: async (artifact) =>
      JSON.parse(await fs.readFile(path.join(dir, artifact), "utf8")) as never,
  };
  const named = (row: Row) => [
    row.rubyName,
    row.tsName,
    ...(rubyMethodToTsIgnoringSkip(row.rubyName ?? "") ?? []),
  ];
  return Promise.all(
    (await rows(site))
      .filter((row) => named(row).includes(name))
      .map(async (row) => {
        const tsName = row.tsName ?? named(row)[2] ?? name;
        const at = await locate(`${site.tsFile} ${tsName}`, pkg);
        return {
          gate: gateName(gate),
          finding: row.detail,
          rubyName: row.rubyName,
          tsName,
          ruby: await rubyLocations(site, row),
          ts: at === null ? site.tsFile : `${at.file}:${at.line}`,
          state: gated.includes(pkg) ? row.state : ({ in: "ungated" } as const),
          fix: (row.fix ?? fix).trim(),
        };
      }),
  );
}

export function renderState(state: State): string {
  if (state.in === "baseline") return `in a baseline row: ${state.reason}`;
  if (state.in === "mark")
    return `in a mark: ${state.file} allows ${state.mark}, ${state.current} measured`;
  if (state.in === "ledger") return "in the bump ledger, which the gate skips";
  if (state.in === "receipt") return "receipted at its declaration";
  if (state.in === "ungated") return "not gated: the gate does not hold this package";
  return `new${state.mark === undefined ? "" : `: the mark allows ${state.mark}, ${state.current} measured`}`;
}

/** The newer of `pkg`'s scoped comparison and the whole one. */
async function artifactDir(pkg: string): Promise<string> {
  const dirs = [outputDir("api-compare"), path.join(scopedOutputDir(pkg), "api-compare")];
  const written = await Promise.all(
    dirs.map((dir) =>
      fs.stat(path.join(dir, "api-comparison.json")).then(
        (stat) => stat.mtimeMs,
        () => 0,
      ),
    ),
  );
  if (Math.max(...written) === 0)
    throw new Error(`explain: no comparison to read; run \`parity comparison --package ${pkg}\``);
  return written[1] > written[0] ? dirs[1] : dirs[0];
}

export async function main(argv: string[]): Promise<number> {
  const json = argv.includes("--json");
  const words = argv.filter((arg) => !arg.startsWith("--"));
  if (words.length !== 4 || !Object.hasOwn(FINDING_GATES, gateName(words[0])))
    return lookup(argv, {
      command: "parity explain",
      usage: `[--json] <${Object.keys(FINDING_GATES).join(" | ")}> <package> <ts file> <name>, or [--json] [--all] [--refresh] <test-name | method | constant | token>`,
    });
  const pkg = parityConfig.packages.find((p) => p.name === words[1]);
  if (pkg === undefined) throw new Error(`explain: no package ${words[1]}`);
  const findings = await explainFinding(words, await artifactDir(pkg.name));
  if (json) console.log(JSON.stringify(findings, null, 2));
  else if (findings.length === 0)
    console.error(
      `${gateName(words[0])} has no finding for ${words[3]} in ${words[2]} (${packageRegisterDir(pkg)})`,
    );
  else
    for (const f of findings)
      console.log(
        `${f.gate}: ${f.rubyName ?? f.tsName}: ${f.finding}\n` +
          `  Ruby   ${f.ruby.join(", ") || "none"}\n` +
          `  TS     ${f.ts}\n  state  ${renderState(f.state)}\n\n${f.fix}\n`,
      );
  return findings.length === 0 ? 1 : 0;
}
