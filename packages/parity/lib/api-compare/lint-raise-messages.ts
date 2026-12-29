#!/usr/bin/env -S pnpm exec tsx
/**
 * The raise-message ratchet (RFC 0423): the raises with a message literal in a Ruby body whose
 * port throws no error of that class (`class`), or throws it with other text between the
 * interpolations (`text`), a same-file TS helper's throws included. A class named `Error` is
 * left out unless the TS body throws `Error` too: its port has another name (`PG::Error` is `PgError`).
 *
 * A term the running repository's `parity.config.ts` renames is folded. A raise that must
 * differ carries `@missingRailsRaise <ErrorClass>` on its method, one tag per raise, and a
 * receipt that explains no differing raise is an error.
 *
 * Counts are held to each package's raise-message-mark.json, only-shrink:
 * `--tighten` writes it DOWN. `--report` prints each finding and gates nothing.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import type { NamingTables } from "@blazetrails/app-parity/conventions";
import { TRAILS_CONVENTIONS, TS_CLASS_RENAMES } from "../conventions.js";
import { parityConfig } from "../root.js";
import { isCounts, readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { loadLedgerScope, renderSkipped, skipLedgered } from "./bump-ledger.js";
import { OUTPUT_DIR, PACKAGES } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { bodyNameOf } from "./include-graph.js";
import { receiptCounts } from "./invented-arm-tags.js";
import { exceedances, staleMarks, tightened } from "./lint-ambiguous-parents.js";
import { TAG } from "./missing-rails-raise-tags.js";
import { spliceHelperSkeletons, type SkeletonArtifact, type SkeletonRow } from "./report-arms.js";
import { staleMarkFailure } from "./param-name-mark.js";
import { scopedMarks, scopeOf } from "./scope.js";

export const description = "gate the raise-message ratchet: errors the port raises differently";

export const MARK_GATE = "raise-message";

export const SHAPES = ["class", "text"] as const;
export type Shape = (typeof SHAPES)[number];

export interface Finding extends SkeletonRow {
  shape: Shape;
  errorClass: string;
  message: string[];
  /** Every differing raise of the class, where a receipt explains some but not which. */
  among?: string[][];
}

function messageOf(token: string): { errorClass: string; message: string[] } | null {
  const [, errorClass, json] = /^msg:([^:]+):(.*)$/s.exec(token) ?? [];
  return errorClass === undefined ? null : { errorClass, message: JSON.parse(json) as string[] };
}

/**
 * `text` with every token and phrase of `tables` spelled as the port spells it. A key matches
 * a whole word, or a whole part of an identifier (`rails_env`, `RailsInfo`), never the inside
 * of another word.
 */
export function termFold({
  tokenRenames,
  phraseRenames,
}: Pick<NamingTables, "tokenRenames" | "phraseRenames">): (text: string) => string {
  const renames: Readonly<Record<string, string>> = { ...phraseRenames, ...tokenRenames };
  const terms = Object.keys(renames)
    .sort((a, b) => b.length - a.length)
    .map((term) => {
      const before = /^[A-Z]/.test(term) ? "(?<![A-Z])" : "(?<![A-Za-z0-9])";
      const after = /[A-Z]$/.test(term) ? "(?![a-z]|[A-Z](?![a-z]))" : "(?![a-z])";
      return before + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + after;
    });
  if (terms.length === 0) return (text) => text;
  const pattern = new RegExp(terms.join("|"), "g");
  const rails = Object.hasOwn(renames, "Rails");
  return (text) =>
    (rails ? text.replaceAll("Ruby on Rails", "Rails") : text).replace(
      pattern,
      (term) => renames[term],
    );
}

const TRAILS_TERMS = termFold(TRAILS_CONVENTIONS.tables);

