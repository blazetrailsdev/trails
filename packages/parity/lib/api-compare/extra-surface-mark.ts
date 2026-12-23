/**
 * The extra-surface high-water mark (RFC 0117).
 *
 * `parity:api:extra` has always printed a table and exited 0, so nothing
 * stopped the population from growing: arel's extra surface rose on every
 * measured day between 2026-08-05 and 2026-08-22. This module is the
 * only-shrink ratchet that keeps a burned-down population burned down, built
 * on the same contract as the RFC 0047/0084 call-set mark and its RFC 0095
 * call-argument twin:
 *
 *   - a committed mark per gated package — `novel`, `total`,
 *     `noCounterpartFiles` and `allowed`;
 *   - CI fails on ANY increase in any of them;
 *   - converging surface makes the mark stale-HIGH, which `--tighten` narrows
 *     to the current measurement — never a reseed, and never a widening.
 *
 * The mark is per-PACKAGE, not per-file. The call-set baseline is sharded per
 * source file because its unit of work is one reviewed row per call site; here
 * the unit is a count, and a per-file mark would let surface move between files
 * inside a flat total without the gate noticing, which is the opposite of what
 * a ratchet is for.
 *
 * Scope was arel-only at RFC 0117. activerecord joined it under RFC 0119
 * (connection-adapter fidelity): its adapter tree carries 100+ cited, verified
 * divergences that no gate could see, because the call-set ratchet only detects
 * a Rails call the TS body OMITS — it is blind to an invented extra branch, a
 * JS-shaped public API, or an async/sync shape divergence, which is what most
 * of that population is. Gating the package freezes the surface those stories
 * burn down. The mark is seeded at the measured 399 novel / 1424 total: a
 * high-water mark to shrink, NOT a budget to spend.
 *
 * ruby-compat joined under RFC 0129. For a Rails package extra surface is debt;
 * for ruby-compat it is inventory — the package grows each time trails needs
 * another piece of Ruby — so it would look as if the mark had to rise with it.
 * It does not, and the only-shrink contract holds for ruby-compat unchanged.
 * Every public name there lands in the `rubyFile === null` slice, and a
 * declaration carrying a `@noRailsEquivalent` receipt is subtracted from BOTH
 * dimensions before it is classified (`uncoveredTsFiles` in
 * `extra-surface.ts`), whether its name would score novel or collide with a
 * Rails method elsewhere and score moved. The package's rule 2 requires that
 * receipt on every export, so a member that arrives with its receipt moves
 * neither dimension: growth is mark-neutral. What `total` counts is the
 * residue that has NOT got its receipt, which is a rule 2 violation to burn
 * down (`receipt-ruby-compat-moved-residue`), not headroom to grow into. There
 * is deliberately no raise path, for ruby-compat or any other package.
 *
 * Because a receipted member never reaches the counter, the counter does NOT
 * enforce the package's rule 1 — no member without a real call site — and an
 * earlier revision of this comment was wrong to call it that rule. Rule 1 is
 * `ruby-compat-rule-1-call-site-gate`.
 *
 * TAGGED-ONLY MODE is what a gated package earns once its untagged novel
 * surface is burnt down. `extra-surface.ts` already subtracts a declaration
 * carrying a `@noRailsEquivalent` receipt from both dimensions, so `novel`
 * never counted KNOWN extra surface — only the residue nobody has written a
 * receipt for. A package with no residue does not need a NUMBER for that
 * dimension; it needs a RULE, and the rule is the constant `novel === 0`.
 *
 * The mode pins that constant independently of the mark file. A counted
 * package's `novel` is whatever its row says, so a hand-edit or a stray
 * reseed could widen it; a tagged-only package's is 0 no matter what the row
 * says, and the only remedies for a red run are a receipt at the declaration
 * or deleting the name. That is the guarantee the mode adds, and it is why
 * {@link taggedOnlyViolations} is checked alongside {@link exceedances}
 * rather than instead of it.
 *
 * The mode does NOT drop the `total` dimension, and an earlier revision of
 * this comment was wrong to claim `blazetrails/rails-file-structure-method-order`
 * would cover it. That rule orders members WITHIN one file's container and
 * filters its expected names to the ones already present there, so a name
 * Rails defines in another `.rb` is simply absent from the bucket and rides
 * along in the unmapped tail — it cannot see a cross-file relocation at all.
 * `parity:api:moves` reports the adjacent population and gates nothing. So
 * `total` is the ONLY thing standing between a tagged-only package and
 * unbounded moved-not-novel growth (arel carries 35 such extras today), and
 * it stays gated for every package in either mode.
 *
 * Keeping it costs almost nothing, because pinning `novel` at 0 removes what
 * made the mark churn: the file was rewritten by 48 commits in six weeks, and
 * that traffic was burndown deletions, each lowering `novel` and `total`
 * together. A package that can no longer delete a novel name only moves
 * `total` when a name is genuinely relocated, which is rare. The merge
 * conflicts this mode exists to stop are stopped by the pin, not by removing
 * the row.
 *
 * arel enrolled first, being the only package measured at `novel: 0`;
 * ruby-compat joined it once RFC 0129 burnt its 4 down to zero. arel has since
 * moved on to rowless (below). thor joined under RFC 0171, measured at
 * `novel: 0` before its port grew.
 *
 * ROWLESS MODE is the end of that road. Once a package's `total` is burnt to
 * zero as well — every moved-not-novel extra receipted, deleted, or relocated
 * to the file mirroring the `.rb` that defines it — the row has nothing left
 * to count. {@link ROWLESS_PACKAGES} pins BOTH dimensions at the constant 0,
 * so the package carries no row at all and there is no shared counter left to
 * conflict on. {@link unmarkedPackages} does not demand a row for one, and
 * {@link strandedMarks} fails if a row is re-added, because a row would read
 * as a number to widen where the rule is a constant. {@link unmeasuredPackages}
 * still covers it: the measurement is what the pin is checked against.
 *
 * activerecord enrolled there directly under the
 * `activerecord-extra-surface-receipt-burndown` RFC, once its receipt stories
 * drove both its 340 novel and its 396 moved extras to zero. arel followed
 * under RFC 0172 once its moved extras and its inlined-from bucket reached
 * zero; a rowless package in {@link INLINED_FROM_PACKAGES} has that third
 * dimension pinned at 0 as well.
 * Enrollment is only-grow, exactly like RFC 0121's: a package joins when it
 * reaches zero and is never moved back out to turn a red run green.
 *
 * Hard rules: no node:* imports, no process.* in the library surface (the CLI
 * entry guard is the sole exception), async fs only, no third-party runtime deps.
 */

