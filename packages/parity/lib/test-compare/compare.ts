#!/usr/bin/env -S pnpm exec tsx
/**
 * Convention-only test comparison.
 *
 * Uses ONLY naming conventions to map Ruby test files → TS test files.
 * No overrides, no fuzzy matching. Shows how much is "in the right place"
 * purely by following the project's file naming conventions.
 *
 * Matching strategy (per test):
 *   1. Path match: normalize the full "Describe > test name" path from Ruby
 *      and check if an identical path exists in the convention TS file.
 *   2. Description fallback: check test name alone (handles describe mismatches).
 *   3. Misplaced check: search other TS files using the same path-then-desc strategy.
 *
 * When multiple tests share the same description (e.g., "should handle nil" under
 * both IsDistinctFrom and IsNotDistinctFrom), matching is count-aware: the Nth
 * Ruby test with a given description consumes the Nth TS test with that description.
 *
 * Detailed per-file tables, misplaced tests, and wrong-describe output are
 * shown for every package. Use --package to scope to one.
 *
 * Usage:
 *   pnpm exec tsx packages/parity/lib/test-compare/compare.ts [--missing] [--json]
 *     [--incomplete] [--gates] [--check] [--sort-extra] [--min-extra=N] [--extra]
 *     [--package activesupport]
 *
 *   --incomplete  In the per-file table, hide files that are fully complete
 *                 (every Ruby test matched in the convention TS file, no
 *                 wrong-describe). Misplaced tests are not in this file's
 *                 match count, so a file with misplaced > 0 is always
 *                 incomplete and never hidden. Mirrors `parity:api --incomplete`.
 *   --gates       Print the gate-mismatch report — matched tests whose Rails
 *                 adapter/feature gate diverges from our TS gate (should-gate /
 *                 missing-gate / wrong-gate / over-gated). Advisory: does not
 *                 affect the matched/skipped/percent counts. Always emitted to
 *                 the JSON artifact regardless of this flag.
 *   --check       Hard-zero CI gate: exit non-zero if an enforced package
 *                 has more tests misplaced than matched, or if the gate-mismatch count
 *                 for an enforced package (GATE_ENFORCED_PACKAGES — activerecord
 *                 only) is non-zero. No baseline, no exclude-list. Combine with
 *                 --gates so the CI log carries the per-test breakdown too.
 *   --assertions  Print the assertion-count-mismatch report — matched,
 *                 implemented tests whose trails port has a different assertion-
 *                 call count than its Rails counterpart. Measured for every
 *                 compared package. Report-only: no CI gate, no exclude.json.
 *                 Prints per-file counts by default; add --missing for per-test
 *                 `rails N vs trails M` detail. The same section also reports
 *                 assertion-KIND divergences — matched pairs whose normalized
 *                 assertion-kind histograms differ (Rails `assert_equal` vs a
 *                 trails `toBeTruthy`), reusing the assertion-kinds.ts mapping,
 *                 and literal expected-VALUE divergences (Rails `assert_equal 5`
 *                 vs a trails `toEqual(4)`) via assertion-values.ts. All three
 *                 are report-only (no CI gate, no exclude.json).
 *   --dynamic     List the TS files carrying dynamically-named tests
 *                 (`` it(`${x} …`) ``) — recorded under a placeholder name,
 *                 matched only on its interpolation-dropped form, the
 *                 way the Ruby extractor records an unexpandable `#{...}`.
 *   --sibling-classes
 *                 List the Rails files whose sibling test classes define
 *                 same-named tests (those are keyed by (class, name)).
 *   --sort-extra  Sort the per-file table by the "Extra" column (TS tests in
 *                 the convention file that matched no Rails test) descending,
 *                 surfacing files that have ballooned with bespoke/non-Rails
 *                 tests — a fidelity smell.
 *   --min-extra=N In the per-file table, only show files whose Extra count is
 *                 >= N. Combine with --sort-extra to triage the worst offenders.
 *   --extra       Under each file of the per-file table, list the TS tests no
 *                 Rails test consumed, as `describe > path > name`. Adds them
 *                 to the JSON artifact as `extraTests`.
 */

import * as fs from "fs";
import * as path from "path";
import type { TestManifest, TestGate } from "@blazetrails/app-parity/test-compare/types";
import {
  DYNAMIC_TITLE_PLACEHOLDER,
  collapseDynamicTitle,
} from "@blazetrails/app-parity/test-compare/extract-ts-core";
import { normalize } from "@blazetrails/app-parity/test-compare/normalize";
import {
  classifyGateMismatch,
  type GateMismatchKind,
} from "@blazetrails/app-parity/test-compare/gates";
import {
  buildHistogram,
  diffHistograms,
  type KindDelta,
} from "@blazetrails/app-parity/test-compare/assertion-kinds";
import { assertionValueMismatch, type ValueDelta } from "./assertion-values.js";
import { isTestCaseUnported, isTestFileUnported } from "@blazetrails/parity/unported-files";
import {
  ASSERTION_RECEIPTS,
  applyAssertionReceipts,
  ledgeredReceipts,
  unconsumedAssertionReceipts,
} from "./assertion-receipts.js";
import { PATH_SEGMENT_ALIASES } from "@blazetrails/parity/conventions";
import { SpellChecker } from "../sibling.js";
import { testPathsManifest } from "../vendored.js";
import { parityConfig } from "../root.js";
import { classifyTestFile, closureFiles } from "./closure-manifest.js";
import {
  type TestLedgerRow,
  loadTestLedger,
  testLedgerKey,
  testLedgerProblems,
  testRowKey,
} from "../api-compare/bump-ledger.js";
import { enrolledUnits } from "../config.js";
import { outputDir } from "../output-dir.js";

const OUTPUT_DIR = outputDir("test-compare");

export const GATE_ENFORCED_PACKAGES = new Set(enrolledUnits(parityConfig, "testGates"));

export function gateMismatchOffenders<T extends { package: string; totalGateMismatch: number }>(
  results: T[],
): T[] {
  return results.filter((r) => GATE_ENFORCED_PACKAGES.has(r.package) && r.totalGateMismatch > 0);
}

interface MatchTotals {
  package: string;
  totalRubyTests: number;
  totalMatched: number;
  totalMisplaced: number;
}

/**
 * The enforced packages that match none, or fewer than half, of their Ruby
 * tests. An enforced package is ported, so that is a wrong test root, whether
 * it scores the rest misplaced or missing, and it leaves the gate-mismatch
 * count almost nothing to count.
 */
export function collapsedPackages<T extends MatchTotals>(results: T[]): T[] {
  return results.filter(
    (r) =>
      GATE_ENFORCED_PACKAGES.has(r.package) &&
      (r.totalMatched === 0 || r.totalMatched * 2 < r.totalRubyTests),
  );
}

