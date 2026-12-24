#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the extra-surface ratchet (RFC 0117). Fails on:
 *
 *   - GROWTH — a gated package's `novel`, `total`, `noCounterpartFiles` or
 *     `allowed` extra-surface count rose above its committed mark in
 *     extra-surface-mark.json. The fix is to
 *     remove the invented surface (delete it, fold it into the ported method,
 *     or — for a genuine TypeScript shortcoming — tag it `@noRailsEquivalent
 *     <reason>`), never to raise the mark;
 *   - UNMEASURED — a gated package the run never reported, which would
 *     otherwise disarm the gate silently;
 *   - UNRECEIPTED — a tagged-only package measured with any novel surface at
 *     all. Its `novel` is pinned at 0 independently of its mark row, so the
 *     only remedies are a `@noRailsEquivalent` receipt at the declaration or
 *     deleting the name. A rowless package is pinned the same way in `total`
 *     too;
 *   - INTERNAL — a gated package's `@internal` count rose above its mark in
 *     extra-surface-internal-mark.json (RFC 0120), which would be surface
 *     relabelled `@internal` to leave the measured population;
 *   - TAGS — a `@noRailsEquivalent` tag `extra-surface.ts` fails on: one that is
 *     stale, redundant, states no permanence or heads a file Rails has. CI runs
 *     that report as its own step and passes `--no-tags` here, so this gate
 *     answers for it locally;
 *   - STRANDED — a mark row for a rowless package, which carries none by
 *     construction;
 *   - STALE — a mark left ABOVE the current measurement. The mark only
 *     shrinks, so narrow it in the same PR that converged the surface with
 *
 *   pnpm parity:api:extra:tighten
 *
 * which writes each dimension DOWN to the measurement and never up. There is
 * no reseed — the same no-reseed rule the call gates carry, for the same
 * reason: a whole-file rewrite buries the one number you meant to retire.
 *
 * Usage:
 *   pnpm tsx packages/parity/lib/api-compare/lint-extra-surface-ratchet.ts            # gate (CI)
 *   pnpm tsx packages/parity/lib/api-compare/lint-extra-surface-ratchet.ts --tighten  # narrow marks
 *
 * Run `pnpm parity:api` first so output/{rails,ts}-api.json are fresh.
 *
 * Hard rules: no node:* imports, no process.* in the library surface (the CLI
 * entry guard is the sole exception), async fs only, no third-party runtime deps.
 */

import type { Manifests } from "./manifests.js";
import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { OUTPUT_DIR } from "./config.js";
import { staleManifestsMessage } from "./build-freshness.js";
import type { ApiManifest } from "@blazetrails/parity/types";
import { buildReport, loadConcernHooks, tagFailures } from "./extra-surface.js";
import { staleMarkFailure } from "./param-name-mark.js";
import { scopeMismatch, scopeOf, scopedMarks } from "./scope.js";
import {
  loadLedgerScope,
  loadLedgers,
  renderSkipped,
  staleConstantRows,
  withoutRemoved,
} from "./bump-ledger.js";
import {
  GATED_PACKAGES,
  MARK_GATE,
  ROWLESS_PACKAGES,
  TAGGED_ONLY_PACKAGES,
  exceedances,
  incompleteMarks,
  loadMarks,
  measure,
  staleMarks,
  strandedMarks,
  taggedOnlyViolations,
  tightened,
  unmarkedPackages,
  unmeasuredPackages,
  writeMarks,
  INTERNAL_MARK_GATE,
  internalViolations,
  loadInternalMarks,
  measureInternal,
  tightenedInternal,
  writeInternalMarks,
} from "./extra-surface-mark.js";

/** What a new finding is told to do; `parity explain` prints it too. */
export const FIX =
  "Extra surface is public TS with no Ruby counterpart. Delete it, fold it into\n" +
  "the ported method, or — only for a genuine TypeScript shortcoming — tag it\n" +
  "`@noRailsEquivalent <PERMANENT|CONVERGEABLE> <reason>`. Do NOT raise the mark.\n" +
  "`noCounterpartFiles` grew: a new TS file maps onto no Rails file — move its\n" +
  "members to the file mirroring their `.rb`. `allowed` grew: a new receipt —\n" +
  "delete the name rather than tag it.\n" +
  "See the offending names with:\n" +
  "  pnpm parity:api:extra --package <pkg> --novel-only\n";

export const description = "gate the extra-surface ratchet (--tighten narrows the marks)";