import { readPackageMarks, writePackageMarks } from "./baseline-json.js";
import parityConfig from "../../../../parity.config.js";
import { serializeBaseline } from "./baseline-json.js";

/** The gate key of each package's `extra-surface-mark.json`. */
export const MARK_GATE = "extra-surface";

/**
 * The `@internal` mark (RFC 0120): public declarations each gated package
 * hides through `internal: true`, ratcheted only-shrink. It lives apart from
 * {@link MARK_GATE} because a rowless package carries no row there, while this
 * number is never pinned at 0 — most `@internal` uses are correct, and the
 * gate exists so a spike is visible, not so the count reaches zero.
 *
 * A member whose name is private / protected in the mirrored `.rb` is not
 * counted (`countTsInternalNames`'s `railsPrivate`): it is a faithful port, not
 * debt. A TS `private` field porting a Ruby ivar (i18n `Middleware`'s `app` for
 * `@app`) IS counted: an ivar is no Ruby method, so nothing in the Rails
 * private set backs it, and the mark carries it as measured hidden state.
 */
export const INTERNAL_MARK_GATE = "extra-surface-internal";

export type InternalMarks = Record<string, number>;

/**
 * Gated packages whose `novel` is still a number to burn down rather than a
 * rule to hold, so the mark's value governs both dimensions.
 */
export const COUNTED_PACKAGES = ["pg"] as const;

/**
 * Gated packages whose `novel` is pinned at the constant 0 regardless of what
 * their mark row says — see TAGGED-ONLY MODE in the module comment. They keep
 * a row, because `total` stays gated in both modes. Only-grow: a package joins
 * on reaching zero and never leaves.
 */
export const TAGGED_ONLY_PACKAGES = [
  "actioncontroller",
  "actiondispatch",
  "actionview",
  "i18n",
  "ruby-compat",
] as const;

/**
 * Gated packages pinned at the constant 0 in BOTH `novel` and `total`, which
 * therefore carry no mark row — see ROWLESS MODE in the module comment.
 * Only-grow, like {@link TAGGED_ONLY_PACKAGES}.
 */
