/**
 * The only-shrink contract of the committed marks themselves.
 *
 * Every ratchet gate asks whether its measurement is at or under the committed
 * mark, so a mark raised by hand passes: a higher ceiling is never exceeded by
 * a measurement that already passed. This gate compares each register in
 * {@link REGISTERS} with its own copy at the merge-base with `origin/main` and
 * fails when a counter rose. It reads git alone and no measurement.
 *
 * A new register or key is not a raise, and nor is a removed one.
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
  "packages/parity/eslint/no-ruby-compat-reimplementation-mark.json",
];

const FIXTURES = ":(exclude,glob)**/test/fixtures/**";

export interface Raise {
  register: string;
  key: string;
  base: number;
  current: number;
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

/** The counters of `register` above their value in `base`; a key `base` lacks is new. */
export function raises(register: string, base: unknown, current: unknown): Raise[] {
  const before = counters(base);
  return [...counters(current)].flatMap(([key, now]) => {
    const was = before.get(key);
    return was !== undefined && now > was ? [{ register, key, base: was, current: now }] : [];
  });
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
  const diff = ["diff", "--name-only", "--no-renames", "--diff-filter=M", "-z", ref, "--"];
  const changed = (await git([...diff, ...REGISTERS, FIXTURES], cwd)).split("\0").filter(Boolean);
  const raised: Raise[] = [];
  for (const register of changed) {
    const base: unknown = JSON.parse(await git(["show", `${ref}:${register}`], cwd));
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
