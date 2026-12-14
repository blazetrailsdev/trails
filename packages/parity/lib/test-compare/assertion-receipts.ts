// Reviewed receipts for Rails assertions a TS port genuinely cannot make, applied
// to the Rails side of a matched pair before parity:test compares assertion
// counts, kinds and values.
//
// A receipt is for a TypeScript LANGUAGE shortcoming only — a Ruby fact with no
// JS value to assert against (a JS string has no encoding tag; `2.0` and `2` are
// one JS number, so no `Float` exists to be a kind of). It is never a way to
// excuse a port bug: a converged assertion that fails is parked and filed under
// RFC 0155, not receipted here. Every row names the Rails `file:line` it covers.

import { actioncontroller, actiondispatch } from "../../../actionpack/parity/assertion-receipts.js";
import { actionview, railsDomTesting } from "../../../actionview/parity/assertion-receipts.js";
import { autolink } from "../../../autolink/parity/assertion-receipts.js";
import { chat } from "../../../../examples/chat/parity/assertion-receipts.js";
import { devise } from "../../../devise/parity/assertion-receipts.js";
import { didYouMean } from "../../../did-you-mean/parity/assertion-receipts.js";
import { erubi } from "../../../tse-compiler/parity/assertion-receipts.js";
import { activejob } from "../../../activejob/parity/assertion-receipts.js";
import { activemodel } from "../../../activemodel/parity/assertion-receipts.js";
import { activerecord } from "../../../activerecord/parity/assertion-receipts.js";
import { activestorage } from "../../../activestorage/parity/assertion-receipts.js";
import { activesupport } from "../../../activesupport/parity/assertion-receipts.js";
import { connectionPool } from "../../../connection-pool/parity/assertion-receipts.js";
import { dalli } from "../../../dalli/parity/assertion-receipts.js";
import { imageProcessing } from "../../../image-processing/parity/assertion-receipts.js";
import { jbuilder } from "../../../jbuilder/parity/assertion-receipts.js";
import { loofah } from "../../../html-sanitizer/parity/assertion-receipts.js";
import { nokogiri } from "../../../nokogiri/parity/assertion-receipts.js";
import { pagy } from "../../../pagy/parity/assertion-receipts.js";
import { mail } from "../../../mail/parity/assertion-receipts.js";
import { msgpack } from "../../../msgpack/parity/assertion-receipts.js";
import { rack } from "../../../rack/parity/assertion-receipts.js";
import { rake } from "../../../rake/parity/assertion-receipts.js";
import { rubyCompat } from "../../../ruby-compat/parity/assertion-receipts.js";
import { solidCache } from "../../../solid-cache/parity/assertion-receipts.js";
import { solidQueue } from "../../../solid-queue/parity/assertion-receipts.js";
import { sqlite3 } from "../../../sqlite3/parity/assertion-receipts.js";
import { trailties } from "../../../trailties/parity/assertion-receipts.js";
import { turboRails } from "../../../turbo/parity/assertion-receipts.js";
import { tzinfo } from "../../../tzinfo/parity/assertion-receipts.js";
import { viteTrails } from "../../../vite-trails/parity/assertion-receipts.js";

/** One Rails assertion the port cannot make. */
export interface AssertionReceipt {
  /** Raw Rails assertion name the receipt consumes (`assert_kind_of`). */
  kind: string;
  /**
   * The Rails expected-value token the consumed assertion carries (`null` for a
   * non-literal argument such as a constant). Picks WHICH occurrence of `kind`
   * the receipt consumes, so the lockstep values stay aligned.
   */
  value: string | null;
  /**
   * `null` drops the assertion: there is nothing the port can assert. A kind
   * name re-scores it as that Rails assertion, for a Ruby check whose only JS
   * spelling is a different assertion (`kind_of?(Integer)` is
   * `Number.isInteger`, an equality).
   */
  as: string | null;
  /** Why this is a language shortcoming, with the Rails `file:line`. */
  reason: string;
}