export const ROWLESS_PACKAGES = [
  "abstractcontroller",
  "actioncable",
  "actionpackversion",
  "activemodel",
  "activerecord",
  "arel",
  "autolink",
  "bcrypt",
  "builder",
  "chronic",
  "did-you-mean",
  "et-orbi",
  "raabro",
  "zeitwerk",
  "fugit",
  "globalid",
  "listen",
  "marcel",
  "mini-magick",
  "rack",
  "rack-attack",
  "rack-cache",
  "redis",
  "dalli",
  "rack-session",
  "rack-test",
  "rackup",
  "rails-dom-testing",
  "thor",
  "useragent",
  "connection-pool",
  "warden",
  "controller-testing",
  "hashie",
  "omniauth",
  "omniauth-rails-csrf-protection",
  "omniauth-openid",
  "omniauth-oauth2",
  "rack-openid",
  "oauth2",
  "snaky-hash",
  "auth-sanitizer",
  "request-store",
  "lograge",
  "lines",
  "logstash-event",
  "responders",
  "devise",
  "devise-i18n",
  "devise-invitable",
  "devise-passwordless",
  "devise-security",
  "rails-email-validator",
] as const;

/**
 * The packages this gate covers, in either mode. Everything else is measured
 * by `parity:api:extra` and left ungated — see the module comment.
 */
export type GatedPackage =
  | (typeof COUNTED_PACKAGES)[number]
  | (typeof TAGGED_ONLY_PACKAGES)[number]
  | (typeof ROWLESS_PACKAGES)[number];

export const GATED_PACKAGES: readonly GatedPackage[] = [
  ...COUNTED_PACKAGES,
  ...TAGGED_ONLY_PACKAGES,
  ...ROWLESS_PACKAGES,
].sort();

/**
 * Gated packages whose `inlined-from` bucket is gated too — a Ruby module
 * member whose TS body sits on an INCLUDING class's file rather than the file
 * mirroring the module's own (RFC 0126). Report-only for every other package
 * until its own burndown, exactly like `novel`'s enrollment: only-grow, and no
 * package leaves to turn a red run green.
 */
export const INLINED_FROM_PACKAGES = ["arel"] as const;

/**
 * The dimensions every mark row carries, compared by {@link exceedances},
 * {@link staleMarks} and {@link tightened} alike.
 */
export const MARK_DIMENSIONS = ["novel", "total", "noCounterpartFiles", "allowed"] as const;

/**
 * The dimensions a rowless package is pinned at 0 in. `noCounterpartFiles`
 * and `allowed` are not: a receipted member is allowed by construction, so
 * pinning `allowed` would forbid the receipt that is the pinned remedy.
 */
const PINNED_DIMENSIONS = ["novel", "total"] as const;

/**
 * Gated packages whose `allowed` is inventory, not debt: ruby-compat's rule 2
 * puts a receipt on every export, so a receipted addition is mark-neutral and
 * `allowed` grows with the package. Their rows carry no `allowed`.
 */
export const UNGATED_ALLOWED_PACKAGES = ["ruby-compat"] as const;

/** The dimensions gated for one package — see {@link INLINED_FROM_PACKAGES}. */
function dimensionsFor(
  name: string,
  dimensions: readonly MarkDimension[] = MARK_DIMENSIONS,
): readonly MarkDimension[] {
  const gated = (UNGATED_ALLOWED_PACKAGES as readonly string[]).includes(name)
    ? dimensions.filter((d) => d !== "allowed")
    : dimensions;
  return (INLINED_FROM_PACKAGES as readonly string[]).includes(name)
    ? [...gated, "inlinedFrom"]
    : gated;
}

export type MarkDimension = (typeof MARK_DIMENSIONS)[number] | "inlinedFrom";

export interface SurfaceMark {
  /**
   * Extras that appear NOWHERE in the Rails source — invented surface, the
   * number the burndown is actually about.
   */
  novel: number;
  /** All extras, novel plus moved-not-novel. */
  total: number;
  /**
   * Extras on TS files no Rails file maps onto. They are scored against an
   * empty allowed set, so one new unmapped file lands its whole public surface
   * at once; gating the file count keeps that red apart from real invention.
   */
  noCounterpartFiles: number;
  /**
   * Extras subtracted from `novel` and `total` because they carry a receipt.
   * Gated so a package cannot reach `novel: 0` by tagging rather than deleting.
   * Absent for the packages in {@link UNGATED_ALLOWED_PACKAGES}.
   */
  allowed?: number;
  /**
   * Members inlined onto an including class's file. Present only for the
   * packages in {@link INLINED_FROM_PACKAGES}.
   */
  inlinedFrom?: number;
}

export type SurfaceMarks = Record<string, SurfaceMark>;

/** The shape `extra-surface.ts` reports per package, narrowed to what we gate. */
export interface MeasuredTotals {
  package: string;
  totalNovel: number;
  totalExtras: number;
  noCounterpartFiles: number;
  totalAllowlisted: number;
  totalInternal: number;
  inlinedFrom: readonly unknown[];
}

