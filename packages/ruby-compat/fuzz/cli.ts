import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { coverage } from "./coverage.js";
import { openDb, DEFAULT_DB } from "./db.js";
import { generateCases } from "./gen.js";
import type { Outcome, Spec } from "./spec.js";
import {
  decode,
  encode,
  errorClass,
  safeInspect,
  wireEqual,
  children,
  withoutEncoding,
  type Wire,
} from "./wire.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SPECS = join(HERE, "specs");
const REPO = resolve(HERE, "../../..");

const USAGE = `compat-fuzz: run a ruby-compat function and its Ruby method on the same inputs

  run <spec...>        fuzz each spec, log to SQLite, print mismatches
      --seed N           PRNG seed (default: random; printed, so a run replays)
      --count N          cases per spec (default: spec's count, else 200)
      --iterations N     perf rounds over all cases (default 200; 0 skips perf)
      --show N           mismatches to print per spec (default 10)
  history <spec>       last runs of a spec: match rate and ns/op over time
      --limit N
  show <run-id>        a logged run's cases
      --status S         only cases with that status (default: every non-match)
  list                 specs under fuzz/specs/
  coverage             each ruby-compat export citing vendor/ruby/, whether a spec calls it,
                       and per-file totals; exits 1 on a stale coverage-exclude.json entry
      --uncovered        list only the uncovered exports

statuses: match | inspect | wire | both (inspect and/or wire-JSON differ) | error_class |
  error_message | ts_raised | rb_raised | int_float (TS integer where Ruby has an equal
  Float) | encoding (same text, but one side is an ASCII-8BIT String / Uint8Array) | lossy_input (mismatch on an input holding an integral Float, a Symbol or a Hash with an
  integer-like key, which JS reads as an Integer, a String or a reordered object) | symbol (same value, but a String starting with ":" inspects
  as the Symbol ruby-compat reads it as, or Ruby's empty Symbol is the String ":") | permanent (a mismatch a spec's \`permanent\` receipt matches)
  \`run\` exits 1 on any status but match, lossy_input, int_float, encoding, symbol and permanent.
  --db PATH            SQLite file (default ${DEFAULT_DB}, or $COMPAT_FUZZ_DB)`;

function specFiles(): string[] {
  return readdirSync(SPECS)
    .filter((f) => f.endsWith(".ts"))
    .sort();
}

async function loadSpec(arg: string): Promise<{ spec: Spec; file: string }> {
  const candidates = [resolve(arg), join(SPECS, arg), join(SPECS, `${arg}.ts`)];
  let file = candidates.find((c) => existsSync(c) && c.endsWith(".ts"));
  if (!file) {
    for (const f of specFiles()) {
      const mod = (await import(pathToFileURL(join(SPECS, f)).href)) as { default: Spec };
      if (mod.default.name === arg) file = join(SPECS, f);
    }
  }
  if (!file) throw new Error(`no spec named ${arg} (try \`list\`)`);
  const mod = (await import(pathToFileURL(file).href)) as { default: Spec };
  return { spec: mod.default, file };
}

interface RunRow {
  id: number;
  started_at: string;
  spec: string;
  seed: number;
  cases: number;
  matches: number;
  ts_ns_per_op: number | null;
  rb_ns_per_op: number | null;
  git_sha: string | null;
  git_dirty: number | null;
}

interface CaseRow {
  idx: number;
  status: string;
  input: string;
  ts_inspect: string | null;
  rb_inspect: string | null;
  ts_error: string | null;
  rb_error: string | null;
}

const call = (spec: Spec, args: unknown[]): unknown =>
  (spec.ts as (...a: unknown[]) => unknown)(...args);

function runTs(spec: Spec, cases: Wire[][]): Outcome[] {
  return cases.map((c) => {
    try {
      const r = call(spec, c.map(decode));
      return { ok: true, inspect: safeInspect(r), wire: encode(r) };
    } catch (e) {
      return {
        ok: false,
        error_class: errorClass(e),
        error_message: String((e as Error)?.message ?? e),
      };
    }
  });
}

