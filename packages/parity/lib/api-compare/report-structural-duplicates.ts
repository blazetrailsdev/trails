#!/usr/bin/env -S pnpm exec tsx
/**
 * Structural detection of a ruby-compat primitive re-implemented under an
 * unrecognised name (RFC 0129), read-only:
 *
 *   pnpm parity:structural-duplicates:report [--top=N]
 *
 * `no-ruby-compat-reimplementation` matches on NAMES, so it misses a copy under
 * a name nobody has thought of. This asks whether a SHAPE match closes that gap
 * and answers with a measurement; the RFC's Gate 3 section records the
 * precision and the recommendation that follows. The shape is {@link shapeOf}.
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */
import * as path from "path";
import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import { OUTPUT_DIR } from "./config.js";
import { section, tally } from "./lint-call-mismatches.js";
import { type Decl, type TsApi, declarations, runReport } from "./report-ruby-compat.js";

export const description =
  "report ruby-compat primitives re-implemented under another name (--report)";

const TS_API_PATH = path.join(OUTPUT_DIR, "ts-api.json");

const DISPATCH_CALLS = new Set(["call", "apply"]);

export type Site = {
  package: string;
  tsFile: string;
  name: string;
  line: number;
  shape: string;
  alias: boolean;
  delegation: boolean;
};

/**
 * The comparable shape of a body — the `skeleton` `extract-ts-api.ts` computes
 * (control flow and call sequence, identifiers erased), then the literal
 * arguments it passes, which for some primitives are the whole signal. `id:`
 * args are identifiers and `?` a literal the extractor could not represent, so
 * neither is kept — except the receiver of a `call` / `apply` (`id:helper`,
 * `call:helper` for `this.helper.call`), which is the function being invoked:
 * the skeleton records that step as `ref:call`, so erasing it too would make
 * every one-line `helper.call(this)` delegation match
 * `cmpint.call(this, other) < 0`. A receiver the extractor does not record
 * (`this`, a constant) stays erased there. Last come the `shapeTokens`, what
 * the skeleton and the descriptors both erase: without them `Promise.resolve()`
 * matches a bare `resolve()`, `map.get(k)` matches `ary[0]`, `a && !b` matches
 * `a && b ? x : y`, and two `ArgumentError` raises match whatever their
 * template says. `undefined` for a body with no skeleton (an overload
 * signature), which cannot compare.
 */
export function shapeOf(decl: Decl): string | undefined {
  if (decl.skeleton === undefined || decl.skeleton.length === 0) return undefined;
  const literals: string[] = [];
  for (const call of decl.callArgs ?? []) {
    if (DISPATCH_CALLS.has(call.name) && call.recv !== undefined)
      literals.push(`callee:${call.recv}`);
    for (const arg of call.args ?? [])
      if (!arg.startsWith("id:") && arg !== "?") literals.push(arg);
  }
  const erased = decl.shapeTokens === undefined ? "" : `|${decl.shapeTokens.join(",")}`;
  return `${decl.skeleton.join(",")}|${literals.join(",")}${erased}`;
}

/** Every declaration flattened to a comparable site; `declarations` already
 *  yields each once. */
export function sites(api: TsApi): Site[] {
  const out: Site[] = [];
  for (const { package: pkg, tsFile, decl, siblings } of declarations(api)) {
    const shape = shapeOf(decl);
    if (shape === undefined) continue;
    const [step, ...rest] = decl.skeleton ?? [];
    const alias =
      rest.length === 0 && step.startsWith("ref:") && siblings?.has(step.slice(4)) === true;
    const delegation =
      rest.length === 0 &&
      shape === `${step}|` &&
      decl.callArgs?.length === 1 &&
      step === `ref:${decl.callArgs[0].name}`;
    const line = decl.line ?? 0;
    out.push({ package: pkg, tsFile, name: decl.name, line, shape, alias, delegation });
  }
  return out;
}

function siteKey(s: Site): string {
  return `${s.package}/${s.tsFile}:${s.line} ${s.name}`;
}

/**
 * Candidates sharing a ruby-compat export's shape, grouped by export NAME —
 * `index.ts` re-exports every primitive, so a file-keyed origin would report
 * each match twice.
 *
 * Only a primitive another package could call instead of copying is an origin.
 * A constructor is reused by extending its class, never by calling it. A
 * class method whose whole body is one step onto a member of its own class is
 * Ruby's `alias` (`Tempfile#length` is `size`, `MatchData#eql?` is `==`), so a
 * same-shaped member elsewhere aliases its own class rather than
 * re-implementing this one. A body that is one call whose receiver and
 * arguments are all identifiers (`allocators.set(klass, func)`, `block()`,
 * `registry.get(name)`) has nothing left once identifiers are erased, so it
 * matches every one-line `Map#set` / `Map#get` / `clear` in the tree. A
 * one-step method that reaches anything else (`StringIO#binmode` reads
 * `ASCII_8BIT`) stays an origin.
 */
export function matches(api: TsApi): Map<string, Site[]> {
  const all = sites(api);
  const byShape = new Map<string, Site[]>();
  for (const s of all) {
    if (s.package === "ruby-compat") continue;
    const bucket = byShape.get(s.shape) ?? [];
    bucket.push(s);
    byShape.set(s.shape, bucket);
  }
  const found = new Map<string, Site[]>();
  for (const origin of all) {
    if (origin.package !== "ruby-compat" || origin.name === "constructor") continue;
    if (origin.alias || origin.delegation) continue;
    const hits = byShape.get(origin.shape);
    if (hits === undefined) continue;
    const seen = new Set((found.get(origin.name) ?? []).map(siteKey));
    found.set(origin.name, [
      ...(found.get(origin.name) ?? []),
      ...hits.filter((h) => !seen.has(siteKey(h))),
    ]);
  }
  return found;
}

export function renderReport(api: TsApi, top: number): string {
  const found = matches(api);
  const flat = [...found].flatMap(([origin, hits]) => hits.map((h) => ({ origin, ...h })));
  const lines = [
    `structural duplicate report: ${flat.length} candidate(s) across ` +
      `${found.size} ruby-compat export(s) with a shape match`,
    section(
      "By export",
      tally(flat, (h) => h.origin),
    ),
  ];
  for (const [origin, hits] of [...found].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(
      section(
        origin,
        hits.slice(0, top).map((h) => [`${h.package}/${h.tsFile}:${h.line}  ${h.name}`, 1]),
      ),
    );
  }
  return lines.join("\n");
}

export function main(argv: string[] = []): Promise<number> {
  return runReport(argv, "structural duplicate report", async (top) =>
    renderReport(JSON.parse(await readFile(TS_API_PATH, "utf8")) as TsApi, top),
  );
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "")) {
  process.exit(await main(process.argv.slice(2)));
}
