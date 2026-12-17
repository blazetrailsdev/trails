/**
 * `parity-next verify [gate…] [--package <pkg>] [--out FILE]` (RFC 0285,
 * `parity-equivalence-harness-diffs-old-and-new`): runs each old gate through
 * its existing entry point, `bin/parity.js <gate>`, which imports the module
 * `commands.ts` names and calls its `main(argv)`, then the new gate on the same
 * tree, each in a child process of its own under `/usr/bin/time`, and diffs
 * the two with {@link diffGate}. Writes `verify.json` and prints the same
 * result for a reader. A gate with no adapter or no new implementation is
 * `not-ported`, never a pass, and its old gate is not run. Exits 1 when a gate
 * differs, 2 when none differs but one is not ported, and 0 only when every
 * gate is equal.
 */
import { spawn } from "child_process";
import { mkdir, mkdtemp, open, readFile, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";

import { ROOT_DIR } from "../bench/bench.js";
import { OLD_GATES, type OldGate } from "./adapters.js";
import {
  type GateDiff,
  type GateOutput,
  type Cost,
  type GateRun,
  diffGate,
  notPorted,
  renderVerify,
  verifyJson,
} from "./verify.js";
import { outputDir } from "../../output-dir.js";

type Env = Record<string, string | undefined>;

/** A gate on the new engine: what a module under `lib/engine/` exports as `gate`. */
export interface NewGate {
  run(scope: string | null): Promise<GateOutput>;
}

/** The new engine's gates, by {@link OLD_GATES} key, as module paths under `lib/engine/`. Empty until the first gate is ported. */
export const NEW_GATES: Readonly<Record<string, string>> = {};

/** The caller's process: its environment. */
export interface Host {
  env: Env;
}

export interface Engines {
  old: Readonly<Record<string, OldGate>>;
  new: Readonly<Record<string, string>>;
  runOld(gate: OldGate, scope: string | null): Promise<GateRun>;
  runNew(module: string, scope: string | null): Promise<GateRun>;
  /** Runs a gate an old gate reads the output of; once per verify. */
  prepare(command: string, scope: string | null): Promise<Cost>;
}

interface Options {
  gates: string[];
  scope: string | null;
  out: string;
}

const OUTPUT_DIR = outputDir("api-compare");
const VERIFY_DIR = path.join(ROOT_DIR, "packages/parity/lib/engine/verify/output");
const PARITY_BIN = "packages/parity/bin/parity.js";
const CHILD = "packages/parity/lib/engine/verify/child.ts";

export function parseArgs(argv: string[]): Options {
  const [verb, ...rest] = argv;
  if (verb !== "verify") throw new Error("usage: parity-next verify [gate…] [--package <pkg>]");
  const options: Options = { gates: [], scope: null, out: path.join(VERIFY_DIR, "verify.json") };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--package" || arg === "--out") {
      const value = rest[++i];
      if (value === undefined) throw new Error(`verify: ${arg} takes a value`);
      if (arg === "--package") options.scope = value;
      else options.out = path.resolve(value);
    } else if (arg.startsWith("--")) {
      throw new Error(`verify: unknown option ${arg}`);
    } else {
      options.gates.push(arg.startsWith("parity:") ? arg : `parity:${arg}`);
    }
  }
  return options;
}

export async function verify(
  gates: readonly string[],
  scope: string | null,
  engines: Engines,
): Promise<GateDiff[]> {
  const diffs: GateDiff[] = [];
  const prepared = new Map<string, Cost>();
  for (const gate of gates) {
    const old = Object.hasOwn(engines.old, gate) ? engines.old[gate] : undefined;
    const next = Object.hasOwn(engines.new, gate) ? engines.new[gate] : undefined;
    if (old === undefined || next === undefined) {
      diffs.push(notPorted(gate));
      continue;
    }
    const gateScope = old.scoped ? scope : null;
    const prepareCost = await requiredFirst(old, scope, engines, prepared);
    const run = await engines.runOld(old, gateScope);
    run.wallMs += prepareCost.wallMs;
    run.peakRssKb = Math.max(run.peakRssKb, prepareCost.peakRssKb);
    diffs.push(diffGate(gate, run, await engines.runNew(next, gateScope)));
  }
  return diffs;
}

