/**
 * Measures wall time and peak RSS of each gate in the existing stack
 * (RFC 0285, `parity-baseline-wall-time-and-memory`).
 *
 *   tsx packages/parity/lib/engine/bench/bench.ts [--scope full|<pkg>]... [--reps N] [--out FILE]
 *   tsx packages/parity/lib/engine/bench/bench.ts --spec FILE --scope <name> --against baseline.json
 *
 * `--scope full` runs the `rails-comparison` job's steps and background tasks
 * from `.github/workflows/ci.yml`; any other scope runs what
 * `scripts/ci/scoped-comparison.sh <pkg>` hands to `bg-gates.mjs`. Both are
 * taken from those files as written: the script and the job's steps run with a
 * `node` on `PATH` that answers `bg-gates.mjs` itself, recording the spec and
 * environment `start` receives. Each gate then runs alone, in spec order,
 * under `/usr/bin/time`, so a row is that gate's own cost and not its share of
 * a parallel run.
 *
 * A cold run removes both `output/` directories and sets `API_COMPARE_FORCE=1`
 * (the shared cross-worktree cache is bypassed, never deleted); a warm run
 * follows it on the tree the cold run left. `--max-load N` holds each run
 * until the 1-minute load average is at or below N. `--spec` measures a
 * `bg-gates.mjs`-format file instead, which is how the new runner is put
 * beside these numbers; `--against` prints old against new per gate.
 */
import { spawn } from "child_process";
import { chmod, mkdir, mkdtemp, open, readFile, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";
import { setTimeout } from "timers/promises";
import { fileURLToPath } from "url";

import {
  type Baseline,
  type Cache,
  type GateSample,
  type RunSample,
  type Task,
  ciStack,
  compareTable,
  isStartStep,
  medians,
  parseSpec,
} from "./stack.js";

export const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../..",
);

const OUTPUT_DIRS = [
  "packages/parity/lib/api-compare/output",
  "packages/parity/lib/test-compare/output",
];

/** `bg-gates.mjs` runs a task under `bash -eo pipefail -c`; a workflow step's default shell is `bash -e`. */
const TASK_SHELL = ["-eo", "pipefail"];
const STEP_SHELL = ["-e"];

type Env = Record<string, string | undefined>;

interface Options {
  scopes: string[];
  reps: number;
  out: string | null;
  spec: string | null;
  against: string | null;
  maxLoad: number;
}

/** The caller's process: its environment and the `node` it runs on. */
export interface Host {
  env: Env;
  execPath: string;
  version: string;
  /** Aborted on an interrupt: the run stops after its current command and restores the checkout. */
  signal: AbortSignal;
}

function positive(flag: string, value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`bench: ${flag} takes a positive number`);
  return n;
}

export function parseArgs(argv: string[]): Options {
  const options: Options = {
    scopes: [],
    reps: 3,
    out: null,
    spec: null,
    against: null,
    maxLoad: Infinity,
  };
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (value === undefined) throw new Error(`bench: ${argv[i]} takes a value`);
    if (argv[i] === "--scope") options.scopes.push(value);
    else if (argv[i] === "--reps") options.reps = positive(argv[i], value);
    else if (argv[i] === "--out") options.out = path.resolve(value);
    else if (argv[i] === "--spec") options.spec = path.resolve(value);
    else if (argv[i] === "--against") options.against = path.resolve(value);
    else if (argv[i] === "--max-load") options.maxLoad = positive(argv[i], value);
    else throw new Error(`bench: unknown option ${argv[i]}`);
  }
  if (
    options.out === null &&
    (options.spec !== null || options.scopes.length > 0 || options.reps !== 3)
  ) {
    throw new Error(
      "bench: --out is required with --scope, --spec or --reps; baseline.json is three reps of the whole stack",
    );
  }
  if (options.scopes.length === 0) options.scopes = ["full", "activerecord", "thor", "ruby-compat"];
  return options;
}

