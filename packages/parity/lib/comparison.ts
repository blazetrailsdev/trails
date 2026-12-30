/**
 * `parity comparison`: the comparison gate stack, over every package of the
 * repository or, with `--package <name>`, scoped to one.
 *
 * {@link GATES} is the stack. `test/comparison.test.ts` holds it to trails'
 * `rails-comparison` job; `rails-comparison-scoped` runs this command. The options are in
 * README § "The whole stack in one command"; `--no-repo-wide` leaves out a scoped
 * stack's gates that read the whole repository. With several `--package`, each has its
 * stack in turn, and a gate that is `repoWide` or `perRun` runs once after them.
 */
import { spawn, type StdioOptions } from "child_process";
import { existsSync } from "fs";
import { mkdir, open, readFile, readdir, rm, writeFile } from "fs/promises";
import { availableParallelism } from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import { extractionCacheEnv } from "./extraction-cache.js";
import { gateWorker } from "./gate-worker.js";
import { gateFailures, type GateFailure } from "./changed-summary.js";
import { configOutputDir, isTrails, libPathsFromConfig, packageRegisterDir } from "./config.js";
import { rubyFileToTs, rubyMethodToTsIgnoringSkip } from "./conventions.js";
import { outputDir } from "./output-dir.js";
import { ROOT_DIR, parityConfig } from "./root.js";
import { ensureMeasurableBuild } from "./api-compare/build-freshness.js";
import { packageSrcDir, siblingUnits } from "./api-compare/config.js";
import { PARITY_BIN } from "./api-compare/gate-regen.js";
import { scopesOf } from "./api-compare/scope.js";
import { runFetch } from "./vendor-fetch.js";
import {
  SOURCES,
  VENDOR_DIR,
  libEntryFilesManifest,
  libExtraPathsManifest,
  testExtraPathsManifest,
  testPathsManifest,
} from "./vendored.js";

export const description = "run the comparison gate stack, or one package's (--package, --only)";

const LIB = import.meta.dirname;

/**
 * One gate. A run is a module under `lib/` or a `parity` command, and its
 * arguments; `[pkg]` is `--package <name>` in a scoped stack and nothing in a
 * whole one, and `<src>` the scoped package's source directory. A `trails` gate
 * reads files only trails has; an `always` one runs whatever failed before it.
 */
export interface Gate {
  id: string;
  after: readonly string[];
  runs: readonly string[];
  in?: "whole" | "scoped";
  trails?: true;
  /** A scoped-stack gate that reads the whole repository whatever the package. */
  repoWide?: true;
  perRun?: true;
  always?: true;
  /** Run by {@link gateWorker}: a small gate, whose `main` answers its exit code. */
  inProcess?: true;
  packages?: readonly string[];
}

const AUDITED = ["activerecord", "activemodel"];
const POST_COMPARE = "api-compare/post-compare-gates.ts";
const COMPARE = "api-compare/compare.ts [pkg]";
const AUDIT = "api-compare/receipt-audit.ts --gate";
const PRIVATES = "api-compare/build-rails-privates-manifest.ts";
const TS_TESTS = "test-compare/extract-ts-tests.ts [pkg]";
const TEST_COMPARE = "test-compare/compare.ts";

export const gate = (id: string, after: string, runs: string | string[], as?: Partial<Gate>) => ({
  id,
  after: after.split(" ").filter((dep) => dep !== ""),
  runs: [runs].flat(),
  ...as,
});

const WHOLE = { in: "whole" } as const;
const SCOPED = { in: "scoped" } as const;
const TRAILS_WHOLE = { in: "whole", trails: true } as const;
const SMALL = { inProcess: true } as const;
const JSDOC_CONFIG = "--config packages/parity/eslint/rails-private-jsdoc.config.mjs";
const SCOPED_POST_COMPARE =
  "extra-surface.ts lint-call-args.ts lint-extra-surface-ratchet.ts " +
  "report-void-returns.ts lint-unexported.ts lint-inlined-from.ts";

