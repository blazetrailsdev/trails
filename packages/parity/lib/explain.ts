/**
 * `parity explain <gate> <package> <ts file> <name>`: a finding's Ruby and TS `file:line`,
 * whether the ratchet already holds it, and its gate's fix text. It reads the artifacts the last
 * comparison wrote and runs no gate. Given any other words it answers what `rails:find` does.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { ROOT_DIR, parityConfig } from "./root.js";
import { outputDir } from "./output-dir.js";
import { rubyFileToTs, rubyMethodToTsIgnoringSkip } from "./conventions.js";
import { locate, scopedOutputDir } from "./comparison.js";
import { lookup, mtimeMs, rubyPath } from "./rails-find.js";
import type { ApiManifest } from "./types.js";
import {
  GATED_PACKAGES as ARM_PACKAGES,
  MARK_GATE as ARM_MARK,
  GATED_TOKEN,
} from "./api-compare/arm-throw-mark.js";
import { registerDirOfKey, readPackageMarks } from "./api-compare/baseline-json.js";
import { loadLedgerScope, mixinHosts, withoutRemoved } from "./api-compare/bump-ledger.js";
import {
  callOf,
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
  TAGGED_ONLY_PACKAGES,
  type SurfaceMark,
} from "./api-compare/extra-surface-mark.js";
import { unreadableArtifactMessage } from "./api-compare/gate-regen.js";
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
import { ARITY_MARK_GATE, FIX as ARITY_FIX } from "./api-compare/lint-arity.js";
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
  | { in: "ledger" | "receipt" | "ungated" }
  | { in: "new"; mark?: number; current?: number };

interface Row {
  rubyName: string | null;
  tsName?: string;
  /** The file that declares it, where the finding's own only re-exports it. */
  tsDeclFile?: string;
  rubyFile?: string;
  rubyModule?: string;
  tsClass?: string;
  /** The package that defines it, where that is not the finding's own. */
  rubyPackage?: string;
  detail: string;
  state: State;
  /** Where this row's fix is not its gate's. */
  fix?: string;
}

interface Site {
  pkg: string;
  tsFile: string;
  artifact: <T>(name: string) => Promise<T>;
}

interface FindingGate {
  /** What the gate itself tells a new finding to do. */
  fix: string;
  /** What it gates. Its age is also that of the manifests it was compared from. */
  artifact: string;
  /** The packages the gate holds. A finding in another is reported by the comparison and fails nothing. */
  gated: readonly string[];
  rows: (site: Site) => Promise<Row[]>;
}

interface ArtifactRow extends Pick<Row, "rubyModule" | "tsClass" | "tsDeclFile"> {
  package: string;
  rubyFile: string;
  rubyName: string;
  tsName: string;
}

/** The mark holds a count, not rows: a row is held while the count is within it. */
export function markState(gate: string, pkg: string, mark: number, current: number): State {
  if (current > mark) return { in: "new", mark, current };
  const file = path.join(registerDirOfKey(pkg, parityConfig), `${gate}-mark.json`);
  return { in: "mark", file, mark, current };
}

const samePort = (site: Site, row: { package: string; rubyFile: string; tsFile?: string }) =>
  row.package === site.pkg && (row.tsFile ?? rubyFileToTs(row.rubyFile, site.pkg)) === site.tsFile;

/** A gate whose mark counts rows per file, on the `key` side. */
async function fileMarked<R extends ArtifactRow & { tsFile?: string }>(
  site: Site,
  gate: string,
  rows: R[],
  detail: (row: R) => string,
  key: "rubyFile" | "tsFile" = "rubyFile",
): Promise<Row[]> {
  const ledger = await loadLedgerScope();
  const marks = await readPackageMarks<PackageMark>(gate, parityConfig);
  const counted = rows.filter((r) => !ledger[key === "tsFile" ? "pair" : "signaturePair"](r));
  return rows
    .filter((row) => samePort(site, row))
    .map((row) => {
      const mark = marks[site.pkg]?.byFile[row[key]!] ?? 0;
      const current = counted.filter((r) => r.package === site.pkg && r[key] === row[key]).length;
      const held = counted.includes(row) && markState(gate, site.pkg, mark, current);
      return { ...row, detail: detail(row), state: held || { in: "ledger" as const } };
    });
}

/** A mark over what the port's signature lacks of the Ruby one. */
const signature = (
  fix: string,
  artifact: string,
  gate: string,
  detail: (row: ParamRow) => string,
  gated: readonly string[] = PARAM_PACKAGES,
): FindingGate => ({
  fix,
  artifact,
  gated,
  rows: async (site) => {
    const { mismatches } = await site.artifact<{ mismatches: ParamRow[] }>(artifact);
    return fileMarked(site, gate, mismatches, detail);
  },
});