function enforceGateZero(results: (MatchTotals & { totalGateMismatch: number })[]): void {
  const enforced = results.filter((r) => GATE_ENFORCED_PACKAGES.has(r.package));
  if (enforced.length === 0) {
    console.error("");
    console.error(
      `✗ --check found no enforced package to gate (expected one of: ${[...GATE_ENFORCED_PACKAGES].join(", ")}).`,
    );
    console.error("  The gate can't be scoped away — drop the --package filter or fix the wiring.");
    process.exit(1);
  }
  const collapsed = collapsedPackages(enforced);
  if (collapsed.length > 0) {
    console.error("");
    console.error(
      "✗ --check matched under half of an enforced package's tests, so it has too few to gate:",
    );
    for (const r of collapsed) {
      console.error(
        `  ${r.package}: ${r.totalMatched} of ${r.totalRubyTests} matched, ${r.totalMisplaced} misplaced`,
      );
    }
    console.error("  Check the package's testRoot in its parity.config.ts.");
    process.exit(1);
  }
  const offenders = gateMismatchOffenders(enforced);
  if (offenders.length === 0) return;
  console.error("");
  console.error("✗ gate-mismatch check failed (hard zero, no baseline):");
  for (const r of offenders) {
    console.error(`  ${r.package}: ${r.totalGateMismatch} gate-mismatch (must be 0)`);
  }
  console.error("  Run `pnpm parity:test -- --gates` for the per-test breakdown.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const RUBY_COMPAT_SPEC_TS_FILES: Record<string, string> = {
  "core/env/replace_spec.rb": "env-replace.test.ts",
  "core/env/update_spec.rb": "env-update.test.ts",
  "core/kernel/catch_spec.rb": "kernel-catch.test.ts",
  "core/kernel/throw_spec.rb": "kernel-catch.test.ts",
  "library/yaml/dump_spec.rb": "psych-dump.test.ts",
  "library/yaml/load_file_spec.rb": "psych-load-file.test.ts",
  "library/yaml/load_spec.rb": "psych-load.test.ts",
  "library/yaml/to_yaml_spec.rb": "psych-to-yaml.test.ts",
  "library/yaml/unsafe_load_spec.rb": "psych-unsafe-load.test.ts",
};

/**
 * A Rails test file whose port lives in another compare package, keyed
 * `<package>:<ruby test file>`. `tsFile` is relative to the hosting package's
 * source root, as a convention path is.
 *
 * A gem's `railtie_test.rb` boots a `Rails::Application`, and trails ports each
 * gem's railtie in trailties (`packages/trailties/lib/trailties/<gem>.ts`,
 * with its test beside it) because the gem's own package cannot depend on
 * trailties. Without a row the file can only score against a convention path
 * in a package that cannot host it.
 *
 * A system test (`test/system/*_test.rb`) is a `*.system.test.ts` in its own
 * package, so only the `system` Vitest project, which launches a browser,
 * runs it (packages/actionpack/CLAUDE.md, "System testing runs on Vitest").
 */
export const CROSS_PACKAGE_TEST_FILES: Record<string, { package: string; tsFile: string }> = {
  "activemodel:railtie_test.rb": { package: "trailties", tsFile: "trailties/active-model.test.ts" },
  "globalid:railtie_test.rb": { package: "trailties", tsFile: "trailties/global-id.test.ts" },
  "actiontext:system/system_test_helper_test.rb": {
    package: "actiontext",
    tsFile: "system/system-test-helper.system.test.ts",
  },
  "actiontext:system/rich_text_editor_test.rb": {
    package: "actiontext",
    tsFile: "system/rich-text-editor.system.test.ts",
  },
  "flipper:../test_rails/system/test_help_test.rb": {
    package: "flipper",
    tsFile: "test-trails/system/test-help.system.test.ts",
  },
  "turbo-rails:capybara_selectors_test.rb": {
    package: "turbo-rails",
    tsFile: "capybara-selectors.system.test.ts",
  },
  "turbo-rails:system/broadcasts_test.rb": {
    package: "turbo-rails",
    tsFile: "system/broadcasts.system.test.ts",
  },
  "turbo-rails:system/form_submissions_test.rb": {
    package: "turbo-rails",
    tsFile: "system/form-submissions.system.test.ts",
  },
  "turbo-rails:system/assertions_test.rb": {
    package: "turbo-rails",
    tsFile: "system/assertions.system.test.ts",
  },
  "lexxy:system/form_test.rb": {
    package: "lexxy",
    tsFile: "system/form.system.test.ts",
  },
  "lexxy:system/editor_to_string_test.rb": {
    package: "lexxy",
    tsFile: "system/editor-to-string.system.test.ts",
  },
  "lexxy:system/editor_empty_blank_test.rb": {
    package: "lexxy",
    tsFile: "system/editor-empty-blank.system.test.ts",
  },
  "lexxy:system/empty_status_test.rb": {
    package: "lexxy",
    tsFile: "system/empty-status.system.test.ts",
  },
  "lexxy:system/color_highlighter_test.rb": {
    package: "lexxy",
    tsFile: "system/color-highlighter.system.test.ts",
  },
  "lexxy:system/gallery_test.rb": {
    package: "lexxy",
    tsFile: "system/gallery.system.test.ts",
  },
  "lexxy:system/mention_round_trip_test.rb": {
    package: "lexxy",
    tsFile: "system/mention-round-trip.system.test.ts",
  },
  "lexxy:system/ordered_list_numbering_test.rb": {
    package: "lexxy",
    tsFile: "system/ordered-list-numbering.system.test.ts",
  },
  "lexxy:system/paste_with_styles_test.rb": {
    package: "lexxy",
    tsFile: "system/paste-with-styles.system.test.ts",
  },
  "lexxy:system/prompts_test.rb": {
    package: "lexxy",
    tsFile: "system/prompts.system.test.ts",
  },
  "lexxy:system/tables_test.rb": {
    package: "lexxy",
    tsFile: "system/tables.system.test.ts",
  },
  "lexxy:system/upload_focus_test.rb": {
    package: "lexxy",
    tsFile: "system/upload-focus.system.test.ts",
  },
  "lexxy:system/action_text_load_test.rb": {
    package: "lexxy",
    tsFile: "system/action-text-load.system.test.ts",
  },
  "lexxy:system/page_refreshes_test.rb": {
    package: "lexxy",
    tsFile: "system/page-refreshes.system.test.ts",
  },
  "lexxy:system/events_test.rb": {
    package: "lexxy",
    tsFile: "system/events.system.test.ts",
  },
  "lexxy:system/code_highlighting_test.rb": {
    package: "lexxy",
    tsFile: "system/code-highlighting.system.test.ts",
  },
  "lexxy:system/attachments_test.rb": {
    package: "lexxy",
    tsFile: "system/attachments.system.test.ts",
  },
  "lexxy:system/sandbox_test.rb": {
    package: "lexxy",
    tsFile: "system/sandbox.system.test.ts",
  },
  "lexxy:system/trix/from_lexxy_to_trix_test.rb": {
    package: "lexxy",
    tsFile: "system/trix/from-lexxy-to-trix.system.test.ts",
  },
  "lexxy:system/trix/from_trix_to_lexxy_test.rb": {
    package: "lexxy",
    tsFile: "system/trix/from-trix-to-lexxy.system.test.ts",
  },
};

/**
 * Maps a Ruby test path to the TS test path our conventions put it at. The
 * i18n gem's lib root is `lib/i18n` while its test root is `test`, so a test
 * mirroring `lib/i18n/<x>.rb` sits at `test/i18n/<x>_test.rb`; that leading
 * segment is dropped so both sides land on `packages/i18n/lib/<x>`.
 *
 * A shared test-behavior mixin (a `_behavior.rb` file under a `behaviors`
 * directory) is not a test file on either side — ours is a plain module the
 * including store test calls — so it maps onto `-behavior.ts`, not
 * `-behavior.test.ts`.
 */
export function rubyToConventionTs(rubyFile: string, pkg: string): string {
  if (
    pkg === "rack-test" ||
    pkg === "warden" ||
    pkg === "hashie" ||
    pkg === "omniauth" ||
    pkg === "omniauth-github" ||
    pkg === "omniauth-oauth2" ||
    pkg === "omniauth-auth0" ||
    pkg === "omniauth-gitlab" ||
    pkg === "omniauth-entra-id" ||
    pkg === "omniauth-google-oauth2" ||
    pkg === "oauth2" ||
    pkg === "snaky-hash" ||
    pkg === "auth-sanitizer" ||
    pkg === "lograge" ||
    pkg === "lines" ||
    pkg === "logstash-event" ||
    pkg === "letter-opener" ||
    pkg === "letter-opener-web" ||
    pkg === "paper-trail" ||
    pkg === "thor" ||
    pkg === "bcrypt" ||
    pkg === "msgpack" ||
    pkg === "cbor" ||
    pkg === "webauthn" ||
    pkg === "cose" ||
    pkg === "android-key-attestation" ||
    pkg === "tpm-key-attestation" ||
    pkg === "openssl-signature-algorithm" ||
    pkg === "pg" ||
    pkg === "mysql2" ||
    pkg === "useragent" ||
    pkg === "email-validator" ||
    pkg === "chunky-png" ||
    pkg === "pundit" ||
    pkg === "inertia"
  ) {
    // Specs are reported relative to `spec`, so each repeats the gem's
    // `lib/rack/test` root as a leading `rack/` (plus a further `test/` below
    // `rack/test_spec.rb`). Drop both, the same redundant-leading-segment case
    // as rack-session above, so both sides land on `packages/rack-test/lib/<x>`.
    // warden's, hashie's and omniauth's specs likewise repeat the lib root as a leading `<pkg>/`.
    let rest = rubyFile;
    if (pkg === "rack-test") {
      if (rest.startsWith("rack/")) rest = rest.slice("rack/".length);
      if (rest.startsWith("test/")) rest = rest.slice("test/".length);
    }
    if (
      (pkg === "warden" ||
        pkg === "hashie" ||
        pkg === "omniauth" ||
        pkg === "webauthn" ||
        pkg === "cose") &&
      rest.startsWith(`${pkg}/`)
    ) {
      rest = rest.slice(`${pkg}/`.length);
    }
    if (pkg === "tpm-key-attestation") rest = rest.replace(/^tpm\//, "");
    if (pkg === "openssl-signature-algorithm") rest = rest.replace(/^openssl\//, "");
    if (pkg === "oauth2") rest = rest.replace(/^oauth2\//, "");
    if (pkg === "snaky-hash") rest = rest.replace(/^snaky_hash\//, "");
    if (pkg === "auth-sanitizer") rest = rest.replace(/^auth\/(sanitizer\/)?/, "");
    const dir = path.dirname(rest).replace(/_/g, "-");
    const base = path.basename(rest, ".rb").replace(/_spec$/, "");
    const tsFile = base.replace(/_/g, "-") + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "ember-cli-trails" || pkg === "ember-cli-trails-assets" || pkg === "html-page") {
    const rest = rubyFile
      .replace(/^lib\/(ember_cli\/(assets\/)?)?|^html_page\//, "")
      .replace(/_spec\.rb$/, "")
      .replace(/_/g, "-")
      .replace(/-cli-rails\b/, "-cli-trails");
    const needsEmber = /^(features|requests\/(assets|dev-server))\//.test(rest);
    return rest + (needsEmber ? ".system.test.ts" : ".test.ts");
  }

  if (pkg === "devise-i18n" || pkg === "trails-i18n") {
    return rubyFile.replace(/_spec\.rb$/, "").replace(/_/g, "-") + ".test.ts";
  }

  if (pkg === "devise-passwordless") {
    const system = /^dummy_app_config\/shared_source\/all\/spec\//;
    const rest = rubyFile.replace(/^devise\//, "").replace(system, "");
    const suffix = system.test(rubyFile) ? ".system.test.ts" : ".test.ts";
    return rest.replace(/_spec\.rb$/, "").replace(/_/g, "-") + suffix;
  }

  if (pkg === "devise-webauthn") {
    const rest = rubyFile
      .replace(/^devise\//, "")
      .replace(/_spec\.rb$/, "")
      .replace(/_/g, "-");
    return rest + (rest.startsWith("system/") ? ".system.test.ts" : ".test.ts");
  }

  if (pkg === "mail") {
    // Specs repeat the gem's `lib/mail` root as a leading `mail/`; drop it.
    const rest = rubyFile.replace(/^mail\//, "");
    const dir = path.dirname(rest).replace(/_/g, "-");
    const tsFile =
      path
        .basename(rest, ".rb")
        .replace(/_spec$/, "")
        .replace(/_/g, "-") + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "solid-queue" || pkg === "solid-cable" || pkg === "solid-cache") {
    const rest = rubyFile
      .replace(/^unit\/behaviors_rails_8_0\//, "unit/behaviors/")
      .replace(pkg === "solid-cache" ? /^unit\// : /^(unit|models\/solid_queue|jobs|lib)\//, "");
    const dir = path.dirname(rest).replace(/_/g, "-");
    const base = path.basename(rest, ".rb").replace(/_test$/, "");
    const tsFile = base.replace(/_/g, "-") + (/_behavior$/.test(base) ? ".ts" : ".test.ts");
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "mini-magick") {
    // Specs sit under `spec/lib/mini_magick/`, repeating the gem's lib root;
    // drop it so `lib/mini_magick/image_spec.rb` lands on `image.test.ts` and
    // `lib/mini_magick_spec.rb` on `mini-magick.test.ts`.
    const rest = rubyFile.replace(/^lib\/(mini_magick\/)?/, "");
    const dir = path.dirname(rest).replace(/_/g, "-");
    const tsFile =
      path
        .basename(rest, ".rb")
        .replace(/_spec$/, "")
        .replace(/_/g, "-") + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "rack-protection") {
    const rest = rubyFile.replace(/^lib\/rack\/protection\//, "");
    const dir = path.dirname(rest).replace(/_/g, "-");
    const tsFile =
      path
        .basename(rest, ".rb")
        .replace(/_spec$/, "")
        .replace(/_/g, "-") + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "listen") {
    const rest = rubyFile.replace(/^lib\//, "");
    const dir = path.dirname(rest).replace(/_/g, "-");
    const tsFile =
      path
        .basename(rest, ".rb")
        .replace(/_spec$/, "")
        .replace(/_/g, "-") + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "et-orbi" || pkg === "raabro" || pkg === "fugit") {
    return (
      path
        .basename(rubyFile, ".rb")
        .replace(/_(spec|test)$/, "")
        .replace(/_/g, "-") + ".test.ts"
    );
  }

  if (pkg === "chronic" || pkg === "builder" || pkg === "connection-pool") {
    const base = path.basename(rubyFile, ".rb").replace(/^test_/, "");
    return base.replace(/_/g, "-") + ".test.ts";
  }

  if (pkg === "zeitwerk") {
    const dir = path.dirname(rubyFile).replace(/^lib(\/zeitwerk)?(\/|$)/, "");
    const base = path.basename(rubyFile, ".rb").replace(/^test_/, "");
    return path.join(dir, `${base}.test.ts`).replace(/_/g, "-");
  }

  if (pkg === "tzinfo") {
    const dir = path.dirname(rubyFile).replace(/_/g, "-");
    const tsFile =
      path.basename(rubyFile, ".rb").replace(/^tc_/, "").replace(/_/g, "-") + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "rack" || pkg === "rack-session" || pkg === "rackup" || pkg === "rack-contrib") {
    const dir = path.dirname(rubyFile);
    // rack-session's lib root is `lib/rack/session` while its test root is
    // `test`, so every spec repeats that root as a leading `session_` segment
    // (`spec_session_pool.rb` mirrors `lib/rack/session/pool.rb`). Drop it, the
    // same redundant-leading-segment case as the i18n branch below, so both
    // sides land on `packages/rack-session/lib/pool`.
    let base = path.basename(rubyFile, ".rb").replace(/^spec_/, "");
    if (pkg === "rack-session") base = base.replace(/^session_/, "");
    if (pkg === "rack-contrib") base = base.replace(/^rack_/, "").replace(/_spec$/, "");
    const kebab = base.replace(/_/g, "-");
    const tsFile = kebab + ".test.ts";
    return dir === "." ? tsFile : path.join(dir, tsFile);
  }

  if (pkg === "ruby-compat" && RUBY_COMPAT_SPEC_TS_FILES[rubyFile]) {
    return RUBY_COMPAT_SPEC_TS_FILES[rubyFile];
  }

  if (pkg === "i18n" && rubyFile.startsWith("i18n/")) {
    rubyFile = rubyFile.slice("i18n/".length);
  }

  if (pkg === "activerecord" && rubyFile.startsWith("../activejob/")) {
    rubyFile = rubyFile.slice("../activejob/".length);
    // job_runtime_test.rb tests railties/job_runtime.rb, so it sits beside trailties/job-runtime.ts.
    if (rubyFile === "job_runtime_test.rb") return "trailties/job-runtime.test.ts";
  }
  if (rubyFile.startsWith("../")) rubyFile = rubyFile.slice("../".length);

  if (pkg === "activejob" && rubyFile.startsWith("cases/")) {
    rubyFile = rubyFile.slice("cases/".length);
  }

  const dir = path.dirname(rubyFile);
  const rawBase = path.basename(rubyFile, ".rb").replace(/_test$/, "");
  // Trails renames `railtie`/`railties` path segments to `trailtie`/`trailties`
  // (their classes are not `Rails::Railtie` subclasses) — apply the same
  // alias table the source-path mapper uses so ported `trailtie.test.ts` files
  // are credited, not counted as unmapped.
  const base = PATH_SEGMENT_ALIASES[rawBase] ?? rawBase;
  const kebab = base.replace(/_/g, "-");
  const tsFile = /_behavior$/.test(rawBase) ? kebab + ".ts" : kebab + ".test.ts";

  const tsDir = dir === "." ? "" : rubyTestDirToTs(dir);
  const mappedTsFile = renameErbAndRails(tsFile);

  if (!tsDir) return mappedTsFile;
  return path.join(tsDir, mappedTsFile);
}

// Rails uses ERB; we use TSE (Trails Server Embedded) — map erb paths to tse
function renameErbAndRails(segment: string): string {
  return segment
    .replace(/\berb\b/g, "tse")
    .replace(/\brails\b(?!-(?:dom-testing|html-sanitizer|api))/g, "trails");
}

/** A Ruby test directory (`connection_adapters/erb`) as the TS directory the
 *  conventions table puts it at (`connection-adapters/tse`). */
function rubyTestDirToTs(dir: string): string {
  return renameErbAndRails(
    dir
      .split("/")
      .map((d) => PATH_SEGMENT_ALIASES[d] ?? d)
      .join("/")
      .replace(/_/g, "-"),
  );
}

export { normalize };

/**
 * The key a TS test ALSO answers to, or `undefined` where it has none.
 *
 * A Ruby description whose leading space comes from an interpolation
 * (`test "#{validation} finds …"`, activemodel i18n_validation_test.rb:374)
 * rather than from a doubled underscore has no counterpart space in the ported
 * name, so a space-prefixed key must still be able to reach a TS test spelled
 * without it. The alias is consulted only after the exact key finds nothing,
 * which is what keeps a `test__parse` / `test_parse` pair on two TS tests.
 */
export function aliasKey(key: string): string | undefined {
  const at = key.lastIndexOf(" > ");
  const desc = at === -1 ? key : key.slice(at + 3);
  if (desc.startsWith(" ")) return undefined;
  return at === -1 ? ` ${desc}` : `${key.slice(0, at + 3)} ${desc}`;
}

// Rails uses ERB and RuboCop; we use TSE and ESLint — normalize class/test names to match
function normalizeErb(s: string): string {
  return normalize(s)
    .replace(/(?<![a-z])erb|erb(?![a-z])/g, "tse")
    .replace(/\birb\b/g, "tsrepl")
    .replace(/rubocop/g, "eslint")
    .replace(/capybara/g, "vitest")
    .replace(/(?<![a-z])rails/g, "trails");
}

/**
 * The test CLASS a Rails test case belongs to, as the Ruby extractor recorded
 * it. Read off `rubyClass` rather than `ancestors`: the latter is the describe
 * stack, which minitest-spec `describe`/`context` blocks inside a class body
 * push onto too. `undefined` for a case with no enclosing class.
 */
function rubyTestClass(tc: { rubyClass?: string }): string | undefined {
  return tc.rubyClass === undefined ? undefined : normalizeErb(tc.rubyClass);
}

/**
 * The Ruby path with the test class's segment written as its full Rails class
 * path, `ActionMailbox::TestHelperTest` for a class nested in
 * `module ActionMailbox` (actionmailbox/test/unit/test_helper_test.rb:5-6), so a
 * port whose describe names the qualified class matches by path.
 */
export function classPathQualified(tc: {
  ancestors: string[];
  description: string;
  rubyClass?: string;
  rubyClassPath?: string;
}): string | undefined {
  if (tc.rubyClass === undefined || tc.rubyClassPath === undefined) return undefined;
  const at = tc.ancestors.lastIndexOf(tc.rubyClass);
  if (at === -1) return undefined;
  const ancestors = [...tc.ancestors];
  ancestors[at] = tc.rubyClassPath;
  return normPath(ancestors, tc.description);
}

/**
 * A describe name reduced to the class it names. Rails' own nesting puts a
 * sibling class inside a `module` (`prefix_generation_test.rb:7`, `:26`), and
 * the port that mirrors that writes the qualified
 * `describe("TestGenerationPrefix::WithMountedEngine")` while the Rails
 * manifest records the bare `WithMountedEngine`, so the two are compared on
 * the trailing segment.
 */
function describedClass(name: string): string {
  const at = name.lastIndexOf("::");
  return at === -1 ? name : name.slice(at + 2);
}

/**
 * Whether a description-only candidate must be refused because it belongs to a
 * SIBLING test class. `classCount` is how many classes in the Rails file define
 * this description, so the key is (class, name) exactly where the name collides
 * across siblings.
 *
 * The rule used to hold only when the TS file ALSO named the class, so a flat
 * port kept matching by name alone; with the sibling-class ports nested (RFC
 * 0126) that escape hatch matched nothing, and dropping it is what stops a
 * Rails test being credited against a sibling class's port — the mis-pairing
 * `recordGate` / `recordAssertion` would then score against.
 */
export function rejectsSiblingClassCandidate(
  rubyClass: string | undefined,
  classCount: number,
  tsParts: string[],
): boolean {
  if (rubyClass === undefined || classCount <= 1) return false;
  return !tsParts.slice(0, -1).some((n) => describedClass(n) === rubyClass);
}

/**
 * The compared packages whose TS test files `pkg`'s TS population also holds:
 * a test there may be the port of one of their Rails files.
 */
export function sharingPackages(pkg: string, ts: TestManifest): string[] {
  const own = new Set((ts.packages[pkg]?.files ?? []).map((f) => f.file));
  return Object.entries(ts.packages)
    .filter(([p, info]) => p !== pkg && info.files.some((f) => own.has(f.file)))
    .map(([p]) => p);
}

/**
 * Where a Ruby case missing from its convention file lives instead, or
 * `undefined` when it is simply missing. A test in another TS file is never
 * credited `matched` — it can only score `misplaced`, and only when it is
 * unambiguously this case: same class/describe path, or same description when
 * no other Rails file shares the name. A name several Rails files share, found
 * elsewhere only by description, belongs to one of those other files.
 */
export function misplacedLocation(
  pathOtherFiles: string[],
  descOtherFiles: string[],
  pathShared: boolean,
  descShared: boolean,
): string | undefined {
  if (pathOtherFiles.length > 0) return pathShared ? undefined : pathOtherFiles[0];
  if (descOtherFiles.length > 0 && !descShared) return descOtherFiles[0];
  return undefined;
}

/**
 * Whether a TS path is one expansion of a Ruby case's `pattern`: its trailing
 * segments answer the pattern's one for one, an `<expr>` standing for whatever
 * the loop bound. The space either side of an `<expr>` is optional, since a
 * dynamic TS title is compared with its own interpolations dropped. A segment
 * that is nothing but interpolation names no case and matches none.
 */
export function matchesInterpolatedPath(pattern: readonly string[], tsPath: string): boolean {
  const tsParts = tsPath.split(" > ").slice(-pattern.length);
  if (tsParts.length < pattern.length) return false;
  return pattern.every((segment, i) => {
    const literals = normalizeErb(segment)
      .split(DYNAMIC_TITLE_PLACEHOLDER)
      .map((piece) => piece.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (literals.every((piece) => piece === "")) return false;
    return new RegExp(`^${literals.join("\\s*.*\\s*")}$`).test(tsParts[i]);
  });
}

/**
 * The order the pattern pass visits a file's Ruby cases in: the longest
 * literal text first. A pattern is a prefix of another whenever one looped
 * test's name starts with another's (`eager loads everything #{ancestor}` and
 * `eager loads everything (multiple root directories) #{ancestor}`,
 * zeitwerk `test_eager_load_namespace.rb`), and in file order the shorter one
 * would consume every expansion of the longer.
 */
export function patternMatchOrder(testCases: readonly { pattern?: readonly string[] }[]): number[] {
  const literalLength = (pattern: readonly string[] | undefined) =>
    (pattern ?? []).join("").split(DYNAMIC_TITLE_PLACEHOLDER).join("").length;
  return testCases
    .map((_, ri) => ri)
    .sort((a, b) => literalLength(testCases[b].pattern) - literalLength(testCases[a].pattern));
}

/**
 * A TS test's path as the Ruby extractor records the same test: a suite whose
 * title is nothing but an expression (`describe(exception.name, …)`) is
 * dropped, as Ruby drops `context exception.name` (listen `thread_spec.rb:70`).
 */
export function tsTestPath(ancestors: string[], description: string): string {
  return normPath(
    ancestors.filter((ancestor) => ancestor !== DYNAMIC_TITLE_PLACEHOLDER),
    description,
  );
}

function normPath(ancestors: string[], description: string): string {
  return [...ancestors.filter((ancestor) => ancestor !== ""), description]
    .map(normalizeErb)
    .join(" > ");
}

/** A `rails-tests.json` test path, spelled as the `rubyPath` of a mismatch record. */
export function normTestPath(testPath: string): string {
  return testPath.split(" > ").map(normalizeErb).join(" > ");
}

/** Increment a counter in a Map. */
function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) || 0) + 1);
}

/** Append to a Map<string, number[]> (key → list of indices). */
function appendIndex(map: Map<string, number[]>, key: string, idx: number): void {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  arr.push(idx);
}

/** Consume the first unconsumed index from a queue, returning it or -1. */
function consumeIndex(
  queue: number[] | undefined,
  consumed: Set<number>,
  prefer?: (idx: number) => boolean,
): number {
  if (!queue) return -1;
  if (prefer) {
    for (const idx of queue) {
      if (!consumed.has(idx) && prefer(idx)) return idx;
    }
  }
  for (const idx of queue) {
    if (!consumed.has(idx)) return idx;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface MisplacedTest {
  description: string;
  currentTsFile: string;
  conventionTsFile: string;
}

interface WrongDescribeTest {
  description: string;
  rubyPath: string;
  tsPath: string;
}

interface GateMismatch {
  description: string;
  rubyPath: string;
  kind: GateMismatchKind;
  railsGate?: TestGate;
  tsGate?: TestGate;
}

/**
 * A matched, implemented test whose trails port has a different assertion-call
 * count than its Rails counterpart. Informational only (no CI gate, no
 * exclude.json); count-only, expectation-comparison is planned follow-up.
 */
interface AssertionMismatch {
  description: string;
  rubyPath: string;
  railsCount: number;
  trailsCount: number;
}

/**
 * A matched, implemented pair whose *normalized assertion-kind histograms*
 * differ — a semantic divergence a raw count match can hide (Rails
 * `assert_equal` where trails only `toBeTruthy`s). Informational only; the
 * per-kind deltas are the comparable canonical kinds, `railsUnmapped` /
 * `trailsUnmapped` list kinds with no cross-side twin (never a divergence).
 */
interface KindMismatch {
  description: string;
  rubyPath: string;
  deltas: KindDelta[];
  railsUnmapped: string[];
  trailsUnmapped: string[];
}

/**
 * A matched, implemented pair whose literal assertion EXPECTED VALUES diverge —
 * both sides make the same kind of assertion the same number of times, but with
 * different literal constants (Rails `assert_equal 5, foo`, trails
 * `toEqual(4)`). A fidelity gap the count and kind comparisons can't see.
 * Informational only; per-kind `deltas` list the diverging literal-token
 * multisets. See assertion-values.ts for the skip rule and normalization.
 */
interface ValueMismatch {
  description: string;
  rubyPath: string;
  deltas: ValueDelta[];
}

export interface ConventionFileResult {
  rubyFile: string;
  conventionTsFile: string;
  /** Set when `conventionTsFile` is rooted in another package (`CROSS_PACKAGE_TEST_FILES`). */
  conventionTsPackage?: string;
  tsFileExists: boolean;
  rubyTestCount: number;
  matched: number;
  matchedSkipped: number;
  /** Of `matchedSkipped`, the skips parked under a `PERMANENT-SKIP:` line. */
  matchedPermanent: number;
  /** Rails tests a per-test `tests:` unported-files row accounts for, outside `rubyTestCount`. */
  unportedTests: number;
  wrongDescribe: number;
  misplaced: number;
  missing: number;
  // TS tests in the convention file that matched no Rails test in this Rails
  // file (the per-file form of the global "extra (TS only)" concept). A large
  // count flags a file ballooned with bespoke/non-Rails tests — a fidelity smell.
  extra: number;
  extraTests?: string[];
  missingTests?: string[];
  misplacedTests?: MisplacedTest[];
  wrongDescribeTests?: WrongDescribeTest[];
  gateMismatches?: GateMismatch[];
  assertionMismatches?: AssertionMismatch[];
  kindMismatches?: KindMismatch[];
  valueMismatches?: ValueMismatch[];
}

/**
 * One side of the AR-closure partition of a package's `files[]` (RFC 0105).
 * A partition of the numbers already reported, not a second measurement: the
 * two sides sum to the package's own totals.
 */
export interface ClosureSideResult {
  files: number;
  totalRubyTests: number;
  totalMatched: number;
  totalMatchedSkipped: number;
  percent: number;
}

/**
 * The Rails tests a port can still implement: every counted test less the
 * ones parked under a `PERMANENT-SKIP:` line. Unported `tests:` rows are
 * already outside `total`.
 */
export function portableOf(total: number, matchedPermanent: number): number {
  return total - matchedPermanent;
}

/** `P permanent`: the permanent skips plus the unported `tests:` rows. */
export function permanentOf(matchedPermanent: number, unportedTests: number): string {
  return `${matchedPermanent + unportedTests} permanent`;
}

export interface ArClosureResult {
  inClosure: ClosureSideResult;
  outOfClosure: ClosureSideResult;
}

export interface ConventionPackageResult {
  package: string;
  rubyFiles: number;
  tsMapped: number;
  tsUnmapped: number;
  totalRubyTests: number;
  totalMatched: number;
  totalMatchedSkipped: number;
  totalMatchedPermanent: number;
  totalUnportedTests: number;
  totalWrongDescribe: number;
  totalMisplaced: number;
  totalGateMismatch: number;
  totalAssertionMismatch: number;
  totalKindMismatch: number;
  totalValueMismatch: number;
  totalExtra: number;
  percent: number;
  /** activesupport only — the AR-closure partition of `files` below. */
  arClosure?: ArClosureResult;
  files: ConventionFileResult[];
}

/**
 * Partition a package's per-file results by the AR-closure test manifest
 * (`./closure-manifest.js`), so the summary can say how much of the package's
 * remainder sits on ActiveRecord's critical path. Derived from the manifest on
 * every run — there is no second file list.
 */
export function arClosureResult(
  files: ConventionFileResult[],
  closure: readonly string[] = closureFiles(),
): ArClosureResult {
  const side = (): ClosureSideResult => ({
    files: 0,
    totalRubyTests: 0,
    totalMatched: 0,
    totalMatchedSkipped: 0,
    percent: 0,
  });
  const inClosure = side();
  const outOfClosure = side();
  for (const file of files) {
    const target = classifyTestFile(file.rubyFile, closure).inClosure ? inClosure : outOfClosure;
    target.files++;
    target.totalRubyTests += file.rubyTestCount;
    target.totalMatched += file.matched;
    target.totalMatchedSkipped += file.matchedSkipped;
  }
  for (const target of [inClosure, outOfClosure]) {
    const implemented = target.totalMatched - target.totalMatchedSkipped;
    target.percent =
      target.totalRubyTests > 0 ? Math.round((implemented / target.totalRubyTests) * 1000) / 10 : 0;
  }
  return { inClosure, outOfClosure };
}

// ---------------------------------------------------------------------------
// TS test info stored per-file for wrong-describe resolution
// ---------------------------------------------------------------------------
interface TsTestInfo {
  path: string; // normalized full path
  desc: string; // normalized description
  title: string; // describe path and name as written, " > "-joined (--extra)
  dynamic: boolean; // name recovered from a template literal — matches only on its collapsed form
  shared: boolean; // emitted once by a shared helper — credits every Ruby `it_behaves_like` copy
  pending: boolean;
  permanent?: boolean;
  gate?: TestGate; // adapter/feature gate emitted by the TS extractor
  assertionCount?: number; // raw assertion-call count from the TS extractor
  assertionKinds?: string[]; // raw assertion-kind tokens from the TS extractor
  assertionValues?: (string | null)[]; // literal expected-value tokens (lockstep with kinds)
  line?: number;
}

// ---------------------------------------------------------------------------
// Flag helpers (pure — unit-tested in test-compare.test.ts)
// ---------------------------------------------------------------------------

/**
 * Parse `--min-extra=N` from argv. Returns 0 when the flag is absent. Throws
 * on a non-numeric or negative value so the caller can surface a usage error.
 */
export function parseMinExtra(args: string[]): number {
  const arg = args.find((a) => a.startsWith("--min-extra="));
  if (!arg) return 0;
  const raw = arg.slice("--min-extra=".length);
  // Number("") is 0, so reject the empty form explicitly — the flag implies an
  // explicit N (--min-extra=5), not a bare --min-extra=.
  const n = raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error("--min-extra requires a non-negative number (e.g. --min-extra=5)");
  }
  return n;
}

/**
 * Report-only decision: should a matched pair be flagged as an assertion-count
 * mismatch? True only when both sides have a known count, the test is
 * implemented (not a pending/it.skip stub — a stub legitimately has 0
 * assertions), and the raw counts differ. Never gates CI.
 *
 * Count-only: this does NOT compare assertion *expectations* (kinds / expected
 * values) — that is planned follow-up.
 */
export function isAssertionCountMismatch(
  railsCount: number | undefined,
  trailsCount: number | undefined,
  pending: boolean,
): boolean {
  if (pending) return false;
  if (railsCount === undefined || trailsCount === undefined) return false;
  return railsCount !== trailsCount;
}

/**
 * Report-only decision: does a matched pair have an assertion-*kind* mismatch?
 * Returns the per-kind deltas + unmapped tokens when the two sides' normalized
 * assertion-kind histograms diverge, or `null` when they line up (or when the
 * pair is a pending stub / either side lacks kind data). Never gates CI.
 *
 * Unmapped kinds (no cross-side twin — see assertion-kinds.ts) are reported for
 * context but never on their own make a pair divergent: absence of a mapping is
 * "we can't compare this", not "these differ".
 */
export function assertionKindMismatch(
  railsKinds: string[] | undefined,
  trailsKinds: string[] | undefined,
  pending: boolean,
): { deltas: KindDelta[]; railsUnmapped: string[]; trailsUnmapped: string[] } | null {
  if (pending) return null;
  if (!railsKinds || !trailsKinds) return null;
  const rails = buildHistogram(railsKinds, "rails");
  const trails = buildHistogram(trailsKinds, "trails");
  const deltas = diffHistograms(rails.histogram, trails.histogram);
  if (deltas.length === 0) return null;
  return { deltas, railsUnmapped: rails.unmapped, trailsUnmapped: trails.unmapped };
}

/**
 * Ordering for the per-file table. With `sortExtra`, files with the most
 * TS-only "extra" tests float to the top (bloat triage); otherwise the default
 * misplaced-first / exists / net-matched ordering applies. Used as the
 * `Array.prototype.sort` comparator over each package's file results.
 */
export function compareFileResults(
  a: ConventionFileResult,
  b: ConventionFileResult,
  sortExtra: boolean,
): number {
  if (sortExtra && a.extra !== b.extra) return b.extra - a.extra;
  if (a.misplaced !== b.misplaced) return b.misplaced - a.misplaced;
  if (a.tsFileExists !== b.tsFileExists) return a.tsFileExists ? -1 : 1;
  return b.matched - b.matchedSkipped - (a.matched - a.matchedSkipped);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export function main(
  args: string[] = process.argv.slice(2),
  outputDir: string = OUTPUT_DIR,
  testLedger: readonly TestLedgerRow[],
) {
  const ledgerKeys = new Set(testLedger.map(testRowKey));
  const ledgerMatched = new Set<string>();
  const ledgerHeld = new Set<string>();
  const ledgerCompared = new Set<string>();
  let ledgerSkipped = 0;
  const pkgIndex = args.indexOf("--package");
  let filterPkg: string | null = null;
  if (pkgIndex !== -1) {
    const value = args[pkgIndex + 1];
    if (!value || value.startsWith("--")) {
      console.error("--package requires a package name (e.g. --package activerecord)");
      process.exit(1);
    }
    filterPkg = value;
  }
  const showMissing = args.includes("--missing");
  const jsonOutput = args.includes("--json");
  const showIncomplete = args.includes("--incomplete");
  const showGates = args.includes("--gates");
  const checkGates = args.includes("--check");
  const showAssertions = args.includes("--assertions");
  const sortExtra = args.includes("--sort-extra");
  const showExtra = args.includes("--extra");
  const showDynamic = args.includes("--dynamic");
  const showSiblingClasses = args.includes("--sibling-classes");
  let minExtra = 0;
  try {
    minExtra = parseMinExtra(args);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }

  // The dictionary is the TEST-compared population, not the api-compared one:
  // `date` is enrolled in parity:test and deliberately not in parity:api, so
  // gating on PACKAGES would reject `--package date` for a package this script
  // does report on.
  const comparedPackages = Object.keys(testPathsManifest()).sort();
  if (filterPkg && !comparedPackages.includes(filterPkg)) {
    const suggestions = new SpellChecker({ dictionary: comparedPackages }).correct(filterPkg);
    const hint = suggestions.length ? ` Did you mean: ${suggestions.join(", ")}?` : "";
    console.error(`--package: unknown package "${filterPkg}".${hint}`);
    console.error(`Available: ${comparedPackages.join(", ")}`);
    process.exit(1);
  }

  const rubyPath = path.join(outputDir, "rails-tests.json");
  const tsPath = path.join(outputDir, "ts-tests.json");

  if (!fs.existsSync(rubyPath) || !fs.existsSync(tsPath)) {
    console.error("Missing rails-tests.json or ts-tests.json in output/");
    console.error("Run extract-ruby-tests.rb and extract-ts-tests.ts first.");
    process.exit(1);
  }

  const ruby: TestManifest = JSON.parse(fs.readFileSync(rubyPath, "utf-8"));
  const ts: TestManifest = JSON.parse(fs.readFileSync(tsPath, "utf-8"));

  const dynamicFiles: { file: string; count: number }[] = [];

  const siblingClassFiles: { file: string; collisions: number }[] = [];

  // Build TS lookups per package.
  // Per-file, we store an ordered list of test info plus pre-indexed queues
  // (path → indices, desc → indices) for O(1) consume-based matching.
  const tsLookup = new Map<
    string,
    {
      fileTests: Map<string, TsTestInfo[]>;
      filePathIndex: Map<string, Map<string, number[]>>; // file → path → [indices]
      fileDescIndex: Map<string, Map<string, number[]>>; // file → desc → [indices]
      filePathAliasIndex: Map<string, Map<string, number[]>>;
      fileDescAliasIndex: Map<string, Map<string, number[]>>;
      allFiles: Set<string>;
      // Cross-file reverse lookup: key → Map<tsFile, count>
      pathToFileCounts: Map<string, Map<string, number>>;
      descToFileCounts: Map<string, Map<string, number>>;
    }
  >();

  for (const [pkg, pkgInfo] of Object.entries(ts.packages)) {
    const fileTests = new Map<string, TsTestInfo[]>();
    const filePathIndex = new Map<string, Map<string, number[]>>();
    const fileDescIndex = new Map<string, Map<string, number[]>>();
    const filePathAliasIndex = new Map<string, Map<string, number[]>>();
    const fileDescAliasIndex = new Map<string, Map<string, number[]>>();
    const allFiles = new Set<string>();
    const pathToFileCounts = new Map<string, Map<string, number>>();
    const descToFileCounts = new Map<string, Map<string, number>>();

    const ownBehaviorFiles = new Map<string, (typeof pkgInfo.files)[number]>();
    for (const file of pkgInfo.files) {
      if (file.file.startsWith(SHARED_CACHE_BEHAVIORS_DIR)) continue;
      ownBehaviorFiles.set(extractRelativeTsPath(file.file, pkg), file);
    }
    const mergedFiles = new Map<string, (typeof pkgInfo.files)[number]>();
    for (const file of pkgInfo.files) {
      const own = file.file.startsWith(SHARED_CACHE_BEHAVIORS_DIR)
        ? ownBehaviorFiles.get(extractRelativeTsPath(file.file, pkg))
        : undefined;
      if (!own) {
        mergedFiles.set(file.file, mergedFiles.get(file.file) ?? file);
        continue;
      }
      const ownNames = new Set(own.testCases.map((tc) => tc.description));
      const prior = mergedFiles.get(own.file) ?? own;
      mergedFiles.set(own.file, {
        ...prior,
        testCases: [
          ...prior.testCases,
          ...file.testCases.filter((tc) => !ownNames.has(tc.description)),
        ],
      });
    }

    for (const file of mergedFiles.values()) {
      const relPath = extractRelativeTsPath(file.file, pkg);
      allFiles.add(relPath);

      let dynamicTests = 0;
      const tests: TsTestInfo[] = [];
      const pathIdx = new Map<string, number[]>();
      const descIdx = new Map<string, number[]>();
      const pathAliasIdx = new Map<string, number[]>();
      const descAliasIdx = new Map<string, number[]>();

      const testCases = file.testCases;
      for (let i = 0; i < testCases.length; i++) {
        const tc = testCases[i];
        const description = tc.dynamic ? collapseDynamicTitle(tc.description) : tc.description;
        const np = tsTestPath(tc.ancestors, description);
        const nd = normalizeErb(description);
        tests.push({
          path: np,
          desc: nd,
          title: [...tc.ancestors, tc.description].join(" > "),
          dynamic: !!tc.dynamic,
          shared: !!tc.shared,
          pending: !!tc.pending,
          ...(tc.permanent ? { permanent: true } : {}),
          gate: tc.gate,
          assertionCount: tc.assertionCount,
          assertionKinds: tc.assertionKinds,
          assertionValues: tc.assertionValues,
          line: tc.line,
        });
        if (tc.dynamic) {
          dynamicTests++;
          if (nd.trim() === "") continue;
        }
        appendIndex(descIdx, nd, i);
        const ndAlias = tc.dynamic ? undefined : aliasKey(nd);
        if (ndAlias !== undefined) appendIndex(descAliasIdx, ndAlias, i);
        if (!descToFileCounts.has(nd)) descToFileCounts.set(nd, new Map());
        increment(descToFileCounts.get(nd)!, relPath);

        if (np.includes(DYNAMIC_TITLE_PLACEHOLDER)) continue;
        appendIndex(pathIdx, np, i);
        const npAlias = tc.dynamic ? undefined : aliasKey(np);
        if (npAlias !== undefined) appendIndex(pathAliasIdx, npAlias, i);

        // Cross-file reverse lookup
        if (!pathToFileCounts.has(np)) pathToFileCounts.set(np, new Map());
        increment(pathToFileCounts.get(np)!, relPath);
      }

      fileTests.set(relPath, tests);
      filePathIndex.set(relPath, pathIdx);
      fileDescIndex.set(relPath, descIdx);
      filePathAliasIndex.set(relPath, pathAliasIdx);
      fileDescAliasIndex.set(relPath, descAliasIdx);
      if (dynamicTests > 0) dynamicFiles.push({ file: relPath, count: dynamicTests });
    }

    tsLookup.set(pkg, {
      fileTests,
      filePathIndex,
      fileDescIndex,
      filePathAliasIndex,
      fileDescAliasIndex,
      allFiles,
      pathToFileCounts,
      descToFileCounts,
    });
  }

  const results: ConventionPackageResult[] = [];

  const consumedReceipts = new Set<string>(ledgeredReceipts(testLedger));

  for (const [pkg, pkgInfo] of Object.entries(ruby.packages)) {
    if (filterPkg && pkg !== filterPkg) continue;

    const lookup = tsLookup.get(pkg);
    if (!lookup) continue;
    ledgerCompared.add(pkg);

    const fileResults: ConventionFileResult[] = [];

    // Ruby-side: which test paths/names appear in multiple Ruby files?
    const rubyPathToFileCount = new Map<string, number>();
    const rubyDescToFileCount = new Map<string, number>();
    const countedFiles = [pkg, ...sharingPackages(pkg, ts)].flatMap((p) =>
      (ruby.packages[p]?.files ?? []).map((file) => ({ p, file })),
    );
    for (const { p, file } of countedFiles) {
      if (isTestFileUnported(file.file, p)) continue;
      const seenPaths = new Set<string>();
      const seenDescs = new Set<string>();
      for (const tc of file.testCases) {
        if (isTestCaseUnported(file.file, tc.description, tc.ancestors[0], p)) continue;
        const np = normPath(tc.ancestors, tc.description);
        const nd = normalizeErb(tc.description);
        if (!seenPaths.has(np)) {
          seenPaths.add(np);
          increment(rubyPathToFileCount, np);
        }
        if (!seenDescs.has(nd)) {
          seenDescs.add(nd);
          increment(rubyDescToFileCount, nd);
        }
      }
    }

    let totalRuby = 0;
    let totalMatched = 0;
    let totalMatchedSkipped = 0;
    let totalMatchedPermanent = 0;
    let totalUnportedTests = 0;
    let totalWrongDescribe = 0;
    let totalMisplaced = 0;
    let totalGateMismatch = 0;
    let totalAssertionMismatch = 0;
    let totalKindMismatch = 0;
    let totalValueMismatch = 0;
    let totalExtra = 0;
    let tsMapped = 0;
    let tsUnmapped = 0;

    for (const file of pkgInfo.files) {
      if (isTestFileUnported(file.file, pkg)) continue;
      file.testCases = file.testCases.map((tc) =>
        applyAssertionReceipts(pkg, file.file, tc, ASSERTION_RECEIPTS, consumedReceipts),
      );
      const crossPackage = Object.hasOwn(CROSS_PACKAGE_TEST_FILES, `${pkg}:${file.file}`)
        ? CROSS_PACKAGE_TEST_FILES[`${pkg}:${file.file}`]
        : undefined;
      const conventionTs = crossPackage?.tsFile ?? rubyToConventionTs(file.file, pkg);
      const host = crossPackage ? tsLookup.get(crossPackage.package) : lookup;
      const exists = host?.allFiles.has(conventionTs) ?? false;

      if (exists) tsMapped++;
      else tsUnmapped++;

      const tsTests = host?.fileTests.get(conventionTs) || [];
      const pathIndex = host?.filePathIndex.get(conventionTs) || new Map();
      const descIndex = host?.fileDescIndex.get(conventionTs) || new Map();
      const pathAliasIndex = host?.filePathAliasIndex.get(conventionTs) || new Map();
      const descAliasIndex = host?.fileDescAliasIndex.get(conventionTs) || new Map();
      const descCandidates = (nd: string, consumed: Set<number>): number[] | undefined => {
        const exact = descIndex.get(nd) as number[] | undefined;
        return exact !== undefined && exact.some((i) => !consumed.has(i))
          ? exact
          : (descAliasIndex.get(nd) as number[] | undefined);
      };
      // Track which TS tests (by index) have been consumed
      const consumedTs = new Set<number>();
      // Track which Ruby tests (by index) have been matched
      const matchedRuby = new Set<number>();

      const isUnported = (tc: (typeof file.testCases)[number]) =>
        isTestCaseUnported(file.file, tc.description, tc.ancestors[0], pkg);
      const excludedCount = file.testCases.filter(isUnported).length;
      totalUnportedTests += excludedCount;

      const rubyClassesByDesc = new Map<string, Set<string>>();
      for (const tc of file.testCases) {
        const klass = rubyTestClass(tc);
        if (klass === undefined) continue;
        const nd = normalizeErb(tc.description);
        const seen = rubyClassesByDesc.get(nd);
        if (seen === undefined) rubyClassesByDesc.set(nd, new Set([klass]));
        else seen.add(klass);
      }
      const siblingCollisions = [...rubyClassesByDesc.values()].filter((s) => s.size > 1).length;
      if (siblingCollisions > 0) {
        siblingClassFiles.push({ file: file.file, collisions: siblingCollisions });
      }

      let matched = 0;
      let matchedSkipped = 0;
      let matchedPermanent = 0;
      let wrongDescribe = 0;
      let misplaced = 0;
      const missingTests: string[] = [];
      const misplacedTests: MisplacedTest[] = [];
      const wrongDescribeTests: WrongDescribeTest[] = [];
      const gateMismatches: GateMismatch[] = [];
      const assertionMismatches: AssertionMismatch[] = [];
      const kindMismatches: KindMismatch[] = [];
      const valueMismatches: ValueMismatch[] = [];

      // Flag a divergence between Rails' gate and our TS gate for a matched
      // pair (advisory — does not affect the matched/skipped counts).
      const suspended = (rubyTc: (typeof file.testCases)[number]): boolean => {
        const key = testLedgerKey(pkg, file.file, rubyTc.path);
        if (!ledgerKeys.has(key)) return false;
        ledgerHeld.add(key);
        ledgerSkipped++;
        return true;
      };

      const recordGate = (rubyTc: (typeof file.testCases)[number], tsInfo: TsTestInfo) => {
        const key = testLedgerKey(pkg, file.file, rubyTc.path);
        if (ledgerKeys.has(key)) ledgerMatched.add(key);
        const kind = classifyGateMismatch(rubyTc.gate, tsInfo.gate, tsInfo.pending);
        if (!kind || suspended(rubyTc)) return;
        gateMismatches.push({
          description: rubyTc.description,
          rubyPath: normPath(rubyTc.ancestors, rubyTc.description),
          kind,
          railsGate: rubyTc.gate,
          tsGate: tsInfo.gate,
        });
        totalGateMismatch++;
      };

      // Report-only: compare the raw assertion-call count of a matched pair.
      // Measured for every compared package; pending/it.skip stubs are excluded
      // by isAssertionCountMismatch (a stub legitimately has 0 assertions).
      const recordAssertion = (rubyTc: (typeof file.testCases)[number], tsInfo: TsTestInfo) => {
        const railsCount = rubyTc.assertionCount;
        const trailsCount = tsInfo.assertionCount;
        if (!isAssertionCountMismatch(railsCount, trailsCount, tsInfo.pending)) return;
        if (suspended(rubyTc)) return;
        assertionMismatches.push({
          description: rubyTc.description,
          rubyPath: normPath(rubyTc.ancestors, rubyTc.description),
          railsCount: railsCount!,
          trailsCount: trailsCount!,
        });
        totalAssertionMismatch++;
      };

      // Report-only: compare the *normalized assertion-kind histograms* of a
      // matched pair. Surfaces semantic divergences a count match hides (Rails
      // asserts equality, trails only truthiness). Measured for every compared
      // package; pending stubs and pairs missing kind data are skipped.
      // Unmapped kinds are recorded but never make a pair divergent.
      const recordKind = (rubyTc: (typeof file.testCases)[number], tsInfo: TsTestInfo) => {
        const mismatch = assertionKindMismatch(
          rubyTc.assertionKinds,
          tsInfo.assertionKinds,
          !!tsInfo.pending,
        );
        if (!mismatch || suspended(rubyTc)) return;
        kindMismatches.push({
          description: rubyTc.description,
          rubyPath: normPath(rubyTc.ancestors, rubyTc.description),
          ...mismatch,
        });
        totalKindMismatch++;
      };

      // Report-only: compare the literal EXPECTED VALUES of a matched pair for
      // value-bearing kinds where both sides are fully literal (assertion-
      // values.ts). Surfaces divergences a count/kind match hides (both assert
      // equality once, but to different constants). Measured for every compared
      // package; pending stubs and non-literal args skipped.
      const recordValue = (rubyTc: (typeof file.testCases)[number], tsInfo: TsTestInfo) => {
        const deltas = assertionValueMismatch(
          rubyTc.assertionKinds,
          rubyTc.assertionValues,
          tsInfo.assertionKinds,
          tsInfo.assertionValues,
          !!tsInfo.pending,
        );
        if (!deltas || suspended(rubyTc)) return;
        valueMismatches.push({
          description: rubyTc.description,
          rubyPath: normPath(rubyTc.ancestors, rubyTc.description),
          deltas,
        });
        totalValueMismatch++;
      };

      const ownFirst = [
        ...[...file.testCases.keys()].filter((ri) => !file.testCases[ri].shared),
        ...[...file.testCases.keys()].filter((ri) => !!file.testCases[ri].shared),
      ];

      // Pass 1: Path matches (exact ancestor + description match)
      for (const ri of ownFirst) {
        const tc = file.testCases[ri];
        if (isUnported(tc)) continue;
        const np = normPath(tc.ancestors, tc.description);
        let tsIdx = consumeIndex(
          pathIndex.get(np),
          consumedTs,
          (idx) =>
            !assertionKindMismatch(
              tc.assertionKinds,
              tsTests[idx].assertionKinds,
              !!tsTests[idx].pending,
            ),
        );
        if (tsIdx < 0) tsIdx = consumeIndex(pathAliasIndex.get(np), consumedTs);
        if (tsIdx < 0) {
          const qp = classPathQualified(tc);
          if (qp !== undefined) tsIdx = consumeIndex(pathIndex.get(qp), consumedTs);
        }
        if (tsIdx >= 0) {
          consumedTs.add(tsIdx);
          matchedRuby.add(ri);
          matched++;
          totalMatched++;
          totalRuby++;
          if (tsTests[tsIdx].pending) {
            matchedSkipped++;
            totalMatchedSkipped++;
            if (tsTests[tsIdx].permanent) {
              matchedPermanent++;
              totalMatchedPermanent++;
            }
          }
          recordGate(tc, tsTests[tsIdx]);
          recordAssertion(tc, tsTests[tsIdx]);
          recordKind(tc, tsTests[tsIdx]);
          recordValue(tc, tsTests[tsIdx]);
        }
      }

      // Pass 1.5: Suffix path matches — TS path ends with the Ruby path.
      // Handles cases where TS wraps tests in an extra outer describe
      // (e.g., TS: "arel > equality > or > makes an or node"
      //  Ruby: "equality > or > makes an or node").
      for (const ri of ownFirst) {
        if (matchedRuby.has(ri)) continue;
        const tc = file.testCases[ri];
        if (isUnported(tc)) continue;
        const np = normPath(tc.ancestors, tc.description);
        const nd = normalizeErb(tc.description);

        const candidates = descCandidates(nd, consumedTs);
        if (!candidates) continue;

        for (const idx of candidates) {
          if (consumedTs.has(idx)) continue;
          const tsPath = tsTests[idx].path;
          // Check if TS path ends with the full Ruby path
          if (tsPath.endsWith(np) && tsPath.length > np.length) {
            const prefix = tsPath.slice(0, tsPath.length - np.length);
            // Ensure the prefix ends with " > " (clean ancestor boundary)
            if (prefix.endsWith(" > ")) {
              consumedTs.add(idx);
              matchedRuby.add(ri);
              matched++;
              totalMatched++;
              totalRuby++;
              if (tsTests[idx].pending) {
                matchedSkipped++;
                totalMatchedSkipped++;
                if (tsTests[idx].permanent) {
                  matchedPermanent++;
                  totalMatchedPermanent++;
                }
              }
              recordGate(tc, tsTests[idx]);
              recordAssertion(tc, tsTests[idx]);
              recordKind(tc, tsTests[idx]);
              recordValue(tc, tsTests[idx]);
              break;
            }
          }
        }
      }

      for (const ri of patternMatchOrder(file.testCases)) {
        if (matchedRuby.has(ri)) continue;
        const tc = file.testCases[ri];
        if (tc.pattern === undefined) continue;
        if (isUnported(tc)) continue;
        const allExpansions = tsTests
          .map((t, idx) => idx)
          .filter(
            (idx) =>
              !consumedTs.has(idx) && matchesInterpolatedPath(tc.pattern!, tsTests[idx].path),
          );
        if (allExpansions.length === 0) continue;
        const key = tc.pattern.join(" > ");
        const siblings = file.testCases.filter(
          (other, oi) =>
            !matchedRuby.has(oi) &&
            other.pattern !== undefined &&
            other.pattern.join(" > ") === key &&
            !isUnported(other),
        ).length;
        const site = tsTests[allExpansions[0]].line;
        const expansions = tc.shared
          ? allExpansions.slice(0, 1)
          : siblings > 1
            ? allExpansions.filter((idx) => tsTests[idx].line === site)
            : allExpansions;
        for (const idx of expansions) consumedTs.add(idx);
        const first = tsTests[expansions.find((idx) => !tsTests[idx].pending) ?? expansions[0]];
        matchedRuby.add(ri);
        matched++;
        totalMatched++;
        totalRuby++;
        if (first.pending) {
          matchedSkipped++;
          totalMatchedSkipped++;
          if (first.permanent) {
            matchedPermanent++;
            totalMatchedPermanent++;
          }
        }
        recordGate(tc, first);
        recordAssertion(tc, first);
        recordKind(tc, first);
        recordValue(tc, first);
      }

      for (let ri = 0; ri < file.testCases.length; ri++) {
        if (matchedRuby.has(ri)) continue;
        const tc = file.testCases[ri];
        if (!tc.shared) continue;
        if (isUnported(tc)) continue;
        const np = ` > ${normPath(tc.ancestors, tc.description)}`;
        const candidates = tsTests.flatMap((t, i) =>
          t.shared && np.endsWith(` > ${t.path}`) ? [i] : [],
        );
        if (candidates.length === 0) continue;
        const idx =
          candidates.find(
            (i) =>
              !assertionKindMismatch(
                tc.assertionKinds,
                tsTests[i].assertionKinds,
                !!tsTests[i].pending,
              ) &&
              !assertionValueMismatch(
                tc.assertionKinds,
                tc.assertionValues,
                tsTests[i].assertionKinds,
                tsTests[i].assertionValues,
                !!tsTests[i].pending,
              ),
          ) ?? candidates[0];
        consumedTs.add(idx);
        matchedRuby.add(ri);
        matched++;
        totalMatched++;
        totalRuby++;
        if (tsTests[idx].pending) {
          matchedSkipped++;
          totalMatchedSkipped++;
          if (tsTests[idx].permanent) {
            matchedPermanent++;
            totalMatchedPermanent++;
          }
        }
        recordGate(tc, tsTests[idx]);
        recordAssertion(tc, tsTests[idx]);
        recordKind(tc, tsTests[idx]);
        recordValue(tc, tsTests[idx]);
      }

      // Pass 2: Description-only matches on remaining Ruby tests.
      // When multiple TS tests share the same description, prefer the one with
      // the longest common ancestor prefix. This prevents tests like
      // "is equal with equal ivars" under #between from consuming a match meant
      // for the same description under #in.
      for (let ri = 0; ri < file.testCases.length; ri++) {
        if (matchedRuby.has(ri)) continue;
        const tc = file.testCases[ri];
        if (isUnported(tc)) continue;
        totalRuby++;
        const np = normPath(tc.ancestors, tc.description);
        const nd = normalizeErb(tc.description);

        const candidates = descCandidates(nd, consumedTs);
        let descIdx = -1;
        if (candidates) {
          let bestScore = -1;
          const rubyParts = np.split(" > ");
          const rubyClass = rubyTestClass(tc);
          const classCount = rubyClassesByDesc.get(nd)?.size ?? 0;
          for (const idx of candidates) {
            if (consumedTs.has(idx)) continue;
            const tsPath = tsTests[idx].path;
            const tsParts = tsPath.split(" > ");
            if (rejectsSiblingClassCandidate(rubyClass, classCount, tsParts)) {
              continue;
            }
            // Score: suffix match (TS path ends with Ruby path) gets highest priority,
            // then prefix overlap, then path length
            let overlap = 0;
            for (let k = 0; k < Math.min(tsParts.length - 1, rubyParts.length - 1); k++) {
              if (tsParts[k] === rubyParts[k]) overlap++;
              else break;
            }
            const isSuffix = tsPath.endsWith(np) ? 1 : 0;
            const score = isSuffix * 100000 + overlap * 1000 + tsParts.length;
            if (score > bestScore) {
              bestScore = score;
              descIdx = idx;
            }
          }
        }
        if (descIdx >= 0) {
          consumedTs.add(descIdx);
          matchedRuby.add(ri);
          matched++;
          totalMatched++;
          wrongDescribe++;
          totalWrongDescribe++;
          if (tsTests[descIdx].pending) {
            matchedSkipped++;
            totalMatchedSkipped++;
            if (tsTests[descIdx].permanent) {
              matchedPermanent++;
              totalMatchedPermanent++;
            }
          }
          recordGate(tc, tsTests[descIdx]);
          recordAssertion(tc, tsTests[descIdx]);
          recordKind(tc, tsTests[descIdx]);
          recordValue(tc, tsTests[descIdx]);
          wrongDescribeTests.push({
            description: tc.description,
            rubyPath: np,
            tsPath: tsTests[descIdx].path,
          });
          continue;
        }

        // Step 3: Look for the test in other TS files
        const pathFileCounts = lookup.pathToFileCounts.get(np);
        const descFileCounts = lookup.descToFileCounts.get(nd);

        // Collect other files that have this test (excluding convention file)
        const pathOtherFiles: string[] = [];
        if (pathFileCounts) {
          for (const [f, c] of pathFileCounts) {
            if (f !== conventionTs && c > 0) pathOtherFiles.push(f);
          }
        }
        const descOtherFiles: string[] = [];
        if (descFileCounts) {
          for (const [f, c] of descFileCounts) {
            if (f !== conventionTs && c > 0) descOtherFiles.push(f);
          }
        }

        const currentTsFile = misplacedLocation(
          pathOtherFiles,
          descOtherFiles,
          (rubyPathToFileCount.get(np) || 0) > 1,
          (rubyDescToFileCount.get(nd) || 0) > 1,
        );

        if (currentTsFile !== undefined) {
          misplaced++;
          totalMisplaced++;
          misplacedTests.push({
            description: tc.description,
            currentTsFile,
            conventionTsFile: conventionTs,
          });
        } else {
          missingTests.push(tc.description);
        }
      }

      for (const tc of file.testCases) {
        if (!isUnported(tc)) continue;
        const isStub = (i: number) => !consumedTs.has(i) && tsTests[i].pending;
        const stub =
          pathIndex.get(normPath(tc.ancestors, tc.description))?.find(isStub) ??
          (tc.ancestors.length === 0
            ? descIndex.get(normalizeErb(tc.description))?.find(isStub)
            : undefined);
        if (stub !== undefined) consumedTs.add(stub);
      }

      // TS tests in the convention file that no Rails test consumed.
      const extra = tsTests.length - consumedTs.size;
      totalExtra += extra;
      const extraTests = tsTests.filter((_, i) => !consumedTs.has(i)).map((t) => t.title);

      fileResults.push({
        rubyFile: file.file,
        conventionTsFile: conventionTs,
        ...(crossPackage ? { conventionTsPackage: crossPackage.package } : {}),
        tsFileExists: exists,
        rubyTestCount: file.testCases.length - excludedCount,
        matched,
        matchedSkipped,
        matchedPermanent,
        unportedTests: excludedCount,
        wrongDescribe,
        misplaced,
        missing: file.testCases.length - excludedCount - matched - misplaced,
        extra,
        ...(showExtra ? { extraTests } : {}),
        ...(showMissing ? { missingTests } : {}),
        ...(misplacedTests.length > 0 ? { misplacedTests } : {}),
        ...(wrongDescribeTests.length > 0 ? { wrongDescribeTests } : {}),
        ...(gateMismatches.length > 0 ? { gateMismatches } : {}),
        ...(assertionMismatches.length > 0 ? { assertionMismatches } : {}),
        ...(kindMismatches.length > 0 ? { kindMismatches } : {}),
        ...(valueMismatches.length > 0 ? { valueMismatches } : {}),
      });
    }

    fileResults.sort((a, b) => compareFileResults(a, b, sortExtra));

    const implemented = totalMatched - totalMatchedSkipped;
    const portable = portableOf(totalRuby, totalMatchedPermanent);
    const percent = portable > 0 ? Math.round((implemented / portable) * 1000) / 10 : 0;

    results.push({
      package: pkg,
      rubyFiles: pkgInfo.files.filter((f) => !isTestFileUnported(f.file, pkg)).length,
      tsMapped,
      tsUnmapped,
      totalRubyTests: totalRuby,
      totalMatched,
      totalMatchedSkipped,
      totalMatchedPermanent,
      totalUnportedTests,
      totalWrongDescribe,
      totalMisplaced,
      totalGateMismatch,
      totalAssertionMismatch,
      totalKindMismatch,
      totalValueMismatch,
      totalExtra,
      percent,
      ...(pkg === "activesupport" ? { arClosure: arClosureResult(fileResults) } : {}),
      files: fileResults,
    });
  }

  console.log(`test-compare: skipped ${ledgerSkipped} mismatch row(s) on a bump-ledgered test`);
  for (const { row, problem } of testLedgerProblems(
    testLedger,
    ledgerCompared,
    ledgerMatched,
    ledgerHeld,
  )) {
    console.error(
      problem === "stale"
        ? `STALE bump-ledger test row: ${testRowKey(row)} now agrees with Rails on every axis; delete the row`
        : `UNMATCHED bump-ledger test row: ${testRowKey(row)} matches no TS test; delete the row`,
    );
    process.exitCode = 1;
  }

  // A receipt that consumed nothing names a Rails assertion that moved or was
  // converged; it must be deleted rather than silently kept.
  if (!filterPkg) {
    for (const stale of unconsumedAssertionReceipts(consumedReceipts)) {
      console.error(`STALE assertion receipt: ${stale}`);
      process.exitCode = 1;
    }
  }

  // Always write JSON output
  const outPath = path.join(outputDir, "convention-comparison.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), scopedTo: filterPkg ?? null, results },
      null,
      2,
    ),
  );

  if (jsonOutput) {
    console.log(`Written to ${outPath}`);
    if (checkGates) enforceGateZero(results);
    return;
  }

  if (siblingClassFiles.length > 0) {
    const total = siblingClassFiles.reduce((n, f) => n + f.collisions, 0);
    console.log(
      `\n  ${total} same-named test(s) across sibling classes in ${siblingClassFiles.length} Rails file(s) — keyed by (class, name):`,
    );
    if (showSiblingClasses) {
      for (const f of siblingClassFiles.sort((a, b) => b.collisions - a.collisions)) {
        console.log(`    ${f.file}  (${f.collisions})`);
      }
    } else {
      console.log("    (run with --sibling-classes for the file list)");
    }
  }

  if (dynamicFiles.length > 0) {
    const total = dynamicFiles.reduce((n, f) => n + f.count, 0);
    console.log(
      `\n  ${total} dynamically-named test(s) in ${dynamicFiles.length} file(s) — matched only on the Ruby-collapsed title:`,
    );
    if (showDynamic) {
      for (const f of dynamicFiles.sort((a, b) => b.count - a.count)) {
        console.log(`    ${f.file}  (${f.count})`);
      }
    } else {
      console.log("    (run with --dynamic for the file list)");
    }
  }

  // Print report
  let grandRuby = 0;
  let grandMatched = 0;
  let grandMatchedSkipped = 0;
  let grandMatchedPermanent = 0;
  let grandUnportedTests = 0;
  let grandWrongDescribe = 0;
  let grandMisplaced = 0;
  let grandGateMismatch = 0;
  let grandAssertionMismatch = 0;
  let grandKindMismatch = 0;
  let grandValueMismatch = 0;
  let grandExtra = 0;
  let grandFiles = 0;
  let grandMapped = 0;

  for (const pkg of results) {
    grandRuby += pkg.totalRubyTests;
    grandMatched += pkg.totalMatched;
    grandMatchedSkipped += pkg.totalMatchedSkipped;
    grandMatchedPermanent += pkg.totalMatchedPermanent;
    grandUnportedTests += pkg.totalUnportedTests;
    grandWrongDescribe += pkg.totalWrongDescribe;
    grandMisplaced += pkg.totalMisplaced;
    grandGateMismatch += pkg.totalGateMismatch;
    grandAssertionMismatch += pkg.totalAssertionMismatch;
    grandKindMismatch += pkg.totalKindMismatch;
    grandValueMismatch += pkg.totalValueMismatch;
    grandExtra += pkg.totalExtra;
    grandFiles += pkg.rubyFiles;
    grandMapped += pkg.tsMapped;

    const pkgImplemented = pkg.totalMatched - pkg.totalMatchedSkipped;
    const details: string[] = [];
    if (pkg.totalMatchedSkipped > 0) details.push(`${pkg.totalMatchedSkipped} skipped`);
    if (pkg.totalWrongDescribe > 0) details.push(`${pkg.totalWrongDescribe} wrong describe`);
    if (pkg.totalGateMismatch > 0) {
      details.push(`${pkg.totalGateMismatch} gate-mismatch${showGates ? "" : " (see --gates)"}`);
    }
    if (pkg.totalAssertionMismatch > 0) {
      details.push(
        `${pkg.totalAssertionMismatch} assertion-count-mismatch${showAssertions ? "" : " (see --assertions)"}`,
      );
    }
    if (pkg.totalKindMismatch > 0) {
      details.push(
        `${pkg.totalKindMismatch} assertion-kind-mismatch${showAssertions ? "" : " (see --assertions)"}`,
      );
    }
    if (pkg.totalValueMismatch > 0) {
      details.push(
        `${pkg.totalValueMismatch} assertion-value-mismatch${showAssertions ? "" : " (see --assertions)"}`,
      );
    }
    if (pkg.totalExtra > 0) details.push(`${pkg.totalExtra} extra (TS only)`);
    const detailStr = details.length > 0 ? ` (${details.join(", ")})` : "";
    console.log(`\n${"=".repeat(90)}`);
    console.log(
      `  ${pkg.package}  —  ${pkgImplemented}/${portableOf(pkg.totalRubyTests, pkg.totalMatchedPermanent)} tests (${permanentOf(pkg.totalMatchedPermanent, pkg.totalUnportedTests)}) (${pkg.percent}%)${detailStr}  |  ${pkg.tsMapped}/${pkg.rubyFiles} files  |  ${pkg.totalMisplaced} misplaced`,
    );
    if (pkg.arClosure) {
      const { inClosure, outOfClosure } = pkg.arClosure;
      const implemented = (side: ClosureSideResult) => side.totalMatched - side.totalMatchedSkipped;
      console.log(
        `    of which, on the AR require closure: ${implemented(inClosure)}/${inClosure.totalRubyTests} tests (${inClosure.percent}%) in ${inClosure.files} files` +
          `  |  out of closure: ${implemented(outOfClosure)}/${outOfClosure.totalRubyTests} (${outOfClosure.percent}%) in ${outOfClosure.files} files`,
      );
    }
    console.log(`${"=".repeat(90)}\n`);

    // Show files with misplaced tests first as a moves summary
    const filesWithMisplaced = pkg.files.filter(
      (f) => f.misplacedTests && f.misplacedTests.length > 0,
    );
    if (filesWithMisplaced.length > 0) {
      console.log(`  MISPLACED TESTS (need to move):`);
      console.log(`  ${"-".repeat(86)}`);

      const moves = new Map<string, { descriptions: string[]; from: string; to: string }>();
      for (const f of filesWithMisplaced) {
        for (const mt of f.misplacedTests!) {
          const key = `${mt.currentTsFile} → ${mt.conventionTsFile}`;
          if (!moves.has(key))
            moves.set(key, { descriptions: [], from: mt.currentTsFile, to: mt.conventionTsFile });
          moves.get(key)!.descriptions.push(mt.description);
        }
      }

      for (const [, move] of moves) {
        console.log(`\n  ${move.from}  →  ${move.to}  (${move.descriptions.length} tests)`);
        for (const desc of move.descriptions) {
          console.log(`    - ${desc}`);
        }
      }
      console.log("");
    }

    // Show tests in wrong describe block
    const filesWithWrongDescribe = pkg.files.filter(
      (f) => f.wrongDescribeTests && f.wrongDescribeTests.length > 0,
    );
    if (filesWithWrongDescribe.length > 0) {
      console.log(`  WRONG DESCRIBE (right file, wrong describe block):`);
      console.log(`  ${"-".repeat(86)}`);

      for (const f of filesWithWrongDescribe) {
        console.log(`\n  ${f.conventionTsFile}  (${f.wrongDescribeTests!.length} tests)`);
        for (const wt of f.wrongDescribeTests!) {
          console.log(`    - "${wt.description}"`);
          console.log(`        ruby:  ${wt.rubyPath}`);
          console.log(`        ts:    ${wt.tsPath}`);
        }
      }
      console.log("");
    }

    // Gate mismatches: Rails-gated tests whose TS gate diverges. Shown only
    // with --gates (advisory; does not affect the counts above).
    const filesWithGateMismatch = pkg.files.filter(
      (f) => f.gateMismatches && f.gateMismatches.length > 0,
    );
    if (showGates && filesWithGateMismatch.length > 0) {
      console.log(`  GATE MISMATCHES (Rails gate vs our TS gate):`);
      console.log(`  ${"-".repeat(86)}`);
      for (const f of filesWithGateMismatch) {
        console.log(`\n  ${f.conventionTsFile}  (${f.gateMismatches!.length})`);
        for (const gm of f.gateMismatches!) {
          console.log(`    [${gm.kind}] "${gm.description}"`);
          console.log(`        rails: ${formatGate(gm.railsGate)}   ts: ${formatGate(gm.tsGate)}`);
        }
      }
      console.log("");
    }

    // Assertion count mismatches: matched, implemented tests whose trails port
    // has a different assertion-call count than its Rails counterpart. Report-
    // only (no CI gate, no exclude.json); shown with --assertions. Count-only —
    // comparing assertion *expectations* (kinds/values) is planned follow-up.
    const filesWithAssertionMismatch = pkg.files.filter(
      (f) => f.assertionMismatches && f.assertionMismatches.length > 0,
    );
    if (showAssertions && filesWithAssertionMismatch.length > 0) {
      console.log(`  ASSERTION COUNT MISMATCHES (rails vs trails — count only, informational):`);
      console.log(`  ${"-".repeat(86)}`);
      console.log(
        `  Report-only (no CI gate, no exclude.json). A difference is often a legitimate`,
      );
      console.log(`  port divergence (trails asserts a different shape), not a bug. Count-only;`);
      console.log(`  comparing assertion *expectations* (kinds/values) is planned follow-up.`);
      // Per-test lines are verbose (thousands); gate them on --missing, mirroring
      // how the per-file table expands missing-test names only under --missing.
      console.log(
        showMissing
          ? `  (per-test detail; omit --missing for per-file counts only)`
          : `  (per-file counts; pass --missing to expand per-test detail)`,
      );
      console.log(`  ${"-".repeat(86)}`);
      for (const f of filesWithAssertionMismatch) {
        if (showMissing) {
          for (const am of f.assertionMismatches!) {
            console.log(
              `    ${f.rubyFile} › ${am.description} — rails ${am.railsCount} vs trails ${am.trailsCount}`,
            );
          }
        } else {
          console.log(`    ${f.rubyFile} — ${f.assertionMismatches!.length} mismatches`);
        }
      }
      console.log("");
    }

    // Assertion KIND mismatches: matched, implemented pairs whose normalized
    // assertion-kind histograms differ (Rails asserts equality, trails only
    // truthiness). Report-only; a divergence is often a legitimate port choice.
    // Unmapped kinds (no cross-side twin) are shown but never make a pair
    // divergent — see assertion-kinds.ts. Comparing literal expected *values* is
    // a further planned phase.
    const filesWithKindMismatch = pkg.files.filter(
      (f) => f.kindMismatches && f.kindMismatches.length > 0,
    );
    if (showAssertions && filesWithKindMismatch.length > 0) {
      console.log(
        `  ASSERTION KIND MISMATCHES (rails vs trails — normalized kinds, informational):`,
      );
      console.log(`  ${"-".repeat(86)}`);
      console.log(`  Report-only (no CI gate). Normalized-kind histograms differ — e.g. Rails`);
      console.log(
        `  \`assert_equal\` (equal) where the port asserts \`toBeTruthy\` (truthy). Unmapped`,
      );
      console.log(
        `  kinds (no cross-side twin) are listed but never flag a pair. Comparing literal`,
      );
      console.log(`  expected *values* is a further planned phase.`);
      console.log(
        showMissing
          ? `  (per-test detail; omit --missing for per-file counts only)`
          : `  (per-file counts; pass --missing to expand per-test detail)`,
      );
      console.log(`  ${"-".repeat(86)}`);
      for (const f of filesWithKindMismatch) {
        if (showMissing) {
          for (const km of f.kindMismatches!) {
            const deltaStr = km.deltas
              .map((d) => `${d.kind} rails ${d.rails} vs trails ${d.trails}`)
              .join(", ");
            const unmapped = [
              ...km.railsUnmapped.map((u) => `rails:${u}`),
              ...km.trailsUnmapped.map((u) => `trails:${u}`),
            ];
            const unmappedStr = unmapped.length > 0 ? `  [unmapped: ${unmapped.join(", ")}]` : "";
            console.log(`    ${f.rubyFile} › ${km.description} — ${deltaStr}${unmappedStr}`);
          }
        } else {
          console.log(`    ${f.rubyFile} — ${f.kindMismatches!.length} kind mismatches`);
        }
      }
      console.log("");
    }

    // Assertion VALUE mismatches: matched, implemented pairs that assert the
    // same kind the same number of times but with different literal expected
    // values (Rails `assert_equal 5, foo`, trails `toEqual(4)`). Report-only;
    // compared only when both sides are fully literal (see assertion-values.ts
    // for the skip rule and nil↔null / symbol↔string normalization).
    const filesWithValueMismatch = pkg.files.filter(
      (f) => f.valueMismatches && f.valueMismatches.length > 0,
    );
    if (showAssertions && filesWithValueMismatch.length > 0) {
      console.log(
        `  ASSERTION VALUE MISMATCHES (rails vs trails — literal expected values, informational):`,
      );
      console.log(`  ${"-".repeat(86)}`);
      console.log(`  Report-only (no CI gate). Same kind & count, different literal constants —`);
      console.log(
        `  e.g. Rails \`assert_equal 5\` where the port asserts \`toEqual(4)\`. Compared`,
      );
      console.log(`  only when both sides are literals (nil↔null / symbol↔string normalized);`);
      console.log(`  a non-literal expected argument on either side is skipped.`);
      console.log(
        showMissing
          ? `  (per-test detail; omit --missing for per-file counts only)`
          : `  (per-file counts; pass --missing to expand per-test detail)`,
      );
      console.log(`  ${"-".repeat(86)}`);
      for (const f of filesWithValueMismatch) {
        if (showMissing) {
          for (const vm of f.valueMismatches!) {
            const deltaStr = vm.deltas
              .map(
                (d) => `${d.kind} rails [${d.rails.join(", ")}] vs trails [${d.trails.join(", ")}]`,
              )
              .join(", ");
            console.log(`    ${f.rubyFile} › ${vm.description} — ${deltaStr}`);
          }
        } else {
          console.log(`    ${f.rubyFile} — ${f.valueMismatches!.length} value mismatches`);
        }
      }
      console.log("");
    }

    console.log(
      `  ${"Ruby file".padEnd(45)} ${"Convention TS".padEnd(45)} ${"OK".padStart(4)} ${"Skip".padStart(4)} ${"Desc".padStart(4)} ${"Move".padStart(4)} ${"Miss".padStart(4)} ${"Extra".padStart(5)} ${"Tot".padStart(4)}`,
    );
    console.log(
      `  ${"-".repeat(45)} ${"-".repeat(45)} ${"-".repeat(4)} ${"-".repeat(4)} ${"-".repeat(4)} ${"-".repeat(4)} ${"-".repeat(4)} ${"-".repeat(5)} ${"-".repeat(4)}`,
    );

    for (const f of pkg.files) {
      const fileImplemented = f.matched - f.matchedSkipped;
      const isComplete = fileImplemented === f.rubyTestCount && f.wrongDescribe === 0;
      if (showIncomplete && isComplete && f.tsFileExists) continue;
      if (f.extra < minExtra) continue;
      const marker = !f.tsFileExists ? " ✗" : isComplete ? " ✓" : "";
      const conventionTs = f.conventionTsPackage
        ? `${f.conventionTsPackage}:${f.conventionTsFile}`
        : f.conventionTsFile;
      console.log(
        `  ${f.rubyFile.padEnd(45)} ${conventionTs.padEnd(45)} ${String(fileImplemented).padStart(4)} ${String(f.matchedSkipped).padStart(4)} ${String(f.wrongDescribe).padStart(4)} ${String(f.misplaced).padStart(4)} ${String(f.missing).padStart(4)} ${String(f.extra).padStart(5)} ${String(f.rubyTestCount).padStart(4)}${marker}`,
      );

      if (showMissing && f.missingTests && f.missingTests.length > 0) {
        for (const m of f.missingTests) {
          console.log(`      - ${m}`);
        }
      }
      if (showExtra) for (const e of f.extraTests ?? []) console.log(`      + ${e}`);
    }
  }

  const grandImplemented = grandMatched - grandMatchedSkipped;
  const grandPortable = portableOf(grandRuby, grandMatchedPermanent);
  const grandPct =
    grandPortable > 0 ? Math.round((grandImplemented / grandPortable) * 1000) / 10 : 0;
  const grandDetails: string[] = [];
  if (grandMatchedSkipped > 0) grandDetails.push(`${grandMatchedSkipped} skipped`);
  if (grandWrongDescribe > 0) grandDetails.push(`${grandWrongDescribe} wrong describe`);
  if (grandGateMismatch > 0) {
    grandDetails.push(`${grandGateMismatch} gate-mismatch${showGates ? "" : " (see --gates)"}`);
  }
  if (grandAssertionMismatch > 0) {
    grandDetails.push(
      `${grandAssertionMismatch} assertion-count-mismatch${showAssertions ? "" : " (see --assertions)"}`,
    );
  }
  if (grandKindMismatch > 0) {
    grandDetails.push(
      `${grandKindMismatch} assertion-kind-mismatch${showAssertions ? "" : " (see --assertions)"}`,
    );
  }
  if (grandValueMismatch > 0) {
    grandDetails.push(
      `${grandValueMismatch} assertion-value-mismatch${showAssertions ? "" : " (see --assertions)"}`,
    );
  }
  if (grandExtra > 0) grandDetails.push(`${grandExtra} extra (TS only)`);
  const grandDetailStr = grandDetails.length > 0 ? ` (${grandDetails.join(", ")})` : "";
  console.log(`\n${"=".repeat(90)}`);
  console.log(
    `  Overall: ${grandImplemented}/${grandPortable} tests (${permanentOf(grandMatchedPermanent, grandUnportedTests)}) (${grandPct}%)${grandDetailStr}  |  ${grandMapped}/${grandFiles} files  |  ${grandMisplaced} misplaced`,
  );
  console.log(`${"=".repeat(90)}\n`);

  if (checkGates) enforceGateZero(results);
}

/** Compact one-line rendering of a gate for the --gates report. */
function formatGate(g?: TestGate): string {
  if (!g) return "unconditional";
  const parts: string[] = [];
  // Empty adapters = "runs on no adapter" — render as [none] rather than a
  // bare [] so the report reads clearly.
  if (g.adapters)
    parts.push(`adapters=[${g.adapters.length ? [...g.adapters].sort().join(",") : "none"}]`);
  if (g.features?.length) parts.push(`features=[${[...g.features].sort().join(",")}]`);
  if (g.guards?.length) parts.push(`guards=[${[...g.guards].sort().join(",")}]`);
  return parts.length ? parts.join(" ") : "unconditional";
}

/**
 * activesupport's cache store behaviors, which another package's store test
 * calls the way its gem's test `include`s its own `behaviors/*_behavior.rb`
 * copy. Their tests are credited to that package's `behaviors/<name>.ts`.
 */
export const SHARED_CACHE_BEHAVIORS_DIR = "packages/activesupport/test/cache/behaviors/";

/**
 * Extract the relative path of a TS test file within its package src dir.
 */
/** Each compare package's TS test root, repo-relative with a trailing slash, from `parity.config.ts`. */
export const PKG_SRC_DIRS: Record<string, string> = Object.fromEntries(
  parityConfig.packages.flatMap((pkg) =>
    pkg.testRoot === undefined ? [] : [[pkg.name, pkg.testRoot]],
  ),
);

function extractRelativeTsPath(fullPath: string, pkg: string): string {
  if (pkg !== "activesupport" && fullPath.startsWith(SHARED_CACHE_BEHAVIORS_DIR)) {
    return path.join("behaviors", path.basename(fullPath));
  }
  const prefix = PKG_SRC_DIRS[pkg];
  if (prefix && fullPath.startsWith(prefix)) {
    return fullPath.slice(prefix.length);
  }

  return path.basename(fullPath);
}

if (import.meta.main) {
  loadTestLedger()
    .then((ledger) => main(process.argv.slice(2), OUTPUT_DIR, ledger))
    .catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    });
}