function perfTs(spec: Spec, cases: Wire[][], iterations: number): number | null {
  if (iterations <= 0) return null;
  const decoded = cases.map((c) => c.map(decode));
  let _raised = 0;
  const round = (n: number) => {
    for (let i = 0; i < n; i++) {
      for (const args of decoded) {
        try {
          call(spec, args);
        } catch {
          _raised++;
        }
      }
    }
  };
  round(1 + Math.floor(iterations / 10));
  const t0 = process.hrtime.bigint();
  round(iterations);
  return Number(process.hrtime.bigint() - t0) / (iterations * cases.length);
}

function runRuby(spec: Spec, cases: Wire[][], iterations: number) {
  const out = execFileSync("ruby", ["--disable-gems", join(HERE, "runner.rb")], {
    input: JSON.stringify({ rb: spec.rb, setup: spec.rbSetup, cases, iterations }),
    maxBuffer: 1 << 30,
    stdio: ["pipe", "pipe", "inherit"],
  });
  return JSON.parse(out.toString()) as {
    results: Outcome[];
    ns_per_op: number | null;
    ruby_version: string;
  };
}

function isLossy(w: Wire): boolean {
  if (w.t === "sym" || (w.t === "str" && w.v.startsWith(":"))) return true;
  if (w.t === "float") return Number.isInteger(Number(w.v));
  if (w.t === "hash" && w.v.some(([k]) => k.t === "str" && /^(?:0|[1-9]\d*)$/.test(k.v))) {
    return true;
  }
  return children(w).some(isLossy);
}

const PASSING = new Set(["match", "lossy_input", "int_float", "encoding", "symbol", "permanent"]);

function classify(spec: Spec, input: Wire[], ts: Outcome, rb: Outcome, hits: Set<number>): string {
  const status = classifyOutcome(ts, rb);
  if (status === "match") return status;
  const args = input.map(decode) as never[];
  const gap = (spec.permanent ?? []).findIndex((p) => p.match(args, ts, rb));
  if (gap >= 0) {
    hits.add(gap);
    return "permanent";
  }
  return input.some(isLossy) ? "lossy_input" : status;
}