/** In dependency order: a gate is listed after every gate it is `after`. */
export const GATES: readonly Gate[] = [
  gate("ts-api", "", "api-compare/extract-ts-api.ts [pkg]"),
  gate("ruby-api", "", "api-compare/extract-ruby-api.rb"),
  gate("ruby-tests", "", "test-compare/extract-ruby-tests.rb"),
  gate("compare", "ts-api ruby-api", [COMPARE, `${COMPARE} --privates`, `${COMPARE} --calls`]),
  gate("body-pins", "compare", "api-compare/lint-body-pins.ts [pkg]", SMALL),
  gate("bump-ledger", "compare", "api-compare/lint-bump-ledger.ts", WHOLE),
  gate("post-compare", "compare", POST_COMPARE, WHOLE),
  gate("post-compare", "compare", `${POST_COMPARE} [pkg] ${SCOPED_POST_COMPARE}`, SCOPED),
  gate("call-mismatches", "compare", "api-compare/lint-call-mismatches.ts --no-regen [pkg]", SMALL),
  gate(
    "receipts",
    "compare",
    AUDITED.map((pkg) => `${AUDIT} --package ${pkg}`),
    TRAILS_WHOLE,
  ),
  gate("receipts", "compare", `${AUDIT} [pkg]`, { in: "scoped", packages: AUDITED }),
  gate("ruby-compat", "compare", "api-compare/lint-ruby-compat-calls.ts --no-regen [pkg]", SMALL),
  gate("arms-report", "compare", "api-compare/report-arms.ts --report [pkg=]", SMALL),
  gate("arm-throws", "compare", "api-compare/lint-arm-throws.ts [pkg]", SMALL),
  gate("raise-messages", "compare", "api-compare/lint-raise-messages.ts [pkg]", SMALL),
  gate("params", "compare", "api-compare/lint-param-names.ts [pkg]", SMALL),
  gate("blocks", "compare", "api-compare/lint-block-params.ts [pkg]", SMALL),
  gate("arity", "compare", "api-compare/lint-arity.ts [pkg]", SMALL),
  gate("predicates", "compare", "api-compare/lint-predicate-kinds.ts [pkg]", SMALL),
  gate("parents", "compare", "api-compare/lint-ambiguous-parents.ts [pkg]", SMALL),
  gate("dead-ports", "ts-api ruby-api", "api-compare/lint-dead-ports.ts [pkg]", { perRun: true }),
  gate("visibility", "ts-api ruby-api", "api-compare/lint-visibility.ts [pkg]", SMALL),
  gate("class-paths", "compare", "api-compare/class-paths.ts --check [pkg]"),
  gate("deprecated", "", `${PRIVATES} --check-deprecated`, TRAILS_WHOLE),
  gate("privates-manifest", "ruby-api deprecated", `${PRIVATES} [pkg]`),
  gate(
    "rails-private",
    "privates-manifest",
    `eslint-cache.ts rails-private -- --no-inline-config ${JSDOC_CONFIG} packages`,
    TRAILS_WHOLE,
  ),
  gate(
    "rails-private",
    "privates-manifest",
    `eslint --no-inline-config --no-error-on-unmatched-pattern ${JSDOC_CONFIG} <src>`,
    { in: "scoped", trails: true },
  ),
  gate("detached-jsdoc", "", "api-compare/lint-detached-jsdoc-tags.ts [pkg]"),
  gate("dep-lint", "ruby-api", "api-compare/lint-deps.ts", TRAILS_WHOLE),
  gate("test-compare", "ruby-tests", [TS_TESTS, `${TEST_COMPARE} --gates --check`], WHOLE),
  gate("test-compare", "ruby-tests", [TS_TESTS, `${TEST_COMPARE} --gates [pkg]`], SCOPED),
  gate("assertions", "test-compare", "test-compare/lint-assertion-mismatches.ts --no-regen [pkg]"),
  gate("test-ratchet", "compare test-compare", "parity:test:ratchet --package <ratcheted>", WHOLE),
  gate("closure", "ruby-tests", "test-compare/closure-cli.ts --check", TRAILS_WHOLE),
  gate("reasons", "", "api-compare/lint-missing-rails-call-reasons.ts", { repoWide: true }),
  gate("legacy", "", "lint-legacy-script-names.ts", { trails: true, repoWide: true }),
  gate("conventions-doc", "", "conventions-doc.ts --check", TRAILS_WHOLE),
  gate("packages", "compare test-compare", "parity:packages", { in: "whole", always: true }),
];