/** Runs `file` from the repo root with its output in `log`; answers the exit code. */
async function exec(file: string, args: string[], env: Env, log: string): Promise<number> {
  const out = await open(log, "w");
  try {
    return await new Promise((resolve) => {
      const child = spawn(file, args, { cwd: ROOT_DIR, env, stdio: ["ignore", out.fd, out.fd] });
      child.on("error", () => resolve(127));
      child.on("close", (code) => resolve(code ?? 1));
    });
  } finally {
    await out.close();
  }
}

async function capture(file: string, args: string[], env: Env, dir: string): Promise<string> {
  const log = path.join(dir, "capture.log");
  const code = await exec(file, args, env, log);
  if (code !== 0) throw new Error(`bench: ${file} ${args.join(" ")} exited ${code}`);
  return (await readFile(log, "utf-8")).trim();
}

/** Runs `command` under `/usr/bin/time`, whose `%M` is the largest RSS any process in the tree reached. */
async function measure(
  id: string,
  shell: string[],
  command: string,
  env: Env,
  dir: string,
): Promise<GateSample> {
  const rss = path.join(dir, `${id.replace(/\W+/g, "-")}.rss`);
  const started = performance.now();
  const exit = await exec(
    "/usr/bin/time",
    ["-f", "%M", "-o", rss, "bash", ...shell, "-c", command],
    env,
    rss.replace(/\.rss$/, ".log"),
  );
  const wallMs = Math.round(performance.now() - started);
  const peakRssKb = Number((await readFile(rss, "utf-8")).trim().split("\n").at(-1));
  return { id, wallMs, peakRssKb, exit };
}

async function runTasks(
  tasks: Task[],
  env: Env,
  dir: string,
  signal: AbortSignal,
): Promise<GateSample[]> {
  const samples: GateSample[] = [];
  const failed = new Set<string>();
  for (const task of tasks) {
    signal.throwIfAborted();
    if (task.after.some((dep) => failed.has(dep))) {
      failed.add(task.id);
      samples.push({ id: task.id, wallMs: 0, peakRssKb: 0, exit: null });
      continue;
    }
    const sample = await measure(task.id, TASK_SHELL, task.command, env, dir);
    if (sample.exit !== 0) failed.add(task.id);
    samples.push(sample);
    console.log(
      `  ${task.id}: ${(sample.wallMs / 1000).toFixed(1)}s ${sample.peakRssKb}K exit ${sample.exit}`,
    );
  }
  return samples;
}

/**
 * A directory holding a `node` that answers `scripts/ci/bg-gates.mjs` calls
 * itself (`start` records its stdin and environment, `wait` and `summary`
 * succeed) and hands every other call to the real binary.
 */
async function shim(dir: string, host: Host): Promise<Env> {
  const bin = path.join(dir, "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(
    path.join(bin, "node"),
    [
      "#!/usr/bin/env bash",
      'if [ "${1:-}" = scripts/ci/bg-gates.mjs ]; then',
      '  if [ "${2:-}" = start ]; then cat > "$PARITY_BENCH_DIR/spec"; env -0 > "$PARITY_BENCH_DIR/env"; fi',
      "  exit 0",
      "fi",
      'exec "$PARITY_BENCH_NODE" "$@"',
      "",
    ].join("\n"),
  );
  await chmod(path.join(bin, "node"), 0o755);
  return {
    PARITY_BENCH_DIR: dir,
    PARITY_BENCH_NODE: host.execPath,
    PATH: `${bin}${path.delimiter}${host.env.PATH}`,
  };
}

async function captured(dir: string, host: Host): Promise<{ tasks: Task[]; env: Env }> {
  const env: Env = {};
  for (const entry of (await readFile(path.join(dir, "env"), "utf-8")).split("\0")) {
    const eq = entry.indexOf("=");
    if (eq > 0) env[entry.slice(0, eq)] = entry.slice(eq + 1);
  }
  env.PATH = host.env.PATH;
  return { tasks: parseSpec(await readFile(path.join(dir, "spec"), "utf-8")), env };
}

/** `scoped-comparison.sh`'s refusal of a package no vendored lib path enrolls. */
const REFUSED = /^::error::\S+ has no vendored lib path/m;

