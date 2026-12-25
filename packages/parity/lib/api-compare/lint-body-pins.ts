#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for source-hash pinning (RFC 0025). Fails on:
 *
 *   - DRIFT — a pinned pair still name-matches but its normalized Rails body
 *     digest changed (upstream Rails moved; re-verify the port, then re-pin
 *     with `tsx body-pins.ts --pin <ruby-file>`);
 *   - STALE — a pinned pair no longer resolves (the method was removed/renamed
 *     or the pair stopped matching; drop the entry from packages/<pkg>/parity/body-pins.json);
 *   - DUPLICATE — two manifest entries share one (package, rubyFile, rubyName)
 *     key (the manifest must be a clean 1:1 record).
 *
 * A DRIFT or STALE pair with a bump-ledger row (vendor/<source>/bump-ledger/pairs/<package>.json,
 * RFC 0191 § 3) is reported as a ledger row and does not fail the gate;
 * lint-bump-ledger.ts keeps the ledger honest.
 *
 * Unpinned matched pairs are NOT a failure — pinning is opt-in (see
 * body-pins.ts for the lifecycle). This gate only enforces that the pins that
 * DO exist resolve and match, so it mirrors lint-call-mismatches.ts minus the
 * only-shrink ratchet (pins grow, they don't shrink).
 *
 * Usage:
 *   pnpm tsx packages/parity/lib/api-compare/lint-body-pins.ts   # gate (CI)
 *
 * (Run `pnpm parity:api` first so output/body-hashes.json is fresh. Reseed
 * pins via `tsx packages/parity/lib/api-compare/body-pins.ts --pin <file>`, not here.)
 *
 * Hard rules: no node:* imports, no process.* in the library surface (the CLI
 * entry guard is the sole exception), async fs only, no third-party runtime deps.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { OUTPUT_DIR, ROOT_DIR, registerLabel } from "./config.js";
import { packageFolders } from "../config.js";
import { inScope, scopeMismatch, scopeOf } from "./scope.js";
import {
  diffPins,
  unrecordedPins,
  findDuplicateKeys,
  keyOf,
  loadArtifact,
  loadManifest,
  missingScope,
} from "./body-pins.js";
import { loadLedgered, partitionLedgered } from "./bump-ledger.js";
import { unreadableArtifactsMessage } from "./gate-regen.js";

export const description = "gate the source-hash body pins against the current Rails and TS bodies";

/**
 * The `@inlinedFrom <Mod>#<method> <citation>` tags in every package other
 * than `scope`: a pin those credit is seen only by an unscoped compare.
 */
export async function inlinedFromOutside(
  scope: string,
): Promise<{ method: string; file: string }[]> {
  const tags: { method: string; file: string }[] = [];
  for (const dir of packageFolders(ROOT_DIR)) {
    if (path.basename(dir) === scope || dir === ROOT_DIR) continue;
    const lib = path.join(dir, "lib");
    let files: string[];
    try {
      files = await fs.readdir(lib, { recursive: true });
    } catch {
      continue;
    }
    for (const f of files) {
      if (!f.endsWith(".ts")) continue;
      const text = await fs.readFile(path.join(lib, f), "utf8");
      for (const m of text.matchAll(/@inlinedFrom\s+\S+#(\S+)\s+(\S+?):\d/g)) {
        tags.push({ method: m[1], file: m[2] });
      }
    }
  }
  return tags;
}

export async function main(argv: string[]): Promise<number> {
  const scope = scopeOf(argv);
  const unreadable = await unreadableArtifactsMessage(
    "body-pins gate",
    ["body-hashes.json", "rails-api.json"].map((f) => path.join(OUTPUT_DIR, f)),
    process.env,
    "pnpm parity:api",
  );
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const artifact = await loadArtifact();
  const pins = inScope(await loadManifest(), scope);

  const dups = findDuplicateKeys(pins);
  if (dups.length > 0) {
    console.error(
      `\nbody-pins gate: ${dups.length} duplicate manifest key(s):\n` +
        dups.map((d) => `  ${d}`).join("\n"),
    );
    return 1;
  }

  if (scope !== null) {
    const mismatch = scopeMismatch("body-pins gate", artifact.packages, scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const absent = scope === null ? missingScope(artifact) : [];
  if (absent.length > 0) {
    console.error(
      `\nbody-pins gate: artifact compared a PARTIAL scope — missing ${absent.length} ` +
        `package(s): ${absent.join(", ")}.\nIt covers fewer packages than CI, so a ` +
        "pin for an uncompared package would look STALE. Regenerate the full surface:\n" +
        "  API_COMPARE_FORCE=1 pnpm parity:api\n",
    );
    return 1;
  }

  const all = diffPins(artifact.hashes, pins);
  const isLedgered = await loadLedgered();
  const { ledgered: driftLedgered, red: drift } = partitionLedgered(all.drift, isLedgered);
  const { ledgered: staleLedgered, red: stale } = partitionLedgered(all.stale, isLedgered);
  const ledgered = [...driftLedgered, ...staleLedgered];
  if (ledgered.length > 0) {
    console.log(
      `body-pins gate: ${ledgered.length} ledger row(s) — drifted or removed by a ref bump, ` +
        "tracked in vendor/<source>/bump-ledger/pairs/<package>.json:",
    );
    for (const l of ledgered.sort((a, b) => keyOf(a).localeCompare(keyOf(b)))) {
      console.log(`  ledger  ${l.package}  ${l.rubyFile}:${l.rubyName}`);
    }
  }

  const unrecorded = unrecordedPins(artifact.hashes, pins);
  if (unrecorded.length > 0) {
    console.error(
      `\nbody-pins gate: ${unrecorded.length} pin(s) record stale cross-file tsFiles. Rewrite them:\n` +
        "  tsx packages/parity/lib/api-compare/body-pins.ts --ts-files\n",
    );
    for (const p of unrecorded) console.error(`  ~ ${p.package}  ${p.rubyFile}:${p.rubyName}`);
  }

  let red = stale;
  if (scope !== null && stale.length > 0) {
    const tags = await inlinedFromOutside(scope);
    const outside = stale.filter((s) =>
      tags.some((t) => t.method === s.rubyName && t.file.endsWith(`/${s.rubyFile}`)),
    );
    red = stale.filter((s) => !outside.includes(s));
    if (outside.length > 0) {
      console.log(
        `body-pins gate: ${outside.length} pin(s) credited through an @inlinedFrom tag outside ` +
          `scope ${scope}, judged by the run that changes that package:`,
      );
      for (const s of outside.sort((a, b) => keyOf(a).localeCompare(keyOf(b)))) {
        console.log(`  outside  ${s.package}  ${s.rubyFile}:${s.rubyName}`);
      }
    }
  }

  if (drift.length === 0 && red.length === 0 && unrecorded.length === 0) {
    console.log(`body-pins gate: OK (${pins.length} pinned)`);
    return 0;
  }

  if (drift.length > 0) {
    console.error(
      `\nbody-pins gate: ${drift.length} DRIFTED pin(s) — the vendored Rails body changed.`,
    );
    console.error(
      "Re-verify the port against the new upstream body, then re-pin:\n" +
        "  tsx packages/parity/lib/api-compare/body-pins.ts --pin <ruby-file>\n",
    );
    for (const d of drift.sort((a, b) => keyOf(a).localeCompare(keyOf(b)))) {
      console.error(
        `  ~ ${d.package}  ${d.rubyFile}:${d.rubyName}  ` +
          `pinned ${d.digest} → current ${d.currentDigest}`,
      );
    }
  }

  if (red.length > 0) {
    console.error(
      `\nbody-pins gate: ${red.length} STALE pin(s) — the pinned pair no longer matches.`,
    );
    console.error(
      `The method was removed/renamed or the pair stopped matching. Remove the ` +
        `entr(ies) from ${registerLabel("body-pins.json")}:\n`,
    );
    for (const s of red.sort((a, b) => keyOf(a).localeCompare(keyOf(b)))) {
      console.error(`  - ${s.package}  ${s.rubyFile}:${s.rubyName}`);
    }
  }

  return 1;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  const code = await main(process.argv.slice(2));
  process.exit(code);
}

void runAsScript();
