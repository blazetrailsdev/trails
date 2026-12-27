#!/usr/bin/env -S pnpm exec tsx
/**
 * The raise-message ratchet (RFC 0423): the raises with a message literal in a Ruby body whose
 * port throws no error of that class (`class`), or throws it with other text between the
 * interpolations (`text`), a same-file TS helper's throws included. A class named `Error` is
 * left out unless the TS body throws `Error` too: its port has another name (`PG::Error` is `PgError`).
 *
 * Counts are held to each package's raise-message-mark.json, only-shrink:
 * `--tighten` writes it DOWN. `--report` prints each finding and gates nothing.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { TS_CLASS_RENAMES } from "../conventions.js";
import { parityConfig } from "../root.js";
import { isCount, readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { loadLedgerScope, renderSkipped, skipLedgered } from "./bump-ledger.js";
import { OUTPUT_DIR, PACKAGES } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { exceedances, staleMarks, tightened } from "./lint-ambiguous-parents.js";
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
}

function messageOf(token: string): { errorClass: string; message: string[] } | null {
  const [, errorClass, json] = /^msg:([^:]+):(.*)$/s.exec(token) ?? [];
  return errorClass === undefined ? null : { errorClass, message: JSON.parse(json) as string[] };
}

/** `message` without what a port spells differently: casing, `rails`, and the `:`, `[` and `]` Ruby's `inspect` writes. */
const folded = (message: readonly string[]): string =>
  message
    .map((text) => text.replace(/[_:[\]]/g, "").trim())
    .filter((text) => text !== "")
    .join("\0")
    .toLowerCase()
    .replace(/(?<!t)rails/g, "trails");

/** The raises with a message `row`'s Ruby body holds, and those its TS body does not match. */
export function compareRaises(row: SkeletonRow): { compared: number; findings: Finding[] } {
  const ts = spliceHelperSkeletons(row.ts, row.tsHelpers);
  const thrown = new Set(ts.flatMap((t) => /^(?:throw|msg):([^:]+)/.exec(t)?.[1] ?? []));
  const messages = ts.flatMap((token) => messageOf(token) ?? []);
  const raises = row.ruby
    .flatMap((token) => messageOf(token) ?? [])
    .filter(({ errorClass }) => errorClass !== "Error" || thrown.has("Error"));
  const findings = raises.flatMap(({ errorClass, message }): Finding[] => {
    const names = [errorClass, TS_CLASS_RENAMES[errorClass] ?? errorClass];
    if (!names.some((name) => thrown.has(name)))
      return [{ ...row, shape: "class", errorClass, message }];
    const same = messages.some(
      (m) => names.includes(m.errorClass) && folded(m.message) === folded(message),
    );
    return same ? [] : [{ ...row, shape: "text", errorClass, message }];
  });
  return { compared: raises.length, findings };
}

function countsOf(findings: readonly Finding[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { package: pkg } of findings) out[pkg] = (out[pkg] ?? 0) + 1;
  return out;
}

const render = (f: Finding): string =>
  `      ${f.tsFile} ${f.tsName} (${f.rubyFile} ${f.rubyName}): ` +
  `${f.errorClass} ${JSON.stringify(f.message.join(" … "))}`;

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
  if (packages.some((pkg) => !artifact.packages.includes(pkg))) {
    console.error(`${label}: not measured: ${packages.join(", ")}. Regenerate: ${command}`);
    return 1;
  }
  const results = artifact.skeletons
    .filter((row) => scope === null || row.package === scope)
    .map(compareRaises);
  const all = results.flatMap((r) => r.findings);
  if (argv.includes("--report")) {
    for (const f of all) console.log(`${f.package} ${f.shape}\n${render(f)}`);
    const compared = results.reduce((n, r) => n + r.compared, 0);
    const [byClass, byText] = SHAPES.map((shape) => all.filter((f) => f.shape === shape).length);
    console.log(`raise messages: ${compared} read, ${byClass} by class, ${byText} by text`);
    return 0;
  }
  const { counted, skipped } = skipLedgered(all, (await loadLedgerScope()).pair);
  console.log(renderSkipped(label, skipped.length));
  const marks = scopedMarks(await readPackageMarks(MARK_GATE, isCount, parityConfig), scope);
  const grew = exceedances(marks, countsOf(counted));
  for (const g of grew) {
    console.error(`${label}: ${g.package} GREW: mark ${g.mark} → current ${g.current}`);
    for (const f of counted) if (f.package === g.package) console.error(render(f));
  }
  if (grew.length > 0) {
    console.error("Raise the class Rails raises, with its message; never raise the mark.");
    return 1;
  }
  const measured = countsOf(all);
  if (argv.includes("--tighten")) {
    const next = tightened(marks, measured);
    await writePackageMarks(MARK_GATE, next, parityConfig, Object.keys(marks));
    return 0;
  }
  const stale = staleMarks(marks, measured).map((v) => ({ ...v, dimension: "total" }));
  const failure = staleMarkFailure(label, "parity:api:raises:tighten", stale);
  if (failure !== null) console.error(failure);
  else console.log(`${label}: ${counted.length} differing raise(s), at the mark.`);
  return failure === null ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
  process.exitCode = await main(process.argv.slice(2));