interface Selection {
  pkg: string | null;
  only?: string;
  repoWide?: boolean;
  trails?: boolean;
}

/** The gates `selection` runs, each `after` narrowed to the gates beside it. */
export function selectGates(selection: Selection): Gate[] {
  const { pkg, only, repoWide = true, trails = isTrails(ROOT_DIR) } = selection;
  const tested = pkg === null || Object.hasOwn(testPathsManifest(), pkg);
  let gates = GATES.filter(
    (g) =>
      g.in !== (pkg === null ? "scoped" : "whole") &&
      (trails || g.trails === undefined) &&
      (repoWide || g.repoWide === undefined) &&
      (pkg === null || g.packages === undefined || g.packages.includes(pkg)) &&
      (tested || !["ruby-tests", "test-compare", "assertions"].includes(g.id)) &&
      (g.id !== "test-ratchet" || ratcheted().length > 0),
  );
  if (only !== undefined) {
    const [id, script] = only.split("/");
    const names = gates.map((g) => g.id);
    if (!names.includes(id))
      throw new Error(`parity comparison: no gate ${id}; one of ${names.join(", ")}`);
    if (script !== undefined && id !== "post-compare")
      throw new Error(`parity comparison: ${id} has no scripts to name; got ${only}`);
    const kept = new Set([id]);
    for (const gate of [...gates].reverse())
      if (kept.has(gate.id)) for (const dep of gate.after) kept.add(dep);
    gates = gates.filter((g) => kept.has(g.id));
    const runs = [`${POST_COMPARE} [pkg] ${script}`];
    if (script !== undefined) gates = gates.map((g) => (g.id === id ? { ...g, runs } : g));
  }
  return narrowed(gates);
}

function narrowed(gates: readonly Gate[]): Gate[] {
  const ids = new Set(gates.map((g) => g.id));
  return gates.map((g) => ({ ...g, after: g.after.filter((dep) => ids.has(dep)) }));
}

/** The stacks of a run of `pkgs`: one each, then the gates that run once for all of them. */
export function stacksOf(
  pkgs: readonly string[],
  selection: Omit<Selection, "pkg">,
): { pkgs: readonly string[]; gates: Gate[] }[] {
  const once = (g: Gate) => g.repoWide === true || g.perRun === true;
  if (pkgs.length < 2)
    return [{ pkgs, gates: selectGates({ ...selection, pkg: pkgs[0] ?? null }) }];
  const own = pkgs.map((pkg) => ({
    pkgs: [pkg],
    gates: narrowed(selectGates({ ...selection, pkg }).filter((g) => !once(g))),
  }));
  const named = pkgs.map((pkg) => `--package ${pkg}`).join(" ");
  const shared = selectGates({ ...selection, pkg: pkgs[0] })
    .filter(once)
    .map((g) => ({ ...g, runs: g.runs.map((run) => run.replace("[pkg]", named)) }));
  return [...own, { pkgs, gates: narrowed(shared) }];
}

const ratcheted = () =>
  parityConfig.packages.filter((p) =>
    existsSync(path.join(ROOT_DIR, packageRegisterDir(p), "parity-ratchet.json")),
  );

