#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the ambiguous-parent ratchet (RFC 0126). Fails when a package's
 * unresolved inheritance-edge count rises above its committed mark. The fix is
 * to make `extract-ts-api.ts` record a declaring file for the edge, never to
 * raise the mark. It also fails on a mark left ABOVE the measurement — narrow
 * it in the same PR with `--tighten`, which writes DOWN and never up.
 *
 * Usage:
 *   pnpm tsx packages/parity/lib/api-compare/lint-ambiguous-parents.ts            # gate
 *   pnpm tsx packages/parity/lib/api-compare/lint-ambiguous-parents.ts --tighten  # narrow
 *
 * Run `pnpm parity:api` first so output/ambiguous-parents.json is fresh.
 *
 * Hard rules: no node:* imports, async fs only, no third-party runtime deps.
 */

import { unreadableArtifactMessage } from "./gate-regen.js";
import { isCount, readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { parityConfig } from "../root.js";
import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { OUTPUT_DIR } from "./config.js";
import { staleMarkFailure } from "./param-name-mark.js";
import { scopeMismatch, scopeOf, scopedMarks } from "./scope.js";

export const description = "gate the ambiguous-parent ratchet (--tighten narrows the marks)";

/** The gate key of each package's `ambiguous-parent-mark.json`. */
export const MARK_GATE = "ambiguous-parent";

/** Ambiguous parent names per package, as the artifact carries them. */
export type AmbiguousParentCounts = Record<string, number>;

export interface MarkViolation {
  package: string;
  mark: number;
  current: number;
}

/** Every package that grew past its mark. Empty means the gate passes. A
 *  package with no committed mark is held to zero: a package appearing for the
 *  first time is exactly the silent growth this gate exists to catch. */
export function exceedances(
  marks: AmbiguousParentCounts,
  current: AmbiguousParentCounts,
): MarkViolation[] {
  const out: MarkViolation[] = [];
  for (const [pkg, count] of Object.entries(current)) {
    const mark = marks[pkg] ?? 0;
    if (count > mark) out.push({ package: pkg, mark, current: count });
  }
  return out;
}

/** Marks sitting ABOVE the measurement, which the gate fails on through
 *  `staleMarkFailure`: slack lets a regression of that size pass. */
export function staleMarks(
  marks: AmbiguousParentCounts,
  current: AmbiguousParentCounts,
): MarkViolation[] {
  const out: MarkViolation[] = [];
  for (const [pkg, mark] of Object.entries(marks)) {
    const count = current[pkg] ?? 0;
    if (count < mark) out.push({ package: pkg, mark, current: count });
  }
  return out;
}

/** Write each mark DOWN to `current`. Only-shrink by construction: a package
 *  that grew keeps its committed value, so `--tighten` can never launder a
 *  regression into the mark the way a reseed would. */
export function tightened(
  marks: AmbiguousParentCounts,
  current: AmbiguousParentCounts,
): AmbiguousParentCounts {
  const next: AmbiguousParentCounts = {};
  for (const pkg of Object.keys(marks).sort()) {
    const narrowed = Math.min(marks[pkg], current[pkg] ?? 0);
    if (narrowed > 0) next[pkg] = narrowed;
  }
  return next;
}

export async function loadMarks(): Promise<AmbiguousParentCounts> {
  return readPackageMarks(MARK_GATE, isCount, parityConfig);
}

export async function writeMarks(
  marks: AmbiguousParentCounts,
  governed: readonly string[] = Object.keys(marks),
): Promise<void> {
  await writePackageMarks(MARK_GATE, marks, parityConfig, governed);
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const artifact = path.join(OUTPUT_DIR, "ambiguous-parents.json");
  const unreadable = await unreadableArtifactMessage(
    "ambiguous-parent gate",
    artifact,
    process.env,
  );
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const current = JSON.parse(await fs.readFile(artifact, "utf-8")) as AmbiguousParentCounts;
  if (scope !== null) {
    const comparison = path.join(OUTPUT_DIR, "api-comparison.json");
    const { results } = JSON.parse(await fs.readFile(comparison, "utf-8")) as {
      results: { package: string }[];
    };
    const measured = results.map((r) => r.package);
    const mismatch = scopeMismatch("ambiguous-parent gate", measured, scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const marks = scopedMarks(await loadMarks(), scope);
  const grew = exceedances(marks, current);
  const stale = staleMarks(marks, current);

  if (tighten) {
    if (grew.length > 0) {
      console.error(
        "\nambiguous-parent gate: refusing to tighten while the mark is EXCEEDED — " +
          "`--tighten` only narrows.\n",
      );
      return 1;
    }
    await writeMarks(tightened(marks, current), Object.keys(marks));
    console.log(
      `Wrote each package's ${MARK_GATE}-mark.json: narrowed ${stale.length} package(s).`,
    );
    return 0;
  }

  if (grew.length > 0) {
    console.error(
      `\nambiguous-parent gate: ${grew.length} package(s) GREW past the committed mark.\n` +
        "An unresolved parent drops the inheritance edge entirely, so the methods trails\n" +
        "answers through it read as missing. Record the edge's declaring file in\n" +
        "extract-ts-api.ts rather than raising the mark.\n",
    );
    for (const v of grew) console.error(`  + ${v.package}: mark ${v.mark} → current ${v.current}`);
    return 1;
  }

  const staleFailure = staleMarkFailure(
    "ambiguous-parent gate",
    "parity:api:parents:tighten",
    stale.map((v) => ({ ...v, dimension: "total" })),
  );
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  console.log("ambiguous-parent gate: OK");
  return 0;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  const argv = process.argv.slice(2);
  process.exit(await main(argv));
}

void runAsScript();
