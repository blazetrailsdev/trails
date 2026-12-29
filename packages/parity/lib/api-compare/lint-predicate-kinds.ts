#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the predicate-kind ratchet (RFC 0156). A Ruby predicate `foo?`
 * credited only through the bare candidate `foo`, by a getter or value whose
 * type cannot hold a boolean, is a predicate the port does not answer
 * (compare.ts `predicateKindMismatch`). Fails when a package's count rises above
 * its committed mark, or sits below it; a package with no mark is held to zero.
 *
 * Same contract as the ambiguous-parent mark (lint-ambiguous-parents.ts), whose
 * pure helpers this reuses over its own file: only-shrink, `--tighten` writes
 * DOWN and never up, and there is no reseed.
 *
 * Usage:
 *   pnpm parity:api:predicates            # gate (CI)
 *   pnpm parity:api:predicates:tighten    # narrow marks
 *
 * Run `pnpm parity:api` first so output/api-comparison.json is fresh.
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
import {
  exceedances,
  staleMarks,
  tightened,
  type AmbiguousParentCounts as PackageCounts,
} from "./lint-ambiguous-parents.js";

export const FIX =
  "Answer the Ruby predicate with an `isX` member returning the value Rails does\n" +
  "rather than raising the mark.\n";

export const description = "gate the predicate-kind ratchet (--tighten narrows the marks)";

/** The gate key of each package's `predicate-kind-mark.json`. */
export const PREDICATE_MARK_GATE = "predicate-kind";

interface ApiComparison {
  results: {
    package: string;
    predicateKindMismatches: { rubyFile: string; rubyName: string; tsName: string }[];
  }[];
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const file = path.join(OUTPUT_DIR, "api-comparison.json");
  const unreadable = await unreadableArtifactMessage("predicate-kind gate", file, process.env);
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const { results } = JSON.parse(await fs.readFile(file, "utf-8")) as ApiComparison;
  if (scope !== null) {
    const measured = results.map((r) => r.package);
    const mismatch = scopeMismatch("predicate-kind gate", measured, scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const current: PackageCounts = {};
  for (const r of results) current[r.package] = r.predicateKindMismatches.length;
  const committed = await readPackageMarks(PREDICATE_MARK_GATE, isCount, parityConfig);
  const marks = scopedMarks(committed, scope);
  const grew = exceedances(marks, current);
  const stale = staleMarks(marks, current);

  if (tighten) {
    if (grew.length > 0) {
      console.error("\npredicate-kind gate: refusing to tighten while the mark is EXCEEDED.\n");
      return 1;
    }
    await writePackageMarks(
      PREDICATE_MARK_GATE,
      tightened(marks, current),
      parityConfig,
      Object.keys(marks),
    );
    console.log(
      `Wrote each package's ${PREDICATE_MARK_GATE}-mark.json: narrowed ${stale.length} package(s).`,
    );
    return 0;
  }

  if (grew.length > 0) {
    console.error(
      `\npredicate-kind gate: ${grew.length} package(s) GREW past the committed mark.\n` + FIX,
    );
    for (const v of grew) {
      console.error(`  + ${v.package}: mark ${v.mark} → current ${v.current}`);
      const rows = results.find((r) => r.package === v.package)!.predicateKindMismatches;
      for (const m of rows) console.error(`      ${m.rubyFile} ${m.rubyName} → ${m.tsName}`);
    }
    return 1;
  }

  const staleFailure = staleMarkFailure(
    "predicate-kind gate",
    "parity:api:predicates:tighten",
    stale.map((v) => ({ ...v, dimension: "total" })),
  );
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  console.log("predicate-kind gate: OK");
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
