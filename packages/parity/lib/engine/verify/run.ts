/**
 * `parity-next verify [gate…] [--package <pkg>] [--out FILE]` (RFC 0285,
 * `parity-equivalence-harness-diffs-old-and-new`): runs each old gate through
 * its existing entry point, `bin/parity.js <gate>`, which imports the module
 * `commands.ts` names and calls its `main(argv)`, then the new gate on the same
 * tree, and diffs the two with {@link diffGate}. Writes `verify.json` and
 * prints the same result for a reader. A gate with no new implementation is
 * `not-ported`, never a pass, and its old gate is not run.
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
  type GateRun,
  diffGate,
  notPorted,
  renderVerify,
  verifyJson,
} from "./verify.js";

type Env = Record<string, string | undefined>;

/** A gate on the new engine. */
export interface NewGate {
  run(scope: string | null): Promise<GateOutput>;
}

/** The new engine's gates, by the old gate's `COMMANDS` key. Empty until the first gate is ported. */
export const NEW_GATES: Readonly<Record<string, NewGate>> = {};

/** The caller's process: its environment, and its own peak RSS for timing a new gate in-process. */
export interface Host {
  env: Env;
  peakRssKb(): number;
}

export interface Engines {
  old: Readonly<Record<string, OldGate>>;
  new: Readonly<Record<string, NewGate>>;
  runOld(gate: OldGate, scope: string | null): Promise<GateRun>;
  runNew(gate: NewGate, scope: string | null): Promise<GateRun>;
}

interface Options {
  gates: string[];
  scope: string | null;
  out: string;
}

const OUTPUT_DIR = path.join(ROOT_DIR, "packages/parity/lib/api-compare/output");

export function parseArgs(argv: string[]): Options {
  const [verb, ...rest] = argv;
  if (verb !== "verify") throw new Error("usage: parity-next verify [gate…] [--package <pkg>]");
  const options: Options = { gates: [], scope: null, out: path.join(OUTPUT_DIR, "verify.json") };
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
  for (const gate of gates) {
    const old = engines.old[gate];
    if (old === undefined) throw new Error(`verify: no old-gate adapter for ${gate}`);
    const next = Object.hasOwn(engines.new, gate) ? engines.new[gate] : undefined;
    if (next === undefined) {
      diffs.push(notPorted(gate));
      continue;
    }
    const gateScope = old.scoped ? scope : null;
    diffs.push(
      diffGate(gate, await engines.runOld(old, gateScope), await engines.runNew(next, gateScope)),
    );
  }
  return diffs;
}

/** Runs `bin/parity.js <command>` under `/usr/bin/time`, whose `%M` is the tree's peak RSS. */
async function runOld(gate: OldGate, scope: string | null, env: Env): Promise<GateRun> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "parity-verify-"));
  try {
    const rss = path.join(dir, "rss");
    const log = path.join(dir, "log");
    const args = [
      "-f",
      "%M",
      "-o",
      rss,
      "node",
      "packages/parity/bin/parity.js",
      gate.command,
      ...(scope === null ? [] : ["--package", scope]),
    ];
    const out = await open(log, "w");
    const started = performance.now();
    let exit: number;
    try {
      exit = await new Promise<number>((resolve) => {
        const child = spawn("/usr/bin/time", args, {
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
    const text = await readFile(log, "utf-8");
    const output = await gate.adapt(
      { exit, text, readOutput: (name) => readFile(path.join(OUTPUT_DIR, name), "utf-8") },
      scope,
    );
    return { ...output, wallMs, peakRssKb };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function runNew(gate: NewGate, scope: string | null, host: Host): Promise<GateRun> {
  const started = performance.now();
  const output = await gate.run(scope);
  return {
    ...output,
    wallMs: Math.round(performance.now() - started),
    peakRssKb: host.peakRssKb(),
  };
}

export async function main(argv: string[], host: Host): Promise<number> {
  const options = parseArgs(argv);
  const gates = options.gates.length > 0 ? options.gates : Object.keys(OLD_GATES);
  const diffs = await verify(gates, options.scope, {
    old: OLD_GATES,
    new: NEW_GATES,
    runOld: (gate, scope) => runOld(gate, scope, host.env),
    runNew: (gate, scope) => runNew(gate, scope, host),
  });
  await mkdir(path.dirname(options.out), { recursive: true });
  await writeFile(options.out, verifyJson(diffs));
  console.log(renderVerify(diffs));
  return diffs.some((d) => d.status === "differs") ? 1 : 0;
}
