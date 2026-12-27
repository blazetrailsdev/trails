#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the arity ratchet (RFC 0423). A matched pair whose Ruby and TS
 * positional-argument ranges do not overlap (arity.ts) takes a different number
 * of arguments than Rails' method does.
 *
 * Same contract as the parameter-name mark (lint-param-names.ts), whose mark
 * module this reuses over its own file: a committed per-package, per-Ruby-file
 * count, CI failing on ANY increase and on a mark left above the measurement,
 * `--tighten` narrowing and never widening, and no reseed. It holds every
 * compared package, one with no mark to zero.
 *
 * Usage:
 *   pnpm parity:api:arity            # gate (CI)
 *   pnpm parity:api:arity:tighten    # narrow marks
 *
 * Run `pnpm parity:api` first so output/arity-mismatches.json is fresh.
 *
 * Hard rules: no node:* imports, async fs only, no third-party runtime deps.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { parityConfig } from "../root.js";
import { readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { loadLedgerScope, renderSkipped } from "./bump-ledger.js";
import { OUTPUT_DIR, PACKAGES } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import {
  exceedances,
  ledgeredMeasure,
  staleMarkFailure,
  staleMarks,
  tightened,
  unmeasuredPackages,
  type MeasuredRow,
  type PackageMark,
} from "./param-name-mark.js";
import { scopeMismatch, scopeOf } from "./scope.js";

export const FIX =
  "The port takes a different number of positional arguments than Rails' method.\n" +
  "Give it Rails' parameters, in Rails' order and with Rails' defaults, rather than\n" +
  "raising the mark:\n" +
  "  pnpm parity:api --package <pkg> --arity\n";

export const description = "gate the arity ratchet (--tighten narrows the marks)";

/** The gate key of each package's `arity-mark.json`. */
export const ARITY_MARK_GATE = "arity";

interface ArityArtifact {
  packages: string[];
  mismatches: (MeasuredRow & {
    rubyName: string;
    tsFile: string;
    tsName: string;
    rubySig: string;
    tsSig: string;
  })[];
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const gated = scope === null ? PACKAGES : [scope];
  const file = path.join(OUTPUT_DIR, "arity-mismatches.json");
  const unreadable = await unreadableArtifactMessage("arity gate", file, process.env);
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const artifact = JSON.parse(await fs.readFile(file, "utf-8")) as ArityArtifact;

  const mismatch = scope === null ? null : scopeMismatch("arity gate", artifact.packages, scope);
  if (mismatch !== null) {
    console.error(mismatch);
    return 1;
  }
  const absent = unmeasuredPackages(artifact.packages, gated);
  if (absent.length > 0) {
    console.error(
      `\narity gate: package(s) not measured: ${absent.join(", ")}.\n` +
        "Regenerate:  API_COMPARE_FORCE=1 pnpm parity:api\n",
    );
    return 1;
  }

  const committed = await readPackageMarks<PackageMark>(ARITY_MARK_GATE, parityConfig);
  const marks = Object.fromEntries(
    gated.map((name) => [name, committed[name] ?? { total: 0, byFile: {} }]),
  );
  const ledger = await loadLedgerScope();
  const { current, measured, counted, skipped } = ledgeredMeasure(
    artifact.mismatches,
    ledger.signaturePair,
    gated,
  );
  console.log(renderSkipped("arity gate", skipped));
  const grew = exceedances(marks, current, gated);
  const stale = staleMarks(marks, measured, gated);

  if (tighten) {
    if (grew.length > 0) {
      console.error("\narity gate: refusing to tighten while the mark is EXCEEDED.\n");
      return 1;
    }
    const narrowed = Object.entries(tightened(marks, measured, gated));
    await writePackageMarks(
      ARITY_MARK_GATE,
      Object.fromEntries(narrowed.filter(([, mark]) => mark.total > 0)),
      parityConfig,
      gated,
    );
    console.log(
      `Wrote each package's ${ARITY_MARK_GATE}-mark.json: narrowed ${stale.length} dimension(s).`,
    );
    return 0;
  }

  if (grew.length > 0) {
    console.error(`\narity gate: ${grew.length} dimension(s) GREW past the committed mark.`);
    console.error(FIX);
    for (const v of grew) {
      console.error(`  + ${v.package}  ${v.dimension}: mark ${v.mark} → current ${v.current}`);
      for (const row of counted) {
        if (row.package === v.package && row.rubyFile === v.dimension) {
          console.error(
            `      ${row.rubyName}${row.rubySig} → ${row.tsFile} ${row.tsName}${row.tsSig}`,
          );
        }
      }
    }
    return 1;
  }

  const staleFailure = staleMarkFailure("arity gate", "parity:api:arity:tighten", stale);
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  const total = Object.values(current).reduce((n, m) => n + m.total, 0);
  console.log(`arity gate: OK (${total} mismatch(es) under the mark)`);
  return 0;
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