function tasksStatus(id: string): string | null {
  try {
    const out = execFileSync("tasks", ["show", id], {
      cwd: REPO,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return (JSON.parse(out.toString()) as { status?: string }).status ?? null;
  } catch {
    return null;
  }
}

function asStrings(inspect: string): string {
  return inspect
    .replace(/("(?:[^"\\]|\\.)*")|(?<=^|[[\s{(,>]):"((?:[^"\\]|\\.)*)"/g, (m, str, sym) =>
      str !== undefined ? str : `":${sym}"`,
    )
    .replace(
      /("(?:[^"\\]|\\.)*")|(?<=^|[[\s{(,>]):(\[\]=?|<=>|===?|=~|!=|!~|\*\*|[+-]@|[+\-*/%<>!~^&|`]=?|<<|>>|[@$]{0,2}(?:[A-Za-z_]|\P{ASCII})(?:[A-Za-z0-9_]|\P{ASCII})*[?!=]?)(?=[,\]}=\s]|$)/gu,
      (m, str, sym) => (str !== undefined ? str : `":${sym}"`),
    );
}

function emptySymbolsAsStrings(inspect: string): string {
  return inspect.replace(/("(?:[^"\\]|\\.)*")|(?<=^|[[\s{(,>]):""/g, (_m, str) => str ?? '":"');
}

function asUnicodeEscapes(inspect: string): string {
  return inspect.replace(/(?<!\\)((?:\\\\)*)\\x([0-7][0-9A-F])/g, "$1\\u00$2");
}

function classifyOutcome(ts: Outcome, rb: Outcome): string {
  if (ts.ok && rb.ok) {
    const i = ts.inspect === rb.inspect;
    const w = wireEqual(ts.wire, rb.wire);
    if (!w && isIntegralFloat(ts.wire, rb.wire)) return "int_float";
    if (
      !w &&
      (i || asUnicodeEscapes(ts.inspect) === asUnicodeEscapes(rb.inspect)) &&
      wireEqual(withoutEncoding(ts.wire), withoutEncoding(rb.wire))
    ) {
      return "encoding";
    }
    if (
      !w &&
      asStrings(ts.inspect) === rb.inspect &&
      wireEqual(withoutEncoding(ts.wire), withoutEncoding(rb.wire))
    ) {
      return "symbol";
    }
    if (w && !i && asUnicodeEscapes(ts.inspect) === asUnicodeEscapes(rb.inspect)) return "encoding";
    if (w && !i) {
      const rbInspect = asUnicodeEscapes(emptySymbolsAsStrings(rb.inspect));
      if (
        asUnicodeEscapes(ts.inspect) === rbInspect ||
        asUnicodeEscapes(asStrings(ts.inspect)) === rbInspect
      )
        return "symbol";
    }
    return i && w ? "match" : i ? "wire" : w ? "inspect" : "both";
  }
  if (!ts.ok && !rb.ok) {
    if (ts.error_class !== rb.error_class) return "error_class";
    return ts.error_message === rb.error_message ? "match" : "error_message";
  }
  return ts.ok ? "rb_raised" : "ts_raised";
}

function isIntegralFloat(ts: Wire, rb: Wire): boolean {
  if (ts.t === "arr" && rb.t === "arr") {
    return (
      ts.v.length === rb.v.length &&
      ts.v.some((t, i) => !wireEqual(t, rb.v[i])) &&
      ts.v.every((t, i) => wireEqual(t, rb.v[i]) || isIntegralFloat(t, rb.v[i]))
    );
  }
  return ts.t === "int" && rb.t === "float" && Number(ts.v) === Number(rb.v);
}

function git(...args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: REPO }).toString().trim();
  } catch {
    return null;
  }
}

const show = (o: Outcome) => (o.ok ? o.inspect : `raise ${o.error_class}: ${o.error_message}`);
const fmtNs = (n: number | null) =>
  n === null ? "-" : n < 1000 ? `${n.toFixed(1)}ns` : `${(n / 1000).toFixed(2)}µs`;
const inputText = (c: Wire[]) => c.map((w) => safeInspect(decode(w))).join(", ");