interface CallPair extends ArtifactRow {
  missing?: string[];
  call?: string;
  class?: string;
  rubyArgs?: string[];
  tsArgs?: string[];
}

function finds(pair: CallPair, row: CallMismatchKey): boolean {
  if (pair.rubyName !== row.rubyName) return false;
  if (pair.missing !== undefined) return pair.missing.some((m) => callOf(m) === row.call);
  return pair.call === row.call && pair.rubyArgs?.join() === row.rubyArgs?.join();
}

/** A gate whose baseline holds one reasoned row per finding. */
async function baselined(
  site: Site,
  kind: RowKind,
  rows: CallMismatchKey[],
  { mismatches }: { mismatches: readonly { rubyName: string }[] },
  detail: (row: CallMismatchKey, pair?: CallPair) => string,
): Promise<Row[]> {
  const ledger = await loadLedgerScope();
  const held = rowsOfKind(await loadSplitBaseline(BASELINE_DIRS), kind);
  const reasons = new Map(held.map((e) => [shardKeyOf(e), e.reason]));
  const ported = (mismatches as CallPair[]).filter(
    (m) => samePort(site, m) && (m.class ?? "shape") === "shape",
  );
  const own = rows.filter((row) => row.package === site.pkg && row.tsFile === site.tsFile);
  const findings = new Map(own.map((row) => [shardKeyOf({ ...row, kind }), row]));
  return [...findings].flatMap(([key, row]) => {
    const reason = reasons.get(key);
    const state: State = ledger.ts(row)
      ? { in: "ledger" }
      : reason === undefined
        ? { in: "new" }
        : { in: "baseline", reason };
    const pairs = new Map(
      ported
        .filter((m) => finds(m, row))
        .map((m) => [[m.rubyFile, m.rubyModule, m.tsClass, m.tsName].join(), m]),
    );
    if (pairs.size === 0) return [{ rubyName: row.rubyName, detail: detail(row), state }];
    return [...pairs.values()].map((pair) => ({ ...pair, detail: detail(row, pair), state }));
  });
}

type ParamRow = ArtifactRow & {
  tsFile: string;
  rubyParam: string;
  tsParam: string;
  rubySig: string;
  tsSig: string;
};