interface Command {
  cmd: string;
  args: string[];
  env?: Record<string, string>;
}

function rubyCommand(script: string, pkg: string | null, closure: readonly string[]): Command {
  const own = (table: Record<string, unknown>, keys: readonly (string | null)[] = [pkg]) => {
    const rows = Object.entries(table).filter(([key]) => pkg === null || keys.includes(key));
    return JSON.stringify(Object.fromEntries(rows));
  };
  return {
    cmd: "ruby",
    args: [path.join(LIB, script)],
    env: {
      LIB_PATHS_JSON: own(libPathsFromConfig(parityConfig, ROOT_DIR), [pkg, ...closure]),
      LIB_ENTRY_FILES_JSON: own(libEntryFilesManifest(), [pkg, ...closure]),
      LIB_EXTRA_PATHS_JSON: JSON.stringify(libExtraPathsManifest()),
      TEST_PATHS_JSON: own(testPathsManifest()),
      TEST_EXTRA_PATHS_JSON: own(testExtraPathsManifest()),
      API_COMPARE_OUTPUT_DIR: outputDir("api-compare"),
      TEST_COMPARE_OUTPUT_DIR: outputDir("test-compare"),
      PARITY_CONFIG_PATH: path.join(ROOT_DIR, "parity.config.ts"),
      VENDOR_ROOT: VENDOR_DIR,
      API_COMPARE_FORCE: "1",
      ...(SOURCES.length > 0 && { LOCKFILE_PATH: path.join(VENDOR_DIR, "sources.lock.json") }),
    },
  };
}

/** The per-package cache entries each Ruby extractor of a run reads, by script. */
export async function extractionCaches(): Promise<Record<string, Record<string, string>>> {
  return {
    "api-compare/extract-ruby-api.rb": await extractionCacheEnv("rails-api", {
      dirs: libPathsFromConfig(parityConfig, ROOT_DIR),
      entryFiles: libEntryFilesManifest(),
      extraPaths: libExtraPathsManifest(),
    }),
    "test-compare/extract-ruby-tests.rb": await extractionCacheEnv("rails-tests", {
      dirs: testPathsManifest(),
      extraPaths: testExtraPathsManifest(),
    }),
  };
}

/** The process each run of `gate` is. A whole Ruby API manifest comes through its shared cache. */
export function commandsOf(
  gate: Gate,
  pkg: string | null,
  closure: readonly string[],
  caches: Readonly<Record<string, Record<string, string>>> = {},
): Command[] {
  const whole = pkg === null || siblingUnits(pkg).length > 0;
  const node = (...args: string[]): Command => ({ cmd: "node", args });
  return gate.runs.flatMap((run) => {
    if (run === "api-compare/extract-ruby-api.rb" && whole)
      return node(PARITY_BIN, "api:ruby-extract");
    if (run.includes("<ratcheted>"))
      return ratcheted().map((p) => node(PARITY_BIN, "test:ratchet", "--package", p.name));
    const [program, ...args] = run
      .replace("[pkg=]", pkg === null ? "" : `--package=${pkg}`)
      .replace("[pkg]", pkg === null ? "" : `--package ${pkg}`)
      .split(" ")
      .filter((word) => word !== "")
      .map((word) => (word === "<src>" ? path.relative(ROOT_DIR, packageSrcDir(pkg!)) : word));
    if (program.endsWith(".rb")) {
      const command = rubyCommand(program, pkg, closure);
      return { ...command, env: { ...command.env, ...caches[program] } };
    }
    if (program === "eslint") return { cmd: "pnpm", args: ["exec", "eslint", ...args] };
    if (!program.endsWith(".ts")) return node(PARITY_BIN, program, ...args);
    return node("--import", import.meta.resolve("tsx"), path.join(LIB, program), ...args);
  });
}