async function readManifest(name: string): Promise<ApiManifest> {
  return JSON.parse(await fs.readFile(path.join(OUTPUT_DIR, name), "utf-8")) as ApiManifest;
}

export async function main(argv: string[], manifests?: Manifests): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  const staleManifests = await staleManifestsMessage(process.env);
  if (staleManifests !== null) {
    console.error(`\nextra-surface gate: ${staleManifests}\n`);
    return 1;
  }
  const ruby = manifests?.ruby ?? (await readManifest("rails-api.json"));
  const ts = manifests?.ts ?? (await readManifest("ts-api.json"));
  if (scope !== null) {
    const mismatch = scopeMismatch("extra-surface gate", Object.keys(ts.packages), scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
    if (!(GATED_PACKAGES as readonly string[]).includes(scope)) {
      console.log(`extra-surface gate: ${scope} is not a gated package; nothing to gate.`);
      return 0;
    }
  }
  const inScope = (name: string): boolean => scope === null || name === scope;
  const report = buildReport(ruby, ts, {
    filterPkg: scope,
    excludeGlobs: [],
    novelOnly: false,
    topN: 0,
    concernHooks: await loadConcernHooks(ruby, scope),
  });
  const tags = tighten || argv.includes("--no-tags") ? [] : tagFailures(report);
  for (const failure of tags) console.error(failure);
  const ledgered = withoutRemoved(report.packages, await loadLedgerScope(undefined, ruby));
  console.log(renderSkipped("extra-surface gate", ledgered.skipped));
  const staleConstants = staleConstantRows(
    [...(await loadLedgers()).values()].flat().filter((r) => inScope(r.package)),
    report.packages,
  );
  if (staleConstants.length > 0) {
    console.error(
      `\nextra-surface gate: ${staleConstants.length} STALE constant ledger row(s): the port ` +
        "no longer carries the removed constant. Delete each from vendor/<source>/bump-ledger/pairs/<package>.json:\n" +
        staleConstants.map((r) => `  - ${r.package} ${r.rubyFile}:${r.rubyName}`).join("\n"),
    );
    return 1;
  }
  const current = scopedMarks(measure(ledgered.packages), scope);
  const measured = scopedMarks(measure(report.packages), scope);

  const absent = unmeasuredPackages(current).filter(inScope);
  if (absent.length > 0) {
    console.error(
      `\nextra-surface gate: ${absent.length} gated package(s) not measured: ${absent.join(", ")}.\n` +
        "The manifests cover fewer packages than CI does, so the gate would pass on\n" +
        "surface it never looked at. Regenerate the full surface:\n" +
        "  API_COMPARE_FORCE=1 pnpm parity:api\n",
    );
    return 1;
  }

  const marks = scopedMarks(await loadMarks(), scope);

  const unmarked = unmarkedPackages(marks).filter(inScope);
  if (unmarked.length > 0) {
    console.error(
      `\nextra-surface gate: ${unmarked.length} gated package(s) carry no committed mark: ${unmarked.join(", ")}.\n` +
        "A gated package with no mark is skipped by every comparison, so the gate\n" +
        "would pass on it silently rather than half-enabling. Seed it from a clean\n" +
        "measurement before gating:\n" +
        "  pnpm parity:api:extra --package <pkg>\n",
    );
    return 1;
  }

  const incomplete = incompleteMarks(marks).filter((d) => inScope(d.split(" ")[0]));
  if (incomplete.length > 0) {
    console.error(
      `\nextra-surface gate: ${incomplete.length} gated dimension(s) missing from a committed row: ${incomplete.join(", ")}.\n` +
        "A dimension a row lacks is skipped by every comparison, so the gate would\n" +
        "pass on it silently. Seed it from a clean measurement.\n",
    );
    return 1;
  }

  const stranded = strandedMarks(marks);
  if (stranded.length > 0) {
    console.error(
      `\nextra-surface gate: ${stranded.length} rowless package(s) carry a mark row: ${stranded.join(", ")}.\n` +
        "A rowless package is pinned at novel === 0 AND total === 0 with no row to\n" +
        "consult, so a row there is a number nothing may read. Delete the row from\n" +
        `each package's ${MARK_GATE}-mark.json.\n`,
    );
    return 1;
  }

  const internalMarks = await loadInternalMarks();
  const measuredInternal = measureInternal(report.packages);
  const internal = {
    ...internalViolations(internalMarks, measureInternal(ledgered.packages)),
    stale: internalViolations(internalMarks, measuredInternal).stale,
  };
  if (internal.unmarked.length > 0) {
    console.error(
      `\nextra-surface gate: ${internal.unmarked.length} gated package(s) carry no ` +
        `internal mark in each package's ${INTERNAL_MARK_GATE}-mark.json: ` +
        `${internal.unmarked.join(", ")}.\n`,
    );
    return 1;
  }

  const grew = [...exceedances(marks, current), ...internal.grew.filter((v) => inScope(v.package))];
  const unreceipted = taggedOnlyViolations(current);
  const stale = [
    ...staleMarks(marks, measured),
    ...internal.stale.filter((v) => inScope(v.package)),
  ];

  if (tighten) {
    if (grew.length > 0 || unreceipted.length > 0) {
      console.error(
        grew.length > 0
          ? "\nextra-surface gate: refusing to tighten while a mark is EXCEEDED — " +
              "`--tighten` only narrows.\nRemove the added surface first, then re-run.\n"
          : "\nextra-surface gate: refusing to tighten while a pinned dimension " +
              `carries unreceipted surface (${unreceipted.map((v) => `${v.package} ${v.dimension}`).join(", ")}).\n` +
              "A pinned dimension has no mark to narrow — receipt the names, delete them, " +
              "or relocate a moved one to its Rails file, then re-run.\n",
      );
      return 1;
    }
    await writeMarks(tightened(marks, measured));
    await writeInternalMarks(tightenedInternal(internalMarks, measuredInternal));
    console.log(
      `Wrote each package's ${MARK_GATE}-mark.json: narrowed ${stale.length} dimension(s).`,
    );
    return 0;
  }

  if (unreceipted.length > 0) {
    console.error(
      `\nextra-surface gate: ${unreceipted.length} pinned dimension(s) carry unreceipted surface.`,
    );
    console.error(
      "These packages are pinned at novel === 0: every public TS name with no Ruby\n" +
        "counterpart (and, for a rowless package, every name Rails defines in another\n" +
        "`.rb`) carries a `@noRailsEquivalent <PERMANENT|CONVERGEABLE <story>>`\n" +
        "receipt at its declaration. The pin does not read the mark, so raising the\n" +
        "row will not clear this. Add the receipt, delete the name, or relocate a\n" +
        "moved name to the file mirroring its Rails `.rb`. See the offending names:\n",
    );
    for (const v of unreceipted) {
      console.error(`  + ${v.package}  ${v.dimension}: 0 → current ${v.current}`);
      console.error(
        v.dimension === "novel"
          ? `      pnpm parity:api:extra --package ${v.package} --novel-only`
          : `      pnpm parity:api:extra --package ${v.package} --verbose`,
      );
    }
    return 1;
  }

  if (grew.length > 0) {
    console.error(
      `\nextra-surface gate: ${grew.length} dimension(s) GREW past the committed mark.`,
    );
    console.error(FIX);
    for (const v of grew) {
      console.error(`  + ${v.package}  ${v.dimension}: mark ${v.mark} → current ${v.current}`);
    }
    return 1;
  }

  const staleFailure = staleMarkFailure("extra-surface gate", "parity:api:extra:tighten", stale);
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  if (tags.length > 0) return 1;
  const taggedOnly = new Set<string>(TAGGED_ONLY_PACKAGES);
  const rowless = new Set<string>(ROWLESS_PACKAGES);
  const summary = Object.entries(current)
    .map(
      ([name, m]) =>
        (rowless.has(name)
          ? `${name} novel ${m.novel}/0, total ${m.total}/0` +
            (m.inlinedFrom === undefined ? "" : `, inlined-from ${m.inlinedFrom}/0`) +
            " (rowless)"
          : `${name} novel ${m.novel}/${taggedOnly.has(name) ? "0 (pinned)" : marks[name].novel}` +
            `, total ${m.total}/${marks[name].total}` +
            `, no-counterpart files ${m.noCounterpartFiles}/${marks[name].noCounterpartFiles}` +
            (m.allowed === undefined ? "" : `, allowed ${m.allowed}/${marks[name].allowed}`) +
            (m.inlinedFrom === undefined
              ? ""
              : `, inlined-from ${m.inlinedFrom}/${marks[name].inlinedFrom}`)) +
        `, internal ${measuredInternal[name]}/${internalMarks[name]}`,
    )
    .join("; ");
  console.log(`extra-surface gate: OK (${summary})`);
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