async function cmdRun(names: string[], o: Record<string, string | undefined>) {
  const db = openDb(o.db);
  const seed = o.seed !== undefined ? Number(o.seed) : Math.floor(Math.random() * 2 ** 31);
  const iterations = Number(o.iterations ?? 200);
  const showN = Number(o.show ?? 10);
  let failed = false;
  const staleReceipts: string[] = [];
  const unknownStories = new Set<string>();
  for (const name of names) {
    const { spec, file } = await loadSpec(name);
    const cases = generateCases(spec.args, Number(o.count ?? spec.count ?? 200), seed);
    const tsResults = runTs(spec, cases);
    const tsNs = perfTs(spec, cases, iterations);
    const rb = runRuby(spec, cases, iterations);
    const hits = new Set<number>();
    const statuses = cases.map((c, i) => classify(spec, c, tsResults[i], rb.results[i], hits));
    const matches = statuses.filter((s) => s === "match").length;

    const insertRun =
      db.prepare(`INSERT INTO runs (started_at, spec, spec_file, seed, cases, matches, mismatches,
      ts_ns_per_op, rb_ns_per_op, perf_iterations, git_sha, git_branch, git_dirty, node_version, ruby_version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertCase =
      db.prepare(`INSERT INTO cases (run_id, idx, status, input, ts_inspect, rb_inspect, ts_wire,
      rb_wire, ts_error, rb_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    db.exec("BEGIN");
    const { lastInsertRowid: runId } = insertRun.run(
      new Date().toISOString(),
      spec.name,
      relative(REPO, file),
      seed,
      cases.length,
      matches,
      cases.length - matches,
      tsNs,
      rb.ns_per_op,
      iterations,
      git("rev-parse", "HEAD"),
      git("rev-parse", "--abbrev-ref", "HEAD"),
      git("status", "--porcelain") ? 1 : 0,
      process.version,
      rb.ruby_version,
    );
    cases.forEach((c, i) => {
      const t = tsResults[i];
      const r = rb.results[i];
      insertCase.run(
        runId,
        i,
        statuses[i],
        JSON.stringify(c),
        t.ok ? t.inspect : null,
        r.ok ? r.inspect : null,
        t.ok ? JSON.stringify(t.wire) : null,
        r.ok ? JSON.stringify(r.wire) : null,
        t.ok ? null : `${t.error_class}: ${t.error_message}`,
        r.ok ? null : `${r.error_class}: ${r.error_message}`,
      );
    });
    db.exec("COMMIT");

    const ratio =
      tsNs !== null && rb.ns_per_op ? ` (ts/rb ${(tsNs / rb.ns_per_op).toFixed(2)}x)` : "";
    console.log(`\n${spec.name}  run #${runId}  seed ${seed}`);
    console.log(
      `  ${matches}/${cases.length} match   ts ${fmtNs(tsNs)}/op   rb ${fmtNs(rb.ns_per_op)}/op${ratio}`,
    );
    const counts = new Map<string, number>();
    for (const s of statuses) if (s !== "match") counts.set(s, (counts.get(s) ?? 0) + 1);
    if (counts.size) console.log(`  ${[...counts].map(([s, n]) => `${s}: ${n}`).join("   ")}`);
    let shown = 0;
    statuses.forEach((s, i) => {
      if (s === "match" || shown++ >= showN) return;
      console.log(
        `  [${s}] (${inputText(cases[i])})\n      ts: ${show(tsResults[i])}\n      rb: ${show(rb.results[i])}`,
      );
    });
    for (const [i, { receipt }] of (spec.permanent ?? []).entries()) {
      const id = /^CONVERGEABLE (\S+)$/.exec(receipt)?.[1];
      const status = id ? tasksStatus(id) : undefined;
      if (status === null) unknownStories.add(id!);
      const stale = !hits.has(i)
        ? "no case matches it"
        : status === "done" || status === "closed"
          ? `story ${status}`
          : null;
      if (stale) staleReceipts.push(`${spec.name}: ${receipt} (${stale})`);
    }
    if (statuses.some((s) => !PASSING.has(s))) failed = true;
  }
  db.close();
  for (const line of staleReceipts) console.log(`stale receipt: ${line}`);
  if (unknownStories.size) {
    console.log(
      `CONVERGEABLE story status not checked (no \`tasks\`): ${[...unknownStories].join(", ")}`,
    );
  }
  if (staleReceipts.length && process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `### Stale compat-fuzz receipts (seed ${seed})\n\n${staleReceipts.map((l) => `- ${l}`).join("\n")}\n`,
    );
  }
  process.exitCode = failed ? 1 : 0;
}

async function cmdHistory(name: string, o: Record<string, string | undefined>) {
  const db = openDb(o.db);
  const specName =
    existsSync(join(SPECS, `${name}.ts`)) || existsSync(resolve(name))
      ? (await loadSpec(name)).spec.name
      : name;
  const rows = db
    .prepare(
      `SELECT id, started_at, seed, cases, matches, ts_ns_per_op, rb_ns_per_op, git_sha, git_dirty
      FROM runs WHERE spec = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(specName, Number(o.limit ?? 20)) as unknown as RunRow[];
  console.log(`${specName}: ${rows.length} run(s)`);
  for (const r of rows.reverse()) {
    const ratio =
      r.ts_ns_per_op && r.rb_ns_per_op ? `${(r.ts_ns_per_op / r.rb_ns_per_op).toFixed(2)}x` : "-";
    console.log(
      `  #${r.id}  ${r.started_at.slice(0, 19)}  ${String(r.git_sha ?? "").slice(0, 10)}${r.git_dirty ? "+" : " "}  ` +
        `${r.matches}/${r.cases} match  ts ${fmtNs(r.ts_ns_per_op)}  rb ${fmtNs(r.rb_ns_per_op)}  ts/rb ${ratio}  seed ${r.seed}`,
    );
  }
  db.close();
}