/** The gates whose findings a mark or a baseline holds, by `parity:api:<name>`. */
export const FINDING_GATES: Readonly<Record<string, FindingGate>> = {
  calls: {
    fix: CALLS_FIX,
    gated: PACKAGES,
    artifact: "call-mismatches.json",
    rows: async (site) => {
      const artifact = await site.artifact<Artifact>("call-mismatches.json");
      const detail = (row: CallMismatchKey) => `omits ${row.call}`;
      return baselined(site, "calls", flattenArtifact(artifact), artifact, detail);
    },
  },
  "calls:args": {
    fix: ARGS_FIX,
    gated: PACKAGES,
    artifact: "call-arg-mismatches.json",
    rows: async (site) => {
      const artifact = await site.artifact<CallArgArtifact>("call-arg-mismatches.json");
      const detail = (row: CallMismatchKey, pair?: CallPair) =>
        `passes ${row.call} (${pair?.tsArgs}), not (${row.rubyArgs})`;
      const shape = await baselined(site, "args", gatedRows(artifact), artifact, detail);
      const naming = artifact.mismatches.filter(
        (m) => m.class === "naming" && m.package === site.pkg && m.tsFile === site.tsFile,
      );
      if (naming.length === 0) return shape;
      const gated = namingGatedPackages(await site.artifact("ar-closure.json"));
      const ledger = await loadLedgerScope();
      const typed = thisTypedFunctionsByPackage(await site.artifact("ts-api.json"));
      return [
        ...shape,
        ...naming.map((m): Row => {
          const alone = { ...artifact, mismatches: [m], staleNameTags: [] };
          const open = namingFindings(alone, typed, gated);
          const held: State = {
            in: ledger.pair(m) ? "ledger" : open.length > 0 ? "new" : "receipt",
          };
          return {
            ...m,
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
    artifact: "call-mismatches.json",
    rows: async (site) => {
      const artifact = await site.artifact<Artifact>("call-mismatches.json");
      const rows = reverseRows(artifact);
      const exports = new Map(rows.map((r) => [shardKeyOf(r), r.tsExport]));
      const detail = (r: CallMismatchKey) => `${r.call} → ${exports.get(shardKeyOf(r))}`;
      return baselined(site, "rubyCompat", rows, artifact, detail);
    },
  },
  params: signature(
    PARAMS_FIX,
    "param-name-mismatches.json",
    PARAM_MARK,
    (row) => `${row.rubyParam} is spelled ${row.tsParam}`,
  ),
  blocks: signature(
    BLOCKS_FIX,
    "block-param-mismatches.json",
    BLOCK_MARK_GATE,
    () => "takes no block",
  ),
  arity: signature(
    ARITY_FIX,
    "arity-mismatches.json",
    ARITY_MARK_GATE,
    (row) => `takes ${row.tsSig}, not ${row.rubySig}`,
    PACKAGES,
  ),
  "arms:throws": {
    fix: ARMS_FIX,
    artifact: "call-skeletons.json",
    gated: ARM_PACKAGES,
    rows: async (site) => {
      const { skeletons } = await site.artifact<SkeletonArtifact>("call-skeletons.json");
      const rows = skeletons
        .flatMap((s) => compareArms(s) ?? [])
        .filter((r) => r.missing.includes(GATED_TOKEN))
        .map((r) => ({ ...r, rubyModule: r.rubyOwner, tsClass: r.tsOwner }));
      return fileMarked(site, ARM_MARK, rows, () => "does not raise where Rails does", "tsFile");
    },
  },
  predicates: {
    fix: PREDICATES_FIX,
    artifact: "api-comparison.json",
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
    artifact: "api-comparison.json",
    gated: EXTRA_PACKAGES,
    rows: async ({ pkg, tsFile, artifact }) => {
      const ruby = await artifact<ApiManifest>("rails-api.json");
      const ts = await artifact<ApiManifest>("ts-api.json");
      const concernHooks = await loadConcernHooks(ruby, pkg);
      const options = { filterPkg: pkg, excludeGlobs: [], novelOnly: false, topN: 0 };
      const { packages } = buildReport(ruby, ts, { ...options, concernHooks });
      const ledger = await loadLedgerScope(undefined, ruby);
      const [report] = withoutRemoved(packages, ledger).packages;
      const mark = (await readPackageMarks<SurfaceMark>(EXTRA_MARK, parityConfig))[pkg];
      const total = markState(EXTRA_MARK, pkg, mark?.total ?? 0, report?.totalExtras ?? 0);
      const allowed = TAGGED_ONLY_PACKAGES.includes(pkg) ? 0 : (mark?.novel ?? 0);
      const novel = markState(EXTRA_MARK, pkg, allowed, report?.totalNovel ?? 0);
      return (report?.extraFiles ?? [])
        .filter((file) => file.tsFile === tsFile)
        .flatMap((file) => file.extras.map((extra) => ({ ...extra, own: file.rubyFile })))
        .map(({ name, kind, owners, own }) => ({
          rubyName: owners?.[0]?.rubyName.split(/::|[#.]/).at(-1) ?? null,
          rubyFile: owners?.[0]?.file,
          rubyPackage: owners?.[0]?.package,
          tsName: name,
          detail: kind === "novel" ? "Rails has no such name" : "Rails defines it in another file",
          state:
            ledger.removedTsName({ package: pkg, tsFile, tsName: name }) ||
            (own === null && ledger.removedTsFile({ package: pkg, tsFile }))
              ? { in: "ledger" }
              : kind === "novel" && total.in === "mark"
                ? novel
                : total,
        }));
    },
  },
};

/** `parity:api:params` and `params` are one gate, and `extra:gate` is `extra`. */
export const gateName = (name: string): string =>
  name.replace(/^(?:parity:)?(?:api:)?/, "").replace(/^extra:gate$/, "extra");

/** The method in the row's own file, of its class where that has one, else in a module the file mixes in. */
async function rubyLocations(site: Site, { rubyName, rubyFile, ...row }: Row): Promise<string[]> {
  const pkg = row.rubyPackage ?? site.pkg;
  const manifest = await site.artifact<ApiManifest>("rails-api.json");
  const { classes = {}, modules = {} } = manifest.packages[pkg] ?? {};
  const methods = [...Object.entries(classes), ...Object.entries(modules)]
    .flatMap(([fqn, o]) => [...o.instanceMethods, ...o.classMethods].map((m) => ({ ...m, fqn })))
    .filter((m) => m.name === rubyName && m.file !== undefined);
  const inFile = methods.filter((m) => m.file === rubyFile);
  const owner = row.rubyModule ?? row.tsClass ?? "";
  const owned = inFile.filter((m) => `::${m.fqn}`.endsWith(`::${owner}`));
  const hosts = mixinHosts(manifest);
  const mixed = methods.filter((m) => hosts.get(`${pkg} ${m.file}`)?.has(rubyFile ?? ""));
  const found = [owned, inFile, mixed].find((list) => list.length > 0) ?? [];
  const files = found.map((m) => rubyPath(pkg, { ...m, file: m.file! }));
  return [...new Set(files.map((at, i) => `${at}:${found[i].line}`))];
}

/** `dir` holds the comparison's artifacts. A `name` is a method's Ruby or TS spelling. */
export async function explainFinding([gate, pkg, file, name]: readonly string[], dir: string) {
  const { fix, gated, rows } = FINDING_GATES[gateName(gate)];
  const site: Site = {
    pkg,
    tsFile: file.replace(/^(?:packages\/[^/]+\/)?lib\//, ""),
    artifact: async (artifact) =>
      JSON.parse(await fs.readFile(path.join(dir, artifact), "utf8")) as never,
  };
  const ported = (row: Row) => rubyMethodToTsIgnoringSkip(row.rubyName ?? "") ?? [];
  return Promise.all(
    (await rows(site))
      .filter((row) => [row.rubyName, row.tsName, ...ported(row)].includes(name))
      .map(async (row) => {
        const tsName = row.tsName ?? name;
        const owner = row.tsClass ?? row.rubyModule?.split("::").at(-1);
        const at = await locate(`${row.tsDeclFile ?? site.tsFile} ${tsName}`, pkg, 0, owner);
        return {
          gate: gateName(gate),
          finding: row.detail,
          rubyName: row.rubyName,
          tsName,
          ruby: await rubyLocations(site, row),
          ts: at === null ? site.tsFile : at.file + (at.line > 0 ? `:${at.line}` : ""),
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
  if (state.in === "new")
    return `new${state.mark === undefined ? "" : `: the mark allows ${state.mark}, ${state.current} measured`}`;
  if (state.in === "ledger") return "in the bump ledger, which the gate skips";
  if (state.in === "receipt") return "receipted at its declaration";
  return "not gated: the gate does not hold this package";
}

/** The newer of `pkg`'s scoped comparison and the whole one, refused as its gates refuse it. */
async function artifactDir(pkg: string, artifact: string): Promise<string | null> {
  const dirs = [outputDir("api-compare"), path.join(scopedOutputDir(pkg), "api-compare")];
  const [whole, scoped] = await Promise.all(dirs.map((dir) => mtimeMs(dir, artifact)));
  const dir = (scoped ?? 0) > (whole ?? 0) ? dirs[1] : dirs[0];
  const rerun = `pnpm exec parity comparison --package ${pkg}`;
  const file = path.join(dir, artifact);
  const unreadable = await unreadableArtifactMessage("explain", file, process.env, rerun);
  if (unreadable !== null) console.error(unreadable);
  return unreadable === null ? dir : null;
}

export async function main(argv: string[], root = ROOT_DIR): Promise<number> {
  const json = argv.includes("--json");
  const words = argv.filter((arg) => !arg.startsWith("--"));
  const usage = `[--json] <${Object.keys(FINDING_GATES).join(" | ")}> <package> <ts file> <name>, or [--json] [--all] [--refresh] <test-name | method | constant | token>`;
  if (!words[2]?.endsWith(".ts")) return lookup(argv, { command: "parity explain", usage }, root);
  const gate = gateName(words[0]);
  if (words.length !== 4 || !Object.hasOwn(FINDING_GATES, gate)) {
    console.error(`usage: parity explain ${usage}`);
    return 2;
  }
  const pkg = parityConfig.packages.find((p) => p.name === words[1]);
  if (pkg === undefined) throw new Error(`explain: no package ${words[1]}`);
  const dir = await artifactDir(pkg.name, FINDING_GATES[gate].artifact);
  if (dir === null) return 1;
  const findings = await explainFinding(words, dir);
  if (json) console.log(JSON.stringify(findings, null, 2));
  else if (findings.length === 0)
    console.error(`${gate} has no finding for ${words[3]} in ${words[2]}`);
  else
    for (const f of findings)
      console.log(
        `${f.gate}: ${f.rubyName ?? f.tsName}: ${f.finding}\n` +
          `  Ruby   ${f.ruby.join(", ") || "none"}\n` +
          `  TS     ${f.ts}\n  state  ${renderState(f.state)}\n\n${f.fix}\n`,
      );
  return findings.length === 0 ? 1 : 0;
}
