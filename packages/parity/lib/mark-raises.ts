/**
 * The only-shrink contract of the committed marks themselves.
 *
 * Every ratchet gate asks whether its measurement is at or under the committed
 * mark, so a mark raised by hand passes: a higher ceiling is never exceeded by
 * a measurement that already passed. This gate compares each register in
 * {@link REGISTERS} with its own copy at the merge-base with `origin/main` and
 * fails when a counter rose. It reads git alone and no measurement.
 *
 * A `parity/*-pending.json` register is a list of names, each its own key: one
 * added to a list the base holds is a raise, whatever left it.
 *
 * A removed register or key is not a raise. A new one is, from 0, where the gate
 * reads an absent key as 0: a package's row in `ZERO_WITHOUT_A_ROW`, and a
 * `byFile` row of a package the register already holds. A moved file is no
 * raise: its new row takes the count of an old one that left. Elsewhere a gate
 * demands the row, so a new one enrolls a package.
 *
 * A raise that is right (RFC 0105 had to seed marks that had never been
 * measured) is receipted by a trailer in a commit of the branch, printed for
 * each raise:
 *
 *   Raises-mark: <register> <key> <new value> <reason>
 *
 * It names the exact new value, so it excuses that raise and no later one, and
 * it is out of range once the branch merges: there is no list to leave a row in.
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as path from "path";
import { promisify } from "util";
import { ROOT_DIR } from "./root.js";

export const description = "gate the committed marks against a raise since the merge-base";

/** The git pathspecs of every register whose counters only shrink. */
export const REGISTERS: readonly string[] = [
  ":(glob)**/parity/*-mark.json",
  ":(glob)**/parity/call-mismatches-unreviewed/**/*.json",
  ":(glob)packages/parity/eslint/*-mark.json",
  ":(glob)parity/*-pending.json",
];

const ZERO_WITHOUT_A_ROW: ReadonlySet<string> = new Set([
  "ambiguous-parent-mark.json",
  "arity-mark.json",
  "dead-port-mark.json",
  "optional-call-mark.json",
  "predicate-kind-mark.json",
  "promise-count-mark.json",
  "rails-test-name-parity-mark.json",
  "returns-block-mark.json",
  "scoped-verdicts-mark.json",
  "unexported-mark.json",
  "visibility-mark.json",
]);

const FIXTURES = ":(exclude,glob)**/test/fixtures/**";

export interface Raise {
  register: string;
  key: string;
  base: number;
  current: number;
}

const PENDING = /-pending\.json$/;

function countersOf(register: string, value: unknown): Map<string, number> {
  if (!PENDING.test(register) || !Array.isArray(value)) return counters(value);
  return new Map(value.map((name) => [String(name), 1]));
}

/** Each counter of a register by its dotted path. A list counts its rows. */
export function counters(value: unknown, key = ""): Map<string, number> {
  if (typeof value === "number") return new Map([[key, value]]);
  if (Array.isArray(value)) return new Map([[key, value.length]]);
  if (typeof value !== "object" || value === null) return new Map();
  return new Map(
    Object.entries(value).flatMap(([k, v]) => [...counters(v, key === "" ? k : `${key}.${k}`)]),
  );
}

function readAsZero(register: string, key: string, before: ReadonlyMap<string, number>): boolean {
  const [pkg, file] = key.split(".byFile.");
  if (file !== undefined) return before.has(`${pkg}.total`);
  if (register.includes("/call-mismatches-unreviewed/")) return true;
  return ZERO_WITHOUT_A_ROW.has(path.basename(register));
}

function fileGroup(register: string, key: string): string | null {
  if (key.includes(".byFile.")) return key.split(".byFile.")[0];
  return path.basename(register) === "rails-test-name-parity-mark.json" ? "" : null;
}