function cmdShow(id: string, o: Record<string, string | undefined>) {
  const db = openDb(o.db);
  const run = db.prepare("SELECT * FROM runs WHERE id = ?").get(Number(id)) as RunRow | undefined;
  if (!run) throw new Error(`no run #${id}`);
  console.log(
    `#${run.id} ${run.spec} seed ${run.seed}  ${run.matches}/${run.cases} match  ${run.git_sha ?? ""}`,
  );
  const rows = (o.status
    ? db
        .prepare("SELECT * FROM cases WHERE run_id = ? AND status = ? ORDER BY idx")
        .all(run.id, o.status)
    : db
        .prepare("SELECT * FROM cases WHERE run_id = ? AND status != 'match' ORDER BY idx")
        .all(run.id)) as unknown as CaseRow[];
  for (const c of rows) {
    console.log(`  ${c.idx} [${c.status}] (${inputText(JSON.parse(c.input))})`);
    console.log(`      ts: ${c.ts_error ? `raise ${c.ts_error}` : c.ts_inspect}`);
    console.log(`      rb: ${c.rb_error ? `raise ${c.rb_error}` : c.rb_inspect}`);
  }
  db.close();
}

async function cmdCoverage(o: Record<string, string | boolean | undefined>) {
  const { rows, stale } = await coverage(resolve(HERE, ".."));
  const files = new Map<string, typeof rows>();
  for (const r of rows) files.set(r.file, [...(files.get(r.file) ?? []), r]);
  for (const [file, rs] of files) {
    const n = (s: string) => rs.filter((r) => r.status === s).length;
    const shown = o.uncovered ? rs.filter((r) => r.status === "uncovered") : rs;
    if (!shown.length) continue;
    console.log(`${file}  ${n("covered")}/${rs.length} covered, ${n("excluded")} excluded`);
    for (const r of shown) console.log(`  ${r.status.padEnd(9)}  ${r.name}`);
  }
  const total = (s: string) => rows.filter((r) => r.status === s).length;
  console.log(
    `\n${rows.length} cited exports: ${total("covered")} covered, ${total("excluded")} excluded, ${total("uncovered")} uncovered`,
  );
  for (const k of stale) console.log(`stale coverage-exclude.json entry: ${k}`);
  if (stale.length) process.exitCode = 1;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      seed: { type: "string" },
      count: { type: "string" },
      iterations: { type: "string" },
      show: { type: "string" },
      limit: { type: "string" },
      status: { type: "string" },
      db: { type: "string" },
      uncovered: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [cmd, ...rest] = positionals;
  const o = values as Record<string, string | undefined>;
  if (values.help || !cmd) return console.log(USAGE);
  if (cmd === "list") {
    for (const f of specFiles())
      console.log(`  ${basename(f, ".ts").padEnd(24)} ${(await loadSpec(f)).spec.name}`);
  } else if (cmd === "run") await cmdRun(rest.length ? rest : specFiles(), o);
  else if (cmd === "history") await cmdHistory(rest[0], o);
  else if (cmd === "show") cmdShow(rest[0], o);
  else if (cmd === "coverage") await cmdCoverage(values);
  else console.log(USAGE);
}

await main();
