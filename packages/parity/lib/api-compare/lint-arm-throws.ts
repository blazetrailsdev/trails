#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the missing-`throw` arm ratchet (RFC 0113). Fails on:
 *
 *   - GROWTH — a gated package's missing-`throw` row count rose above its
 *     committed mark, in the package total or in any one TS file. The fix is to
 *     raise what Rails raises, where Rails raises it, never to raise the mark;
 *   - UNMEASURED — a gated package the run never reported, which would
 *     otherwise disarm the gate silently;
 *   - STALE — a mark left ABOVE the measurement. Narrow it in the same PR that
 *     restored the raise with `pnpm parity:api:arms:throws:tighten`, which
 *     writes each dimension DOWN and never up. There is no reseed — the same
 *     rule the call baselines carry, for the same reason: a whole-file rewrite
 *     buries the one row you meant to retire.
 *
 * The other four arm tokens — `if`, `loop`, `try`, `rescue` — are report-only
 * and stay that way: `if` alone is 1,891 of the 2,141 rows and measured 70%
 * non-real. See arm-throw-mark.ts for the stratified noise-floor read this gate
 * rests on, and the tasks repo's `archive/trails-docs/infrastructure/arm-mismatch-noise-floor.md` for the record.
 *
 * Usage:
 *   pnpm tsx packages/parity/lib/api-compare/lint-arm-throws.ts            # gate (CI)
 *   pnpm tsx packages/parity/lib/api-compare/lint-arm-throws.ts --tighten  # narrow marks
 *
 * Run `pnpm parity:api --calls` first: the gate refuses an output/call-skeletons.json
 * that is missing or older than the sources, unless API_COMPARE_ALLOW_STALE_BUILD=1.
 *
 * Hard rules: no node:* imports, async fs only, no third-party runtime deps.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { OUTPUT_DIR } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { scopeMismatch, scopeOf, scopedMarks } from "./scope.js";
import { compareArms, staleArmReceipts, type SkeletonArtifact } from "./report-arms.js";
import { TAG as INVENTED_ARM_TAG } from "./invented-arm-tags.js";
import { staleMarkFailure } from "./param-name-mark.js";
import { loadLedgerScope, renderSkipped, skipLedgered } from "./bump-ledger.js";
import {
  GATED_TOKEN,
  MARK_GATE,
  exceedances,
  loadMarks,
  measure,
  staleMarks,
  tightened,
  unmarkedPackages,
  unmeasuredPackages,
  writeMarks,
} from "./arm-throw-mark.js";

/** What a new finding is told to do; `parity explain` prints it too. */
export const FIX =
  "A Rails body that raises and a port that does not is a real divergence 9 times\n" +
  "in 10 (RFC 0113's stratified noise floor). Raise the same error class, with the\n" +
  "same message, at the same site — never raise the mark:\n" +
  "  pnpm tsx packages/parity/lib/api-compare/report-arms.ts --report --direction=missing --token=throw\n";

export const description = "gate the missing-throw arm ratchet (--tighten narrows the marks)";

const ARTIFACT_PATH = path.join(OUTPUT_DIR, "call-skeletons.json");

async function readArtifact(): Promise<SkeletonArtifact> {
  return JSON.parse(await fs.readFile(ARTIFACT_PATH, "utf-8")) as SkeletonArtifact;
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const unreadable = await unreadableArtifactMessage(
    "arm-throw gate",
    ARTIFACT_PATH,
    process.env,
    "pnpm parity:api --calls",
  );
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const artifact = await readArtifact();

  if (scope !== null) {
    const mismatch = scopeMismatch("arm-throw gate", artifact.packages, scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const absent = scope === null ? unmeasuredPackages(artifact.packages) : [];
  if (absent.length > 0) {
    console.error(
      `\narm-throw gate: gated package(s) not measured: ${absent.join(", ")}.\n` +
        "The gate would pass on bodies it never looked at. Regenerate:\n" +
        "  API_COMPARE_FORCE=1 pnpm parity:api --calls\n",
    );
    return 1;
  }

  const staleReceipts = [
    ...artifact.skeletons.flatMap((s) =>
      staleArmReceipts(s).map((token) => `${s.package}/${s.tsFile} ${s.tsName}: ${token}`),
    ),
    ...(artifact.uncomparedArmTags ?? []).map(
      (t) => `${t.package}/${t.tsFile} ${t.tsName}: ${t.call} (declaration not compared)`,
    ),
  ];
  if (!tighten && staleReceipts.length > 0) {
    console.error(
      `\narm-throw gate: ${staleReceipts.length} STALE ${INVENTED_ARM_TAG} receipt(s).\n` +
        "Each names an arm or call the body no longer adds to Rails'. Delete the tag:\n",
    );
    for (const line of staleReceipts) console.error(`  - ${line}`);
    return 1;
  }

  const committed = await loadMarks();
  const unmarked = unmarkedPackages(committed);
  if (unmarked.length > 0) {
    console.error(
      `\narm-throw gate: gated package(s) carry no committed mark: ${unmarked.join(", ")}.\n` +
        "A gated package with no mark is skipped by every comparison, so gating it\n" +
        "unseeded disarms rather than half-enables.\n",
    );
    return 1;
  }

  const marks = scopedMarks(committed, scope);
  const ledger = await loadLedgerScope();
  const { counted, skipped } = skipLedgered(
    artifact.skeletons.flatMap((s) => compareArms(s) ?? []),
    ledger.pair,
  );
  console.log(
    renderSkipped("arm-throw gate", skipped.filter((r) => r.missing.includes(GATED_TOKEN)).length),
  );
  const current = measure(counted);
  const measured = measure([...counted, ...skipped]);
  const grew = exceedances(marks, current);
  const stale = staleMarks(marks, measured);

  if (tighten) {
    if (grew.length > 0) {
      console.error(
        "\narm-throw gate: refusing to tighten while the mark is EXCEEDED — " +
          "`--tighten` only narrows.\nRestore the raise first, then re-run.\n",
      );
      return 1;
    }
    await writeMarks(tightened(marks, measured));
    console.log(
      `Wrote each package's ${MARK_GATE}-mark.json: narrowed ${stale.length} dimension(s).`,
    );
    return 0;
  }

  if (grew.length > 0) {
    console.error(`\narm-throw gate: ${grew.length} dimension(s) GREW past the committed mark.`);
    console.error(FIX);
    for (const v of grew) {
      console.error(`  + ${v.package}  ${v.dimension}: mark ${v.mark} → current ${v.current}`);
    }
    return 1;
  }

  const staleFailure = staleMarkFailure("arm-throw gate", "parity:api:arms:throws:tighten", stale);
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  const summary = Object.entries(current)
    .filter(([, m]) => m.total > 0)
    .map(([name, m]) => `${name} ${m.total}/${marks[name].total}`)
    .join("; ");
  console.log(`arm-throw gate: OK (${summary})`);
  return 0;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  const argv = process.argv.slice(2);
  const code = await main(argv);
  process.exit(code);
}

void runAsScript();