function withoutMoves(added: Raise[], left: ReadonlyMap<string, number>): Raise[] {
  const gone = [...left];
  return added
    .sort((a, b) => b.current - a.current)
    .filter(({ register, key, current }) => {
      const group = fileGroup(register, key);
      if (group === null) return true;
      const from = gone.findIndex(([k, n]) => fileGroup(register, k) === group && n >= current);
      if (from >= 0) gone.splice(from, 1);
      return from < 0;
    });
}

/** The counters of `register` above their value in `base`, which is `{}` for a new register. */
export function raises(register: string, base: unknown, current: unknown): Raise[] {
  const before = countersOf(register, base);
  const now = countersOf(register, current);
  const enrolled = PENDING.test(register) && Array.isArray(base);
  const raised: Raise[] = [];
  const added: Raise[] = [];
  for (const [key, count] of now) {
    const was = before.get(key);
    const raise = { register, key, base: was ?? 0, current: count };
    if (count <= raise.base) continue;
    if (was !== undefined) raised.push(raise);
    else if (enrolled || readAsZero(register, key, before)) added.push(raise);
  }
  const left = new Map([...before].filter(([key]) => !now.has(key)));
  return [...raised, ...withoutMoves(added, left)];
}

/** Whether a `Raises-mark:` trailer in `messages` receipts this exact raise, with a reason. */
export function isReceipted(raise: Raise, messages: string): boolean {
  const claim = `Raises-mark: ${raise.register} ${raise.key} ${raise.current} `;
  return messages
    .split("\n")
    .some((line) => line.startsWith(claim) && /\w/.test(line.slice(claim.length)));
}

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, { cwd, maxBuffer: 1 << 28 });
  return stdout;
}

export async function main(argv: readonly string[] = [], cwd = ROOT_DIR): Promise<string> {
  const i = argv.indexOf("--base");
  if (i >= 0 && argv[i + 1] === undefined) throw new Error("usage: --base <ref>");
  const baseBranch = i >= 0 ? argv[i + 1] : "origin/main";
  const ref = (await git(["merge-base", baseBranch, "HEAD"], cwd)).trim();
  const registersOf = async (filter: string): Promise<string[]> => {
    const options = ["--name-only", "--no-renames", `--diff-filter=${filter}`, "-z"];
    const diff = ["diff", ...options, ref, "--", ...REGISTERS, FIXTURES];
    return (await git(diff, cwd)).split("\0").filter(Boolean);
  };
  const added = new Set(await registersOf("A"));
  const changed = [...(await registersOf("M")), ...added];
  const raised: Raise[] = [];
  for (const register of changed) {
    const base: unknown = added.has(register)
      ? {}
      : JSON.parse(await git(["show", `${ref}:${register}`], cwd));
    const current: unknown = JSON.parse(await fs.readFile(path.join(cwd, register), "utf8"));
    raised.push(...raises(register, base, current));
  }
  const messages = await git(["log", "--format=%B", `${ref}..HEAD`], cwd);
  const unreceipted = raised.filter((raise) => !isReceipted(raise, messages));
  if (unreceipted.length > 0) {
    throw new Error(
      `mark gate: ${unreceipted.length} committed counter(s) above their value at ${baseBranch} ` +
        `(${ref.slice(0, 10)}). A mark only shrinks: fix the code, never the mark.\n` +
        unreceipted.map((r) => `  ${r.register} ${r.key}: ${r.base} → ${r.current}`).join("\n") +
        "\nWhere the old value was never a measurement, receipt the raise in a commit message " +
        "on this branch, one line each:\n" +
        unreceipted
          .map((r) => `  Raises-mark: ${r.register} ${r.key} ${r.current} <reason>`)
          .join("\n"),
    );
  }
  const receipted = raised.map(
    (r) => `\n  receipted: ${r.register} ${r.key}: ${r.base} → ${r.current}`,
  );
  return `mark gate: OK (${changed.length} register(s) changed since ${ref.slice(0, 10)})${receipted.join("")}`;
}
