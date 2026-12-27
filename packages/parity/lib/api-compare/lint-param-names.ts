#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the parameter-name ratchet (RFC 0126). Fails on:
 *
 *   - GROWTH — a gated package's param-name row count rose above its committed
 *     mark, in the package total or in any one Ruby file. The fix is to spell
 *     the parameter the way Rails does (camelCased per
 *     docs/ruby-ts-conventions.md), never to raise the mark;
 *   - UNMEASURED — a gated package the run never reported, which would
 *     otherwise disarm the gate silently;
 *   - STALE — a mark left ABOVE the measurement. Narrow it in the same PR that
 *     converged the rename with `pnpm parity:api:params:tighten`, which writes
 *     each dimension DOWN and never up. There is no reseed — the same
 * rule the call baselines carry, for the same reason: a whole-file rewrite
 * buries the one row you meant to retire.
 *
 * Usage:
 *   pnpm tsx packages/parity/lib/api-compare/lint-param-names.ts            # gate (CI)
 *   pnpm tsx packages/parity/lib/api-compare/lint-param-names.ts --tighten  # narrow marks
 *
 * Run `pnpm parity:api` first so output/param-name-mismatches.json is fresh.
 *
 * Hard rules: no node:* imports, async fs only, no third-party runtime deps.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { OUTPUT_DIR, PACKAGES } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { scopeOf } from "./scope.js";
import {
  SIGNATURE_ARTIFACTS,
  loadLedgerScope,
  loadLedgers,
  renderSkipped,
  staleSignatureRows,
} from "./bump-ledger.js";
import {
  GATED_PACKAGES,
  MARK_GATE,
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

export const FIX =
  "A parameter keeps the Rails identifier, camelCased (CLAUDE.md, " +
  "docs/ruby-ts-conventions.md).\nRename it rather than raising the mark:\n" +
  "  pnpm parity:api --package <pkg> --params\n";

export const description = "gate the parameter-name ratchet (--tighten narrows the marks)";

interface ParamNameArtifact {
  packages: string[];
  mismatches: (MeasuredRow & { rubyName: string })[];
}

const ARTIFACT_PATH = path.join(OUTPUT_DIR, "param-name-mismatches.json");

async function readArtifact(): Promise<ParamNameArtifact> {
  return JSON.parse(await fs.readFile(ARTIFACT_PATH, "utf-8")) as ParamNameArtifact;
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const unreadable = await unreadableArtifactMessage("param-name gate", ARTIFACT_PATH, process.env);
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const artifact = await readArtifact();
  const gated = scope === null ? GATED_PACKAGES : GATED_PACKAGES.filter((name) => name === scope);

  const absent = unmeasuredPackages(artifact.packages, gated);
  if (absent.length > 0) {
    console.error(
      `\nparam-name gate: gated package(s) not measured: ${absent.join(", ")}.\n` +
        "The gate would pass on signatures it never looked at. Regenerate:\n" +
        "  API_COMPARE_FORCE=1 pnpm parity:api\n",
    );
    return 1;
  }

  const marks = await loadMarks();
  const unmarked = unmarkedPackages(marks, gated);
  if (unmarked.length > 0) {
    console.error(
      `\nparam-name gate: gated package(s) carry no committed mark: ${unmarked.join(", ")}.\n` +
        "A gated package with no mark is skipped by every comparison, so gating it\n" +
        "unseeded disarms rather than half-enables. Seed it from a clean run:\n" +
        "  pnpm parity:api --package <pkg> --params\n",
    );
    return 1;
  }

  const ledger = await loadLedgerScope();
  const { current, measured, skipped } = ledgeredMeasure(
    artifact.mismatches,
    ledger.signaturePair,
    gated,
  );
  console.log(renderSkipped("param-name gate", skipped));
  const signatures = await Promise.all(
    SIGNATURE_ARTIFACTS.map(
      async (name) =>
        JSON.parse(await fs.readFile(path.join(OUTPUT_DIR, name), "utf-8")) as ParamNameArtifact,
    ),
  );
  const compared = scope === null ? PACKAGES : [scope];
  const staleSignatures = staleSignatureRows(
    [...(await loadLedgers()).values()].flat().filter((r) => compared.includes(r.package)),
    signatures.flatMap((a) => a.mismatches),
  );
  if (staleSignatures.length > 0) {
    console.error(
      `\nparam-name gate: ${staleSignatures.length} STALE signature ledger row(s): the port's ` +
        "signature now agrees with Rails. Delete each from vendor/<source>/bump-ledger/pairs/<package>.json:\n" +
        staleSignatures.map((r) => `  - ${r.package} ${r.rubyFile}:${r.rubyName}`).join("\n"),
    );
    return 1;
  }
  const grew = exceedances(marks, current, gated);
  const stale = staleMarks(marks, measured, gated);

  if (tighten) {
    if (grew.length > 0) {
      console.error(
        "\nparam-name gate: refusing to tighten while the mark is EXCEEDED — " +
          "`--tighten` only narrows.\nRestore Rails' spelling first, then re-run.\n",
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
    console.error(`\nparam-name gate: ${grew.length} dimension(s) GREW past the committed mark.`);
    console.error(FIX);
    for (const v of grew) {
      console.error(`  + ${v.package}  ${v.dimension}: mark ${v.mark} → current ${v.current}`);
    }
    return 1;
  }

  const staleFailure = staleMarkFailure("param-name gate", "parity:api:params:tighten", stale);
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  const summary = Object.entries(current)
    .map(([name, m]) => `${name} ${m.total}/${marks[name].total}`)
    .join("; ");
  console.log(`param-name gate: OK (${summary})`);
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