/** One record per Rails package, from `packages/<pkg>/parity/assertion-receipts.ts`, keyed by that Rails package. */
export const ASSERTION_RECEIPTS_BY_PACKAGE: Record<string, Record<string, AssertionReceipt[]>> = {
  actioncontroller,
  actiondispatch,
  actionview,
  activejob,
  autolink,
  chat,
  activemodel,
  activerecord,
  activestorage,
  activesupport,
  "connection-pool": connectionPool,
  dalli,
  devise,
  "did-you-mean": didYouMean,
  erubi,
  "image-processing": imageProcessing,
  jbuilder,
  loofah,
  mail,
  msgpack,
  nokogiri,
  pagy,
  rack,
  "rails-dom-testing": railsDomTesting,
  rake,
  "ruby-compat": rubyCompat,
  "solid-cache": solidCache,
  "solid-queue": solidQueue,
  sqlite3,
  trailties,
  "turbo-rails": turboRails,
  tzinfo,
  "vite-trails": viteTrails,
};

/**
 * Keyed by `<package>:<rails file> › <ancestors joined by " › "> › <test>`. Rows
 * live in `packages/<pkg>/parity/assertion-receipts.ts`, sorted by key.
 */
export const ASSERTION_RECEIPTS: Record<string, AssertionReceipt[]> = Object.assign(
  {},
  ...Object.values(ASSERTION_RECEIPTS_BY_PACKAGE),
);

interface ReceiptableTestCase {
  description: string;
  ancestors: string[];
  assertionCount?: number;
  assertionKinds?: string[];
  assertionValues?: (string | null)[];
}

/**
 * The receipt key for a Rails test case: package, Rails file, ancestor chain
 * and description.
 */
export function assertionReceiptKey(pkg: string, file: string, tc: ReceiptableTestCase): string {
  return [`${pkg}:${file}`, ...tc.ancestors, tc.description].join(" › ");
}

/**
 * Apply the receipts filed for `tc` to its Rails-side assertion data, returning
 * a new test case. Each receipt consumes the first remaining assertion matching
 * its `kind` and `value`; a receipt that matches nothing is left unconsumed and
 * reported by `unconsumedAssertionReceipts`, so a stale row cannot linger.
 */
export function applyAssertionReceipts<T extends ReceiptableTestCase>(
  pkg: string,
  file: string,
  tc: T,
  receipts: Record<string, AssertionReceipt[]> = ASSERTION_RECEIPTS,
  consumed?: Set<string>,
): T {
  const key = assertionReceiptKey(pkg, file, tc);
  const rows = receipts[key];
  if (!rows || !tc.assertionKinds) return tc;
  const kinds = [...tc.assertionKinds];
  const values = [...(tc.assertionValues ?? kinds.map(() => null))];
  let count = tc.assertionCount ?? kinds.length;
  rows.forEach((row, i) => {
    const at = kinds.findIndex((k, j) => k === row.kind && (values[j] ?? null) === row.value);
    if (at < 0) return;
    consumed?.add(`${key}#${i}`);
    if (row.as === null) {
      kinds.splice(at, 1);
      values.splice(at, 1);
      count--;
    } else {
      kinds[at] = row.as;
      values[at] = null;
    }
  });
  return { ...tc, assertionCount: count, assertionKinds: kinds, assertionValues: values };
}

/**
 * The receipt rows on a bump-ledgered test: its receipts name assertions of
 * the Rails body the bump replaced, so they are re-read with the test and are
 * not stale before it. A `moved` test's receipts are filed under the path it
 * left, so both paths are held.
 */
export function ledgeredReceipts(
  rows: readonly { package: string; rubyFile: string; path: string; toPath?: string }[],
  receipts: Record<string, AssertionReceipt[]> = ASSERTION_RECEIPTS,
): string[] {
  return rows.flatMap((r) =>
    [r.path, r.toPath]
      .filter((p) => p !== undefined)
      .flatMap((p) => {
        const key = [`${r.package}:${r.rubyFile}`, ...p.split(" > ")].join(" › ");
        return (receipts[key] ?? []).map((_row, i) => `${key}#${i}`);
      }),
  );
}

/** Receipt rows (`<key>#<index>`) that consumed no Rails assertion. */
export function unconsumedAssertionReceipts(
  consumed: Set<string>,
  receipts: Record<string, AssertionReceipt[]> = ASSERTION_RECEIPTS,
): string[] {
  const stale: string[] = [];
  for (const [key, rows] of Object.entries(receipts)) {
    rows.forEach((_row, i) => {
      if (!consumed.has(`${key}#${i}`)) stale.push(`${key}#${i}`);
    });
  }
  return stale;
}