const folded = (message: readonly string[], terms: (text: string) => string): string =>
  JSON.stringify(
    message.map((text, i) =>
      terms(
        text
          .replace(i < message.length - 1 ? /(?:(?<!\w)|(?=\s))[\s:[]+$/ : /$^/, "")
          .replace(i > 0 ? /^\]\s*/ : /$^/, ""),
      ).replace(/(?<=[a-z0-9])_([a-z0-9])/g, (_, c: string) => c.toUpperCase()),
    ),
  );

/**
 * The raises with a message `row`'s Ruby body holds, those its TS body neither matches nor
 * receipts, and the receipts that explain no differing raise.
 */
export function compareRaises(
  row: SkeletonRow,
  terms: (text: string) => string = TRAILS_TERMS,
): { compared: number; findings: Finding[]; receipted: number; stale: string[] } {
  const ts = spliceHelperSkeletons(row.ts, row.tsHelpers);
  const thrown = new Set(ts.flatMap((t) => /^(?:throw|msg):([^:]+)/.exec(t)?.[1] ?? []));
  const messages = ts.flatMap((token) => messageOf(token) ?? []);
  const raises = row.ruby
    .flatMap((token) => messageOf(token) ?? [])
    .filter(({ errorClass }) => errorClass !== "Error" || thrown.has("Error"));
  const differing = raises.flatMap(({ errorClass, message }): Finding[] => {
    const names = [errorClass, TS_CLASS_RENAMES[errorClass] ?? terms(errorClass)];
    if (!names.some((name) => thrown.has(name)))
      return [{ ...row, shape: "class", errorClass, message }];
    const same = messages.some(
      (m) => names.includes(m.errorClass) && folded(m.message, terms) === folded(message, terms),
    );
    return same ? [] : [{ ...row, shape: "text", errorClass, message }];
  });
  const receipts = receiptCounts(row.missingRailsRaises ?? []);
  const findings = differing.flatMap((finding): Finding[] => {
    const { errorClass } = finding;
    const left = receipts.get(errorClass);
    if (left === undefined) return [finding];
    if (left > 0) {
      receipts.set(errorClass, left - 1);
      return [];
    }
    const among = differing.filter((d) => d.errorClass === errorClass).map((d) => d.message);
    return [{ ...finding, among }];
  });
  const stale = [...receipts].flatMap(([name, left]) => Array<string>(left).fill(name));
  return {
    compared: raises.length,
    findings,
    receipted: differing.length - findings.length,
    stale,
  };
}

/**
 * The receipts that explain no differing raise in any pair of their declaration: one TS
 * declaration can port two Ruby methods, and a receipt either pair needs is live.
 */
export function staleReceipts(
  rows: readonly SkeletonRow[],
  terms: (text: string) => string = TRAILS_TERMS,
): string[] {
  const unused = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (row.missingRailsRaises === undefined) continue;
    const owner = row.raiseReceiptOwner ? `${row.raiseReceiptOwner}#` : "";
    const declaration = `${row.package}/${row.tsFile} ${owner}${bodyNameOf(row)}`;
    const left = receiptCounts(compareRaises(row, terms).stale);
    const seen = unused.get(declaration) ?? left;
    unused.set(
      declaration,
      new Map([...seen].map(([name, n]) => [name, Math.min(n, left.get(name) ?? 0)])),
    );
  }
  return [...unused].flatMap(([declaration, left]) =>
    [...left].flatMap(([name, n]) => Array<string>(n).fill(`${declaration}: ${name}`)),
  );
}