/** Null where `scoped-comparison.sh` refuses the package, as it does one with no vendored lib path. */
async function runScoped(
  pkg: string,
  base: Env,
  dir: string,
  host: Host,
): Promise<GateSample[] | null> {
  const prelude = await measure(
    "prelude",
    STEP_SHELL,
    `bash scripts/ci/scoped-comparison.sh ${pkg}`,
    { ...base, ...(await shim(dir, host)), CI_BG_DIR: dir },
    dir,
  );
  if (prelude.exit !== 0) {
    const log = await readFile(path.join(dir, "prelude.log"), "utf-8");
    if (!REFUSED.test(log))
      throw new Error(`bench: scoped-comparison.sh ${pkg} exited ${prelude.exit}`);
    console.log(log.trim());
    return null;
  }
  const { tasks, env } = await captured(dir, host);
  return [prelude, ...(await runTasks(tasks, env, dir, host.signal))];
}

async function runFull(cache: Cache, base: Env, dir: string, host: Host): Promise<GateSample[]> {
  const workflow = await readFile(path.join(ROOT_DIR, ".github/workflows/ci.yml"), "utf-8");
  const env: Env = {
    ...base,
    CI: "true",
    RUNNER_TEMP: dir,
    GITHUB_WORKSPACE: ROOT_DIR,
    GITHUB_OUTPUT: path.join(dir, "github-output"),
    RUBY_EXTRACTION_HIT: String(cache === "warm"),
  };
  const shimmed = { ...env, ...(await shim(dir, host)) };
  const untracked = await gitLines(["ls-files", "--others", "--exclude-standard"], host, dir);
  if ((await gitLines(["status", "--porcelain", "--untracked-files=no"], host, dir)).length > 0) {
    throw new Error(
      "bench: the full stack rewrites tracked files; commit or set aside changes first",
    );
  }
  console.log(
    "  restores every tracked file it changes when it ends; do not edit the checkout meanwhile",
  );
  const samples: GateSample[] = [];
  try {
    await stepsOf(workflow, samples, env, shimmed, dir, host);
  } finally {
    await restore(untracked, host, dir);
  }
  return samples;
}

/** `git` from the repo root; answers its non-empty output lines. */
async function gitLines(args: string[], host: Host, dir: string): Promise<string[]> {
  return (await capture("git", args, host.env, dir)).split("\n").filter(Boolean);
}

/**
 * Puts the checkout back after a full run, interrupted or not: its steps
 * reseed baselines, mark them intent-to-add and regenerate committed
 * manifests. The run starts from a clean tracked tree, so every tracked file
 * it leaves changed goes back to HEAD, and a file it left untracked is
 * removed. An edit made to a tracked file while the run is going is lost with
 * them; `runFull` says so when it starts.
 */
async function restore(untracked: string[], host: Host, dir: string): Promise<void> {
  await gitLines(["reset", "-q"], host, dir);
  const changed = await gitLines(["diff", "--name-only"], host, dir);
  if (changed.length > 0) await gitLines(["checkout", "-q", "--", ...changed], host, dir);
  const before = new Set(untracked);
  for (const file of await gitLines(["ls-files", "--others", "--exclude-standard"], host, dir)) {
    if (!before.has(file)) await rm(path.join(ROOT_DIR, file), { force: true });
  }
}

async function stepsOf(
  workflow: string,
  samples: GateSample[],
  env: Env,
  shimmed: Env,
  dir: string,
  host: Host,
): Promise<void> {
  for (const step of ciStack(workflow)) {
    host.signal.throwIfAborted();
    if (isStartStep(step)) {
      const code = await exec(
        "bash",
        [...STEP_SHELL, "-c", step.run],
        shimmed,
        path.join(dir, "start.log"),
      );
      if (code !== 0) throw new Error(`bench: "${step.name}" exited ${code}`);
      const { tasks } = await captured(dir, host);
      samples.push(...(await runTasks(tasks, env, dir, host.signal)));
      continue;
    }
    const sample = await measure(step.name, STEP_SHELL, step.run, { ...shimmed, ...step.env }, dir);
    samples.push(sample);
    console.log(
      `  ${step.name}: ${(sample.wallMs / 1000).toFixed(1)}s ${sample.peakRssKb}K exit ${sample.exit}`,
    );
  }
}