export function measure(packages: readonly MeasuredTotals[]): SurfaceMarks {
  const marks: SurfaceMarks = {};
  for (const name of GATED_PACKAGES) {
    const measured = packages.find((p) => p.package === name);
    if (!measured) continue;
    marks[name] = {
      novel: measured.totalNovel,
      total: measured.totalExtras,
      noCounterpartFiles: measured.noCounterpartFiles,
    };
    if (!(UNGATED_ALLOWED_PACKAGES as readonly string[]).includes(name)) {
      marks[name].allowed = measured.totalAllowlisted;
    }
    if ((INLINED_FROM_PACKAGES as readonly string[]).includes(name)) {
      marks[name].inlinedFrom = measured.inlinedFrom.length;
    }
  }
  return marks;
}

export interface MarkViolation {
  package: string;
  dimension: MarkDimension | "internal";
  mark: number;
  current: number;
}

/**
 * Every dimension that grew past its mark. Empty means the gate passes —
 * a shrunk dimension is reported by {@link staleMarks}, not here.
 */
export function exceedances(marks: SurfaceMarks, current: SurfaceMarks): MarkViolation[] {
  const violations: MarkViolation[] = [];
  for (const name of GATED_PACKAGES) {
    const mark = marks[name];
    const now = current[name];
    if (!mark || !now) continue;
    for (const dimension of dimensionsFor(name)) {
      const markValue = mark[dimension];
      const nowValue = now[dimension];
      if (markValue === undefined || nowValue === undefined) continue;
      if (nowValue > markValue) {
        violations.push({ package: name, dimension, mark: markValue, current: nowValue });
      }
    }
  }
  return violations;
}

/**
 * Marks sitting ABOVE what a clean measurement would write. Not a failure —
 * the gate only forbids growth — but reported so a converged PR narrows its
 * mark in the same commit instead of leaving slack for the next one to spend.
 */
export function staleMarks(marks: SurfaceMarks, current: SurfaceMarks): MarkViolation[] {
  const stale: MarkViolation[] = [];
  for (const name of GATED_PACKAGES) {
    const mark = marks[name];
    const now = current[name];
    if (!mark || !now) continue;
    for (const dimension of dimensionsFor(name)) {
      const markValue = mark[dimension];
      const nowValue = now[dimension];
      if (markValue === undefined || nowValue === undefined) continue;
      if (nowValue < markValue) {
        stale.push({ package: name, dimension, mark: markValue, current: nowValue });
      }
    }
  }
  return stale;
}

/**
 * A package the gate covers but the measurement never reported. Silently
 * passing on it would disarm the gate the first time a filter or an exclusion
 * hid the package from the run.
 */
export function unmeasuredPackages(current: SurfaceMarks): string[] {
  return GATED_PACKAGES.filter((name) => current[name] === undefined);
}

/**
 * A package the gate covers but the mark file never committed. {@link exceedances},
 * {@link staleMarks} and {@link tightened} all skip a package with no mark, so
 * adding a name to {@link GATED_PACKAGES} without seeding its numbers disarms
 * the gate for that package instead of half-enabling it. The mark-side twin of
 * {@link unmeasuredPackages}. A rowless package is exempt: it has no number to
 * seed.
 */
export function unmarkedPackages(marks: SurfaceMarks): string[] {
  const rowless = new Set<string>(ROWLESS_PACKAGES);
  return GATED_PACKAGES.filter((name) => !rowless.has(name) && marks[name] === undefined);
}

/**
 * Every gated dimension a committed row is missing, as `package dimension`.
 * Each comparison skips a dimension the row lacks, so a dropped field would
 * disarm that dimension silently — the dimension-level twin of
 * {@link unmarkedPackages}.
 */
export function incompleteMarks(marks: SurfaceMarks): string[] {
  const missing: string[] = [];
  for (const name of GATED_PACKAGES) {
    const mark = marks[name];
    if (!mark) continue;
    for (const dimension of dimensionsFor(name)) {
      if (mark[dimension] === undefined) missing.push(`${name} ${dimension}`);
    }
  }
  return missing;
}

/**
 * A rowless package the mark file carries a row for anyway. Every comparison
 * would then read that row as a number to hold, and a widened one would look
 * like a budget where the rule is the constant 0 — so the row is refused
 * rather than consulted.
 */
export function strandedMarks(marks: SurfaceMarks): string[] {
  return ROWLESS_PACKAGES.filter((name) => marks[name] !== undefined);
}

