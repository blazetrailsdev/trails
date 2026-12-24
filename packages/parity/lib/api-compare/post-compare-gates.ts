/**
 * Runs the post-compare gates that read `ts-api.json` / `rails-api.json` in
 * one process, parsing each manifest once instead of once per gate. Each gate
 * keeps its own CLI (`pnpm parity:*` is unchanged); this answers each one's
 * pass or fail under its own name.
 *
 *   tsx packages/parity/lib/api-compare/post-compare-gates.ts [--package <pkg>] [<gate script> ...]
 *
 * With no gate script named, every gate runs.
 */
import * as path from "path";
import { fileURLToPath } from "url";
import { loadManifests, type Manifests } from "./manifests.js";
import { main as callArgs } from "./lint-call-args.js";
import { main as extraTags } from "./extra-surface.js";
import { main as namingShape } from "./lint-naming-shape.js";
import { main as extraRatchet } from "./lint-extra-surface-ratchet.js";
import { main as inlinedFrom } from "./lint-inlined-from.js";
import { main as unexported } from "./lint-unexported.js";
import { main as voidReturns } from "./report-void-returns.js";

type Gate = (argv: string[], manifests: Manifests) => Promise<number>;

/**
 * Each gate's script, entry, the arguments its CI step passes, and whether it takes `--package`.
 * The extra-surface report and ratchet fold `classMethods` into the Ruby manifest they are given, so
 * each gets a copy. The naming-shape gate answers a line and throws on failure.
 */
export const GATES: readonly [string, Gate, string[], boolean][] = [
  [
    "extra-surface.ts",
    (argv, manifests) => extraTags(argv, { ...manifests, ruby: structuredClone(manifests.ruby) }),
    [],
    true,
  ],
  ["lint-call-args.ts", callArgs, ["--no-regen"], true],
  [
    "lint-extra-surface-ratchet.ts",
    (argv, manifests) =>
      extraRatchet(argv, { ...manifests, ruby: structuredClone(manifests.ruby) }),
    ["--no-tags"],
    true,
  ],
  ["report-void-returns.ts", voidReturns, ["--gate"], true],
  ["lint-unexported.ts", unexported, [], true],
  ["lint-inlined-from.ts", inlinedFrom, [], false],
  [
    "lint-naming-shape.ts",
    async (argv, manifests) => {
      console.log(await namingShape(argv, manifests));
      return 0;
    },
    [],
    false,
  ],
];

export async function runGates(
  argv: string[],
  manifests: Manifests,
): Promise<{ name: string; code: number; seconds: number }[]> {
  const at = argv.indexOf("--package");
  const scope = at === -1 ? [] : ["--package", argv[at + 1]];
  const named = argv
    .filter((arg, i) => !arg.startsWith("--") && (at === -1 || i !== at + 1))
    .map((arg) => path.basename(arg));
  const unknown = named.filter((script) => !GATES.some(([name]) => name === script));
  if (unknown.length > 0) throw new Error(`post-compare gates: no gate ${unknown.join(", ")}`);
  const results = [];
  for (const [name, gate, args, scoped] of GATES) {
    if (named.length > 0 && !named.includes(name)) continue;
    console.log(`--- ${name} ---`);
    const start = performance.now();
    const code = await gate(scoped ? [...args, ...scope] : args, manifests).catch(
      (error: unknown) => {
        console.error(error);
        return 1;
      },
    );
    const seconds = (performance.now() - start) / 1000;
    console.log(
      `${name}: ${code === 0 ? "passed" : `FAILED (exit ${code})`} in ${seconds.toFixed(1)}s`,
    );
    results.push({ name, code, seconds });
  }
  return results;
}

async function main(argv: string[]): Promise<number> {
  const results = await runGates(argv, await loadManifests());
  const failed = results.filter((r) => r.code !== 0).map((r) => r.name);
  if (failed.length > 0) console.error(`post-compare gates failed: ${failed.join(", ")}`);
  return failed.length > 0 ? 1 : 0;
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "")) {
  process.exitCode = await main(process.argv.slice(2));
}