async function runOnce(
  scope: string,
  cache: Cache,
  options: Options,
  host: Host,
): Promise<RunSample | null> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `parity-bench-${scope}-${cache}-`));
  while (os.loadavg()[0] > options.maxLoad)
    await setTimeout(15_000, undefined, { signal: host.signal });
  const base: Env = { ...host.env };
  delete base.CI;
  if (cache === "cold") {
    for (const out of OUTPUT_DIRS.map((d) => path.join(ROOT_DIR, d))) {
      await rm(out, { recursive: true, force: true });
    }
    base.API_COMPARE_FORCE = "1";
  }
  const loadAverage = os.loadavg()[0];
  console.log(`${scope} (${cache}), load ${loadAverage.toFixed(2)}, logs in ${dir}`);
  let gates: GateSample[] | null;
  if (options.spec)
    gates = await runTasks(
      parseSpec(await readFile(options.spec, "utf-8")),
      base,
      dir,
      host.signal,
    );
  else if (scope === "full") gates = await runFull(cache, base, dir, host);
  else gates = await runScoped(scope, base, dir, host);
  return gates && { scope, cache, loadAverage, gates };
}

/** Pretty-printed, with each gate's three numbers on one line. */
export function render(baseline: Baseline): string {
  return `${JSON.stringify(baseline, null, 2).replace(/\{\n\s+("wallMs": \d+),\n\s+("peakRssKb": \d+),\n\s+("exit": \w+)\n\s+\}/g, "{ $1, $2, $3 }")}\n`;
}

export async function main(argv: string[], host: Host): Promise<number> {
  const options = parseArgs(argv);
  const scratch = await mkdtemp(path.join(os.tmpdir(), "parity-bench-"));
  const commit = await capture("git", ["rev-parse", "HEAD"], host.env, scratch);
  const out =
    options.out ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "baseline.json");
  console.log(`partial results after each run: ${path.join(scratch, "partial.json")}`);
  const old = options.against
    ? (JSON.parse(await readFile(options.against, "utf-8")) as Baseline)
    : null;
  const runs: RunSample[] = [];
  let baseline: Baseline | null = null;
  const cells = options.scopes.flatMap((scope) =>
    Array.from({ length: options.reps }, () =>
      (["cold", "warm"] as const).map((c) => [scope, c] as const),
    ).flat(),
  );
  const refused = new Set<string>();
  for (const [scope, cache] of cells) {
    if (refused.has(scope)) continue;
    const run = await runOnce(scope, cache, options, host);
    host.signal.throwIfAborted();
    if (run === null) {
      refused.add(scope);
      continue;
    }
    runs.push(run);
    const loads = runs.map((run) => run.loadAverage);
    baseline = {
      stack: options.spec
        ? path.relative(ROOT_DIR, options.spec)
        : ".github/workflows/ci.yml rails-comparison, scripts/ci/scoped-comparison.sh",
      commit,
      node: host.version,
      machine: {
        cpu: os.cpus()[0].model,
        cores: os.cpus().length,
        memoryGb: Math.round(os.totalmem() / 2 ** 30),
        os: `${os.platform()} ${os.release()}`,
      },
      date: new Date().toISOString().slice(0, 10),
      reps: options.reps,
      loadAverage: { min: Math.min(...loads), max: Math.max(...loads) },
      scopes: medians(runs),
    };
    await writeFile(path.join(scratch, "partial.json"), render(baseline));
  }
  if (baseline) await writeFile(out, render(baseline));
  if (old && baseline) {
    console.log(`\n${compareTable(old, baseline)}`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const interrupt = new AbortController();
  process.once("SIGINT", () => interrupt.abort(new Error("bench: interrupted")));
  process.exit(
    await main(process.argv.slice(2), {
      env: process.env,
      execPath: process.execPath,
      version: process.version,
      signal: interrupt.signal,
    }),
  );
}