/**
 * Every tagged-only package measured with novel surface left, and every
 * rowless package measured with novel OR moved surface left (or, where it is
 * gated, inlined-from surface). Non-empty means
 * a public TS name with no Ruby counterpart in its own file was added without
 * a `@noRailsEquivalent` receipt — the fix is the receipt or the deletion.
 *
 * Checked IN ADDITION to {@link exceedances}, not instead of it: that one
 * compares against whatever the row says, while this one holds the constant 0
 * even if the row were edited to say otherwise.
 */
export function taggedOnlyViolations(current: SurfaceMarks): MarkViolation[] {
  const violations: MarkViolation[] = [];
  for (const name of TAGGED_ONLY_PACKAGES) {
    const now = current[name];
    if (!now) continue;
    if (now.novel > 0) {
      violations.push({ package: name, dimension: "novel", mark: 0, current: now.novel });
    }
  }
  for (const name of ROWLESS_PACKAGES) {
    const now = current[name];
    if (!now) continue;
    for (const dimension of dimensionsFor(name, PINNED_DIMENSIONS)) {
      const nowValue = now[dimension] ?? 0;
      if (nowValue > 0) {
        violations.push({ package: name, dimension, mark: 0, current: nowValue });
      }
    }
  }
  return violations;
}

export async function loadMarks(): Promise<SurfaceMarks> {
  return readPackageMarks<SurfaceMark>(MARK_GATE, parityConfig);
}

/**
 * Write the mark down to `current`. Only-shrink by construction: a dimension
 * that grew keeps its committed value, so `--tighten` can never launder a
 * regression into the mark the way a reseed would.
 */
export function tightened(marks: SurfaceMarks, current: SurfaceMarks): SurfaceMarks {
  const next: SurfaceMarks = { ...marks };
  for (const name of GATED_PACKAGES) {
    const mark = marks[name];
    const now = current[name];
    if (!mark || !now) continue;
    const row: SurfaceMark = { ...mark };
    for (const dimension of dimensionsFor(name)) {
      const markValue = mark[dimension];
      const nowValue = now[dimension];
      if (markValue === undefined || nowValue === undefined) continue;
      row[dimension] = Math.min(markValue, nowValue);
    }
    next[name] = row;
  }
  return next;
}

/** The bytes `writeMarks` puts on disk: keys sorted, `serializeBaseline`'s format. */
export function serializeMarks(marks: SurfaceMarks): string {
  const sorted: SurfaceMarks = {};
  for (const name of Object.keys(marks).sort()) sorted[name] = marks[name]!;
  return serializeBaseline(sorted);
}

export async function writeMarks(marks: SurfaceMarks): Promise<void> {
  await writePackageMarks(MARK_GATE, marks, parityConfig);
}

/** {@link measure}'s `internal` twin, over every gated package. */
export function measureInternal(packages: readonly MeasuredTotals[]): InternalMarks {
  const marks: InternalMarks = {};
  for (const name of GATED_PACKAGES) {
    const measured = packages.find((p) => p.package === name);
    if (measured) marks[name] = measured.totalInternal;
  }
  return marks;
}

/**
 * Every gated package whose `internal` count moved off its mark: `grew` fails
 * the gate, `stale` is narrowed by `--tighten`, and `unmarked` names a gated
 * package the mark never seeded.
 */
export function internalViolations(
  marks: InternalMarks,
  current: InternalMarks,
): { grew: MarkViolation[]; stale: MarkViolation[]; unmarked: string[] } {
  const grew: MarkViolation[] = [];
  const stale: MarkViolation[] = [];
  const unmarked: string[] = [];
  for (const name of GATED_PACKAGES) {
    const mark = marks[name];
    const now = current[name];
    if (now === undefined) continue;
    if (mark === undefined) {
      unmarked.push(name);
      continue;
    }
    const violation = { package: name, dimension: "internal" as const, mark, current: now };
    if (now > mark) grew.push(violation);
    if (now < mark) stale.push(violation);
  }
  return { grew, stale, unmarked };
}

/** Narrow each `internal` mark to `current`; never raises one. */
export function tightenedInternal(marks: InternalMarks, current: InternalMarks): InternalMarks {
  const next: InternalMarks = { ...marks };
  for (const [name, mark] of Object.entries(marks)) {
    const now = current[name];
    if (now !== undefined) next[name] = Math.min(mark, now);
  }
  return next;
}

export async function loadInternalMarks(): Promise<InternalMarks> {
  return readPackageMarks<number>(INTERNAL_MARK_GATE, parityConfig);
}

export async function writeInternalMarks(marks: InternalMarks): Promise<void> {
  await writePackageMarks(INTERNAL_MARK_GATE, marks, parityConfig);
}