/**
 * Runs the gates `old` reads the output of, once per verify, and answers their
 * cost: a new gate's child does its own extraction, so the old side carries it too.
 */
async function requiredFirst(
  old: OldGate,
  scope: string | null,
  engines: Engines,
  prepared: Map<string, Cost>,
): Promise<Cost> {
  const total: Cost = { wallMs: 0, peakRssKb: 0 };
  for (const command of old.requires) {
    let cost = prepared.get(command);
    if (cost === undefined) {
      cost = await engines.prepare(command, scope);
      prepared.set(command, cost);
    }
    total.wallMs += cost.wallMs;
    total.peakRssKb = Math.max(total.peakRssKb, cost.peakRssKb);
  }
  return total;
}

/** Runs `args` under `/usr/bin/time`, whose `%M` is the tree's peak RSS, with its output in `log`. */
async function timed(
  args: string[],
  env: Env,
  dir: string,
): Promise<{ exit: number; wallMs: number; peakRssKb: number; text: string }> {
  const rss = path.join(dir, "rss");
  const log = path.join(dir, "log");
  const out = await open(log, "w");
  const started = performance.now();
  let exit: number;
  try {
    exit = await new Promise<number>((resolve) => {
      const child = spawn("/usr/bin/time", ["-f", "%M", "-o", rss, ...args], {
        cwd: ROOT_DIR,
        env,
        stdio: ["ignore", out.fd, out.fd],
      });
      child.on("error", () => resolve(127));
      child.on("close", (code) => resolve(code ?? 1));
    });
  } finally {
    await out.close();
  }
  const wallMs = Math.round(performance.now() - started);
  const peakRssKb = Number((await readFile(rss, "utf-8")).trim().split("\n").at(-1));
  return { exit, wallMs, peakRssKb, text: await readFile(log, "utf-8") };
}

async function inTempDir<T>(body: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "parity-verify-"));
  try {
    return await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function parityArgs(command: readonly string[], scope: string | null): string[] {
  return ["node", PARITY_BIN, ...command, ...(scope === null ? [] : ["--package", scope])];
}

function runOld(gate: OldGate, scope: string | null, env: Env): Promise<GateRun> {
  return inTempDir(async (dir) => {
    const { exit, wallMs, peakRssKb, text } = await timed(
      parityArgs(gate.command, scope),
      env,
      dir,
    );
    const output = await gate.adapt(
      { exit, text, readOutput: (name) => readFile(path.join(OUTPUT_DIR, name), "utf-8") },
      scope,
    );
    return { ...output, wallMs, peakRssKb };
  });
}

function runNew(module: string, scope: string | null, env: Env): Promise<GateRun> {
  return inTempDir(async (dir) => {
    const json = path.join(dir, "out.json");
    const { exit, wallMs, peakRssKb, text } = await timed(
      ["node", "--import", "tsx", CHILD, module, scope ?? "-", json],
      env,
      dir,
    );
    if (exit !== 0) throw new Error(`verify: new gate ${module} crashed (exit ${exit}):\n${text}`);
    const output = JSON.parse(await readFile(json, "utf-8")) as GateOutput;
    return { ...output, wallMs, peakRssKb };
  });
}

function prepare(command: string, scope: string | null, env: Env): Promise<Cost> {
  return inTempDir(async (dir) => {
    const { exit, text, wallMs, peakRssKb } = await timed(parityArgs([command], scope), env, dir);
    if (exit !== 0) throw new Error(`verify: ${command} exited ${exit}:\n${text}`);
    return { wallMs, peakRssKb };
  });
}

export async function main(argv: string[], host: Host): Promise<number> {
  const options = parseArgs(argv);
  const gates = options.gates.length > 0 ? options.gates : Object.keys(OLD_GATES);
  const diffs = await verify(gates, options.scope, {
    old: OLD_GATES,
    new: NEW_GATES,
    runOld: (gate, scope) => runOld(gate, scope, host.env),
    runNew: (module, scope) => runNew(module, scope, host.env),
    prepare: (command, scope) => prepare(command, scope, host.env),
  });
  await mkdir(path.dirname(options.out), { recursive: true });
  await writeFile(options.out, verifyJson(diffs));
  console.log(renderVerify(diffs));
  if (diffs.some((d) => d.status === "differs")) return 1;
  return diffs.some((d) => d.status === "not-ported") ? 2 : 0;
}