function countsOf(findings: readonly Finding[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { package: pkg, tsFile } of findings) {
    const key = `${pkg}/${tsFile}`;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

const flat = (marks: Record<string, Record<string, number>>): Record<string, number> =>
  Object.fromEntries(
    Object.entries(marks).flatMap(([pkg, files]) =>
      Object.entries(files).map(([file, n]) => [`${pkg}/${file}`, n]),
    ),
  );

export const render = (f: Finding): string =>
  `      ${f.tsFile} ${bodyNameOf(f)} (${f.rubyFile} ${f.rubyName}): ` +
  (f.among === undefined
    ? `${f.errorClass} ${JSON.stringify(f.message.join(" … "))}`
    : `a ${f.errorClass} its ${TAG} tags do not cover, one of ` +
      f.among.map((message) => JSON.stringify(message.join(" … "))).join(", "));

export async function main(argv: string[]): Promise<number> {
  const scope = scopeOf(argv);
  const file = path.join(OUTPUT_DIR, "call-skeletons.json");
  const command = "pnpm parity:api --calls";
  const label = "raise-message gate";
  const unreadable = await unreadableArtifactMessage(label, file, process.env, command);
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const artifact = JSON.parse(await fs.readFile(file, "utf-8")) as SkeletonArtifact;
  const packages = scope === null ? PACKAGES : [scope];
  const absent = packages.filter((pkg) => !artifact.packages.includes(pkg));
  if (absent.length > 0) {
    console.error(`${label}: not measured: ${absent.join(", ")}. Regenerate: ${command}`);
    return 1;
  }
  const inScope = (row: { package: string }) => scope === null || row.package === scope;
  const rows = artifact.skeletons.filter(inScope);
  const results = rows.map((row) => compareRaises(row));
  const all = results.flatMap((r) => r.findings);
  if (argv.includes("--report")) {
    for (const f of all) console.log(`${f.package} ${f.shape}\n${render(f)}`);
    const compared = results.reduce((n, r) => n + r.compared, 0);
    const receipted = results.reduce((n, r) => n + r.receipted, 0);
    const [byClass, byText] = SHAPES.map((shape) => all.filter((f) => f.shape === shape).length);
    console.log(
      `raise messages: ${compared} read, ${byClass} by class, ${byText} by text, ${receipted} receipted`,
    );
    return 0;
  }
  const stale = [
    ...staleReceipts(rows),
    ...(artifact.uncomparedRaiseTags ?? [])
      .filter(inScope)
      .map(
        (t) => `${t.package}/${t.tsFile} ${bodyNameOf(t)}: ${t.call} (declaration not compared)`,
      ),
  ];
  if (!argv.includes("--tighten") && stale.length > 0) {
    console.error(
      `${label}: ${stale.length} STALE ${TAG} receipt(s).\n` +
        "Each names a raise the port no longer makes differently. Delete the tag:\n",
    );
    for (const line of stale) console.error(`  - ${line}`);
    return 1;
  }
  const { counted, skipped } = skipLedgered(all, (await loadLedgerScope()).pair);
  console.log(renderSkipped(label, skipped.length));
  const marks = scopedMarks(await readPackageMarks(MARK_GATE, isCounts, parityConfig), scope);
  const held = flat(marks);
  const grew = exceedances(held, countsOf(counted));
  for (const g of grew) {
    console.error(`${label}: ${g.package} GREW: mark ${g.mark} → current ${g.current}`);
    for (const f of counted) if (`${f.package}/${f.tsFile}` === g.package) console.error(render(f));
  }
  if (grew.length > 0) {
    console.error(
      `Raise the class Rails raises, with its message, or receipt it with ${TAG}; never raise the mark.`,
    );
    return 1;
  }
  const measured = countsOf(all);
  if (argv.includes("--tighten")) {
    const next: typeof marks = {};
    for (const [key, n] of Object.entries(tightened(held, measured))) {
      const [pkg, ...file] = key.split("/");
      (next[pkg] ??= {})[file.join("/")] = n;
    }
    await writePackageMarks(MARK_GATE, next, parityConfig, Object.keys(marks));
    return 0;
  }
  const staleRows = staleMarks(held, measured).map((v) => ({ ...v, dimension: "raises" }));
  const failure = staleMarkFailure(label, "parity:api:raises:tighten", staleRows);
  if (failure !== null) console.error(failure);
  else console.log(`${label}: ${counted.length} differing raise(s), at the mark.`);
  return failure === null ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
  process.exitCode = await main(process.argv.slice(2));