async function matchesUnder(dir: string, extension: string, res: RegExp[]): Promise<Set<string>[]> {
  const found = res.map(() => new Set<string>());
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith(extension)) continue;
    const text = await readFile(path.join(e.parentPath, e.name), "utf8");
    res.forEach((re, i) => {
      for (const m of text.matchAll(re)) found[i].add(m[1]);
    });
  }
  return found;
}

/**
 * The other compared packages a scoped Ruby manifest of `pkg` holds: the ones
 * whose module its Ruby mixes in, or its `@inlinedFrom` tags name.
 */
export async function mixinClosure(pkg: string): Promise<string[]> {
  const libPaths = libPathsFromConfig(parityConfig, ROOT_DIR);
  const [mixed] = await matchesUnder(libPaths[pkg], ".rb", [
    /^\s*(?:include|extend|prepend)[^\S\n]+(?:::)?([A-Z][A-Za-z0-9]*)/gm,
  ]);
  const [modules, gems, railsGems] = await matchesUnder(packageSrcDir(pkg), ".ts", [
    /@inlinedFrom ([A-Z][A-Za-z0-9]*)/g,
    /@inlinedFrom [^ \n]+ (?!rails\/)([a-z_]+)\//g,
    /@inlinedFrom [^ \n]+ rails\/[^/\n]+\/([a-z_]+)\//g,
  ]);
  const names = new Set([
    ...[...mixed, ...modules].map((name) => name.toLowerCase()),
    ...[...gems].map((name) => name.replaceAll("_", "-")),
    ...[...railsGems].map((name) => (name === "railties" ? "trailties" : name)),
  ]);
  return Object.keys(libPaths).filter((name) => name !== pkg && names.has(name));
}

export interface GateStatus {
  code: number;
  skipped?: string;
  seconds: number;
}

/**
 * Runs `gates`, at most `jobs` at once, each once every gate it is `after` has
 * passed, the `inProcess` ones one at a time. `ended` is called in listed order, as soon
 * as the ones before it have ended.
 */
export async function schedule(
  gates: readonly Gate[],
  jobs: number,
  run: (gate: Gate) => Promise<number>,
  ended: (gate: Gate, status: GateStatus) => Promise<void>,
): Promise<void> {
  const statuses = new Map<string, GateStatus>();
  const pending = new Set(gates);
  const running = new Map<string, Promise<void>>();
  const hasRoom = (gate: Gate): boolean =>
    running.size < jobs && !(gate.inProcess && gates.some((g) => g.inProcess && running.has(g.id)));
  let printed = 0;
  while (printed < gates.length) {
    for (const gate of pending) {
      const failed = gate.after.find((dep) => (statuses.get(dep)?.code ?? 0) !== 0);
      if (failed !== undefined && gate.always === undefined) {
        pending.delete(gate);
        statuses.set(gate.id, { code: 1, skipped: failed, seconds: 0 });
      } else if (hasRoom(gate) && gate.after.every((dep) => statuses.has(dep))) {
        pending.delete(gate);
        const start = performance.now();
        running.set(
          gate.id,
          run(gate).then((code) => {
            statuses.set(gate.id, { code, seconds: (performance.now() - start) / 1000 });
            running.delete(gate.id);
          }),
        );
      }
    }
    for (; printed < gates.length && statuses.has(gates[printed].id); printed++)
      await ended(gates[printed], statuses.get(gates[printed].id)!);
    if (running.size > 0) await Promise.race(running.values());
  }
}

async function runGate(id: string, commands: readonly Command[], log: string): Promise<number> {
  const out = await open(log, "w");
  try {
    for (const { cmd, args, env } of commands) {
      const stdio: StdioOptions = ["ignore", out.fd, out.fd];
      const code = await new Promise<number>((resolve, reject) => {
        spawn(cmd, args, { cwd: ROOT_DIR, env: { ...process.env, ...env }, stdio })
          .on("error", reject)
          .on("close", (status) => resolve(status ?? 1));
      }).catch((e: Error) => out.write(`${id}: ${e.message}\n`).then(() => 127));
      if (code !== 0) return code;
    }
    return 0;
  } finally {
    await out.close();
  }
}

