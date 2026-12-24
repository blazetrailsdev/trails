#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the block-parameter ratchet (RFC 0156). A Ruby method that takes
 * a block — `&blk`, `yield`, `block_given?` — paired with a TS signature that
 * has no function-typed parameter is a dropped block arm (block-params.ts).
 *
 * Same contract as the parameter-name mark (lint-param-names.ts), whose mark
 * module this reuses over its own file: a committed per-package, per-Ruby-file
 * count, CI failing on ANY increase and on a mark left above the measurement,
 * `--tighten` narrowing and never widening, and no reseed.
 *
 * Usage:
 *   pnpm parity:api:blocks            # gate (CI)
 *   pnpm parity:api:blocks:tighten    # narrow marks
 *
 * Run `pnpm parity:api` first so output/block-param-mismatches.json is fresh.
 *
 * Hard rules: no node:* imports, async fs only, no third-party runtime deps.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { OUTPUT_DIR } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { BLOCK_IDIOM } from "./block-params.js";
import { scopeOf } from "./scope.js";
import { loadLedgerScope, renderSkipped } from "./bump-ledger.js";
import {
  GATED_PACKAGES,
  exceedances,
  loadMarks,
  ledgeredMeasure,
  staleMarkFailure,
  staleMarks,
  tightened,
  unmarkedPackages,
  unmeasuredPackages,
  writeMarks,
  type MeasuredRow,
} from "./param-name-mark.js";

/** What a new finding is told to do; `parity explain` prints it too. */
export const FIX = `Rails' method takes a block the port does not. ${BLOCK_IDIOM}\n`;

export const description = "gate the block-parameter ratchet (--tighten narrows the marks)";

/** The gate key of each package's `block-param-mark.json`. */
export const BLOCK_MARK_GATE = "block-param";

interface BlockParamArtifact {
  packages: string[];
  mismatches: (MeasuredRow & { rubyName: string; tsName: string })[];
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const gated = scope === null ? GATED_PACKAGES : GATED_PACKAGES.filter((name) => name === scope);
  const file = path.join(OUTPUT_DIR, "block-param-mismatches.json");
  const unreadable = await unreadableArtifactMessage("block-param gate", file, process.env);
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const artifact = JSON.parse(await fs.readFile(file, "utf-8")) as BlockParamArtifact;

  const absent = unmeasuredPackages(artifact.packages, gated);
  if (absent.length > 0) {
    console.error(
      `\nblock-param gate: gated package(s) not measured: ${absent.join(", ")}.\n` +
        "Regenerate:  API_COMPARE_FORCE=1 pnpm parity:api\n",
    );
    return 1;
  }
  const marks = await loadMarks(BLOCK_MARK_GATE);
  const unmarked = unmarkedPackages(marks, gated);
  if (unmarked.length > 0) {
    console.error(`\nblock-param gate: gated package(s) carry no mark: ${unmarked.join(", ")}.\n`);
    return 1;
  }

  const ledger = await loadLedgerScope();
  const { current, measured, counted, skipped } = ledgeredMeasure(
    artifact.mismatches,
    ledger.signaturePair,
    gated,
  );
  console.log(renderSkipped("block-param gate", skipped));
  const grew = exceedances(marks, current, gated);
  const stale = staleMarks(marks, measured, gated);

  if (tighten) {
    if (grew.length > 0) {
      console.error("\nblock-param gate: refusing to tighten while the mark is EXCEEDED.\n");
      return 1;
    }
    await writeMarks(tightened(marks, measured, GATED_PACKAGES), BLOCK_MARK_GATE);
    console.log(
      `Wrote each package's ${BLOCK_MARK_GATE}-mark.json: narrowed ${stale.length} dimension(s).`,
    );
    return 0;
  }

  if (grew.length > 0) {
    console.error(`\nblock-param gate: ${grew.length} dimension(s) GREW past the committed mark.`);
    console.error(FIX);
    for (const v of grew) {
      console.error(`  + ${v.package}  ${v.dimension}: mark ${v.mark} → current ${v.current}`);
      for (const row of counted) {
        if (row.package === v.package && row.rubyFile === v.dimension) {
          console.error(`      ${row.rubyName} → ${row.tsName}`);
        }
      }
    }
    return 1;
  }

  const staleFailure = staleMarkFailure("block-param gate", "parity:api:blocks:tighten", stale);
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  const total = Object.values(current).reduce((n, m) => n + m.total, 0);
  console.log(`block-param gate: OK (${total} dropped block arm(s) under the mark)`);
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