async function runSmallGate(
  worker: ReturnType<typeof gateWorker>,
  [{ args }]: readonly Command[],
  log: string,
): Promise<number> {
  const [, , module, ...argv] = args;
  const { code, output } = await worker.run(module, argv);
  await writeFile(log, output);
  return code;
}

const SOURCE = /([^\s("'`:]+\.(?:ts|mts|mjs|rb|json|md|yml))(?::(\d+))?(.*)/;

/**
 * Where a failing row points: the line it gives, else the line of its file that
 * declares a name, in Ruby or as ported, the row goes on to. A ratchet row's file is relative to its
 * package; a Ruby one stands for the TypeScript file that ports it. A row naming
 * nothing the file declares is at line `undeclared`. The body of the class or mixin `within`
 * comes before the rest of its file.
 */
export async function locate(
  row: string,
  pkg: string | null,
  undeclared = 1,
  within = "",
): Promise<{ file: string; line: number } | null> {
  const [, named, line, rest] = SOURCE.exec(row) ?? [];
  if (named === undefined) return null;
  const unit = parityConfig.packages.find((p) => p.name === pkg);
  const dirs =
    unit === undefined
      ? ["."]
      : [".", packageSrcDir(unit.name), unit.testRoot ?? ".", packageRegisterDir(unit)];
  const paths = named.endsWith(".rb") ? [named, rubyFileToTs(named, unit?.name)] : [named];
  const file = paths
    .flatMap((name) => dirs.map((dir) => path.resolve(ROOT_DIR, dir, name)))
    .find((f) => f.startsWith(ROOT_DIR + path.sep) && existsSync(f));
  if (file === undefined) return null;
  const at = { file: path.relative(ROOT_DIR, file), line: Number(line ?? undeclared) };
  if (line !== undefined) return at;
  const lines = (await readFile(file, "utf8")).split("\n");
  const opens = new RegExp(`^(?:\\w+ )*(?:class|const) ${within || "$"}\\b`);
  const from = lines.findIndex((l) => opens.test(l));
  const to = lines.findIndex((l, i) => i >= from && /^(?:\S.*)?};?$/.test(l));
  for (const [name] of rest.matchAll(/[A-Za-z_$][\w$]*[?!]?/g)) {
    const names = [name.replace(/\W$/, ""), ...(rubyMethodToTsIgnoringSkip(name) ?? [])]
      .filter((n) => /^[\w$]+$/.test(n))
      .join("|");
    const declares = new RegExp(
      `^(?!\\s*(?:return|await)\\b)[^(=]*(?<![\\w$.])(?:${names.replaceAll("$", "\\$")})\\s*[(<=:{]`,
    );
    const all = lines.flatMap((l, i) => (declares.test(l) ? [i] : []));
    const own = all.filter((i) => from >= 0 && i >= from && i <= to);
    const found = own.length > 0 ? own : all;
    const index = found.find((i) => !lines[i].endsWith(";")) ?? found[0];
    if (index !== undefined) return { ...at, line: index + 1 };
  }
  return at;
}

const escaped = (text: string): string =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
const property = (text: string): string =>
  escaped(text).replaceAll(":", "%3A").replaceAll(",", "%2C");

/**
 * GitHub's annotation for each failing row of `failure`. If no row names a
 * file, as in a gate that prints counts, one at the package's config.
 */
export async function annotations(failure: GateFailure, scope: string | null): Promise<string[]> {
  const annotate = ({ file, line }: { file: string; line: number }, text: string): string =>
    `::error file=${property(file)},line=${line},title=${property(failure.gate)}::${escaped(text)}`;
  const out: string[] = [];
  let unit = parityConfig.packages.find((p) => p.name === scope);
  for (const row of failure.rows) {
    const [, first] = /^(?:[+~-] )?([\w-]+)/.exec(row) ?? [];
    if (scope === null) unit = parityConfig.packages.find((p) => p.name === first) ?? unit;
    const at = await locate(row, unit?.name ?? null);
    if (at !== null) out.push(annotate(at, row));
  }
  if (out.length > 0) return out;
  const file = path.join(unit ? packageRegisterDir(unit) : "parity", "../parity.config.ts");
  const lines = (await readFile(path.join(ROOT_DIR, file), "utf8")).split("\n");
  const line = Math.max(1, lines.findIndex((l) => l.includes(`"${unit?.name}"`)) + 1);
  return [annotate({ file, line }, failure.rows.join("\n"))];
}

/** Where a scoped run of `pkg` writes when `PARITY_OUTPUT_DIR` names no directory. */
export function scopedOutputDir(pkg: string): string {
  return path.join(configOutputDir(parityConfig, ROOT_DIR, "comparison"), "changed", pkg);
}

export async function main(argv: string[]): Promise<number> {
  const pkgs = scopesOf(argv);
  const only = argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
  const jobs = Math.max(1, Number(process.env.PARITY_GATE_JOBS) || availableParallelism() - 1);
  const stacks = stacksOf(pkgs, { only, repoWide: !argv.includes("--no-repo-wide") });
  await runFetch({ offline: true, sources: SOURCES, vendorDir: VENDOR_DIR });
  await ensureMeasurableBuild(process.env);
  let code = 0;
  for (const stack of stacks) {
    if (stacks.length > 1)
      process.env.PARITY_OUTPUT_DIR = scopedOutputDir(
        stack.pkgs.length > 1 ? "once" : stack.pkgs[0],
      );
    else if (pkgs.length > 0) process.env.PARITY_OUTPUT_DIR ||= scopedOutputDir(pkgs[0]);
    code = Math.max(code, await runStack(stack.gates, stack.pkgs, jobs));
  }
  return code;
}

async function runStack(
  gates: readonly Gate[],
  pkgs: readonly string[],
  jobs: number,
): Promise<number> {
  const pkg = pkgs.length === 1 ? pkgs[0] : null;
  const dir = path.join(outputDir("comparison"), "gates");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "spec.json"), JSON.stringify(gates));
  const closure = pkg === null ? [] : await mixinClosure(pkg);
  const caches = await extractionCaches();
  const onActions = process.env.GITHUB_ACTIONS === "true";
  const worker = gateWorker(ROOT_DIR);
  try {
    await schedule(
      gates,
      jobs,
      (g) => {
        const [commands, log] = [
          commandsOf(g, pkg, closure, caches),
          path.join(dir, `${g.id}.log`),
        ];
        return g.inProcess ? runSmallGate(worker, commands, log) : runGate(g.id, commands, log);
      },
      async (gate, status) => {
        await writeFile(path.join(dir, `${gate.id}.status`), JSON.stringify(status));
        const body =
          status.skipped === undefined
            ? await readFile(path.join(dir, `${gate.id}.log`), "utf8")
            : `${gate.id} did not run because ${status.skipped} failed\n`;
        const result = `${gate.id}: exit ${status.code} in ${status.seconds.toFixed(1)}s`;
        process.stdout.write(
          `${onActions ? "::group::" : "\n== "}${gate.id}\n${body}\n${result}\n`,
        );
        if (onActions) console.log("::endgroup::");
      },
    );
  } finally {
    worker.close();
  }
  const { failures } = gateFailures(dir, pkgs.join(" --package ") || null, true);
  for (const failure of failures) {
    if (onActions) for (const line of await annotations(failure, pkg)) console.log(line);
    console.error(`parity comparison: ${failure.gate} failed; rerun: ${failure.rerun}`);
  }
  return failures.length > 0 ? 1 : 0;
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
