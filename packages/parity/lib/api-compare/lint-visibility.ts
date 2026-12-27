#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the visibility ratchet (RFC 0423): a method Rails makes private or
 * protected whose TS counterpart is plain public, neither `private` / `protected`
 * nor `@internal`. TS visibility is erased at run time
 * (docs/porting/visibility.md), so nothing but a compare-time gate can see it.
 *
 * Each TS declaration is held to the Ruby entity it mirrors, on its own seat:
 * a class member to the same-named class's instance or class half, a
 * `ClassMethods` member to that half of the file's concerns, a top-level function
 * to every entity of the file. A name counts only where every Ruby method it can
 * spell there is private, an entity's own `def` outranking a mixed-in one's. An
 * alias is left out: Ruby gives it its target's visibility
 * (vendor/ruby/v3.3.11/vm_method.c:2316) and the manifest its section's. So is a
 * `_name` under a Ruby `name`, which mirrors the ivar.
 *
 * Fails when a package's count rises above, or its mark is left above, its
 * `visibility-mark.json`; no mark is zero. `--tighten` writes DOWN and there is
 * no reseed. A scoped manifest lacks ancestors in other packages, so a mark is
 * stale only over the whole surface. `--report` lists every row, and as advisory each Rails-public
 * method whose port is `private` or `protected`.
 *
 * Reads `ts-api.json` and `rails-api.json`; run `pnpm parity:api` first.
 *
 * Hard rules: no node:* imports, async fs only, no third-party runtime deps.
 */
import * as path from "path";
import { fileURLToPath } from "url";
import type { ApiManifest, ClassInfo, MethodInfo } from "@blazetrails/parity/types";
import { isRubyOnlyClass, isScopedSkip, rubyFileToTs, rubyMethodToTs } from "../conventions.js";
import { parityConfig } from "../root.js";
import { readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { loadLedgerScope, renderSkipped } from "./bump-ledger.js";
import { OUTPUT_DIR } from "./config.js";
import {
  ancestorsFor,
  indexEntities,
  rubyPackages,
  type RubyEntity,
  type RubyMethod,
} from "./entity-ancestors.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { exceedances, staleMarks, tightened } from "./lint-ambiguous-parents.js";
import { loadManifests } from "./manifests.js";
import { staleMarkFailure, unmeasuredPackages } from "./param-name-mark.js";
import { projectPrivateNames, type Visibility } from "./privates-projection.js";
import { scopeOf, scopedMarks } from "./scope.js";

export const description = "gate Rails-private methods ported public (--tighten narrows the marks)";

/** The gate key of each package's `visibility-mark.json`. */
export const VISIBILITY_MARK_GATE = "visibility";

export const FIX =
  "Rails makes the method private or protected. Mark the port `private` / `protected` and\n" +
  "`@internal`, or move it to its module's private section, rather than raising the mark.\n";

export interface VisibilityRow {
  package: string;
  tsFile: string;
  tsName: string;
  /** The TS declaration holding the name; null for a top-level function. */
  tsOwner: string | null;
  rubyFile: string;
  rubyName: string;
  rubyLine: number | null;
  rubyVisibility: MethodInfo["visibility"];
  tsVisibility: MethodInfo["visibility"];
}

type Seat = "instance" | "class";

/** The Ruby methods one TS owner's seat can port, by Ruby name. */
class Bucket {
  readonly methods = new Map<string, { method: RubyMethod; rubyFile: string }[]>();

  add(chain: readonly { file: string; methods: readonly RubyMethod[] }[]): void {
    const seen = new Set<string>();
    for (const { file, methods } of chain) {
      for (const method of methods) {
        if (seen.has(method.name)) continue;
        const held = this.methods.get(method.name) ?? [];
        this.methods.set(method.name, [...held, { method, rubyFile: method.file ?? file }]);
      }
      for (const { name } of methods) seen.add(name);
    }
  }

  /** TS spelling to the Ruby method it ports, where every one it can spell is `hidden` or none is. */
  spellings(hidden: boolean): Map<string, { method: RubyMethod; rubyFile: string }> {
    const status = new Map<string, Visibility>();
    for (const [name, held] of this.methods) {
      const matches = held.every(({ method }) => (method.visibility !== "public") === hidden);
      status.set(name, matches ? "all-private" : "mixed");
    }
    const names = projectPrivateNames(status);
    const out = new Map<string, { method: RubyMethod; rubyFile: string }>();
    for (const [name, held] of this.methods) {
      if (status.get(name) !== "all-private") continue;
      for (const spelling of rubyMethodToTs(name) ?? [])
        if (names.has(spelling) && !out.has(spelling)) out.set(spelling, held[0]);
    }
    return out;
  }
}

interface TsMember {
  owner: string | null;
  seat: Seat | null;
  method: MethodInfo;
}

/** The members `info` itself declares, less the ones a same-file function holds the body of. */
function ownMembers(info: ClassInfo, functions: ReadonlySet<string>): TsMember[] {
  if (info.reExportedFrom || info.synthesizedMixin || info.synthesizedFileModule) return [];
  if (info.isInterface && !info.declaredAsNamespace) return [];
  const seats = [
    ["instance", info.instanceMethods],
    ["class", info.classMethods],
  ] as const;
  return seats.flatMap(([seat, methods]) =>
    methods
      .filter((m) => m.declaredIn === undefined && !(m.bodyless && functions.has(m.name)))
      .map((method) => ({ owner: info.name, seat, method })),
  );
}

/** The rows of `pkg`: `hidden` ones the gate counts, else the advisory inverse. */
export function visibilityRows(
  { ts, ruby }: { ts: ApiManifest; ruby: ApiManifest },
  packages: readonly string[],
  hidden = true,
): VisibilityRow[] {
  const rubyPkgs = rubyPackages(ruby);
  const entityByFqn = indexEntities(rubyPkgs);
  const out: VisibilityRow[] = [];
  for (const pkg of packages) {
    const [rubyPkg, tsPkg] = [rubyPkgs[pkg], ts.packages[pkg]];
    if (rubyPkg === undefined || tsPkg === undefined) continue;
    const buckets = new Map<string, Bucket>();
    const modules = new Set<string>();
    const bucket = (file: string, owner: string, seat: Seat | null): Bucket => {
      const key = `${file}\0${owner}\0${seat}`;
      return buckets.get(key) ?? buckets.set(key, new Bucket()).get(key)!;
    };
    const compared = (methods: readonly RubyMethod[], file: string): RubyMethod[] =>
      methods.filter(
        (m) =>
          m.notes !== "alias" &&
          rubyMethodToTs(m.name) !== null &&
          !isScopedSkip(m.name, m.file ?? file, pkg),
      );
    const chainOf = (entities: readonly RubyEntity[], host: RubyEntity, seat: Seat) =>
      entities.map((e) => ({
        file: e.file,
        methods: compared(
          seat === "class" && e === host
            ? (e.classMethods ?? [])
            : seat === "class"
              ? [...(e.instanceMethods ?? []), ...(e.classMethods ?? [])]
              : (e.instanceMethods ?? []),
          e.file,
        ),
      }));
    for (const [kind, entities] of [
      ["class", rubyPkg.classes ?? {}],
      ["module", rubyPkg.modules ?? {}],
    ] as const) {
      for (const host of Object.values(entities)) {
        if (host.file === "" || isRubyOnlyClass(host.fqn)) continue;
        const tsFile = rubyFileToTs(host.file, pkg);
        const name = host.fqn.split("::").at(-1)!;
        const { instance, klass } = ancestorsFor(host, entityByFqn);
        const own = entityByFqn.get(`${host.fqn}::ClassMethods`);
        const chains = {
          instance: chainOf(instance, host, "instance"),
          class: chainOf(own && !klass.includes(own) ? [...klass, own] : klass, host, "class"),
        };
        if (kind === "module") modules.add(`${tsFile}\0${name}`);
        for (const seat of ["instance", "class"] as const) {
          bucket(tsFile, name, seat).add(chains[seat]);
          bucket(tsFile, name, null).add(chains[seat]);
          bucket(tsFile, "", null).add(chains[seat]);
          const [{ methods }] = chains[seat];
          for (const file of new Set(methods.map((m) => m.file ?? host.file))) {
            const reopened = rubyFileToTs(file, pkg);
            if (reopened === tsFile) continue;
            const there = [{ file, methods: methods.filter((m) => m.file === file) }];
            for (const [owner, at] of [
              [name, seat],
              [name, null],
              ["", null],
            ] as const)
              bucket(reopened, owner, at).add(there);
            if (kind === "module") modules.add(`${reopened}\0${name}`);
          }
        }
      }
    }
    const spelled = new Map<Bucket, ReturnType<Bucket["spellings"]>>();
    const visit = (file: string, { owner, seat, method }: TsMember): void => {
      if (method.name === "constructor") return;
      const isPublic = method.visibility === "public" && method.internal !== true;
      if (hidden ? !isPublic : method.visibility === "public") return;
      const seatless = owner !== null && modules.has(`${file}\0${owner}`);
      const held = buckets.get(`${file}\0${owner ?? ""}\0${seatless ? null : seat}`);
      if (held === undefined) return;
      const names = spelled.get(held) ?? spelled.set(held, held.spellings(hidden)).get(held)!;
      const port = names.get(method.name);
      if (port === undefined) return;
      if (method.name.startsWith("_") && !port.method.name.startsWith("_")) return;
      out.push({
        package: pkg,
        tsFile: file,
        tsName: method.name,
        tsOwner: owner,
        rubyFile: port.rubyFile,
        rubyName: port.method.name,
        rubyLine: port.method.line ?? null,
        rubyVisibility: port.method.visibility,
        tsVisibility: method.visibility,
      });
    };
    const functionsOf = tsPkg.fileFunctions ?? {};
    const infos = [...Object.values(tsPkg.classes), ...Object.values(tsPkg.modules)];
    for (const info of infos) {
      const names = new Set((functionsOf[info.file ?? ""] ?? []).map((fn) => fn.name));
      for (const member of ownMembers(info, names)) visit(info.file ?? "", member);
    }
    for (const [file, functions] of Object.entries(functionsOf))
      for (const method of functions)
        if (method.reExportedFrom === undefined && method.aliasOf === undefined)
          visit(file, { owner: null, seat: null, method });
  }
  const keyOf = (r: VisibilityRow) => `${r.package}/${r.tsFile} ${r.tsOwner ?? ""} ${r.tsName}`;
  const unique = new Map(out.map((row) => [keyOf(row), row]));
  return [...unique.keys()].sort().map((key) => unique.get(key)!);
}

export function renderRow(r: VisibilityRow): string {
  const owner = r.tsOwner === null ? "" : `${r.tsOwner}.`;
  return (
    `${r.package}/${r.tsFile} ${owner}${r.tsName}: ${r.rubyVisibility} → ${r.tsVisibility} ` +
    `(${r.rubyFile}:${r.rubyLine ?? "?"} ${r.rubyName})`
  );
}

export function countsOf(
  rows: readonly VisibilityRow[],
  packages: readonly string[],
): Record<string, number> {
  const counts = Object.fromEntries(packages.map((pkg) => [pkg, 0]));
  for (const row of rows) counts[row.package]++;
  return counts;
}

export async function main(argv: string[]): Promise<number> {
  const tighten = argv.includes("--tighten");
  const scope = scopeOf(argv);
  for (const name of ["ts-api.json", "rails-api.json"]) {
    const artifact = path.join(OUTPUT_DIR, name);
    const unreadable = await unreadableArtifactMessage("visibility gate", artifact, process.env);
    if (unreadable !== null) {
      console.error(unreadable);
      return 1;
    }
  }
  const manifests = await loadManifests();
  const packages = scope === null ? Object.keys(manifests.ts.packages) : [scope];
  const committed = await readPackageMarks<number>(VISIBILITY_MARK_GATE, parityConfig);
  const marks = scopedMarks(committed, scope);
  const absent = unmeasuredPackages(
    Object.keys(manifests.ts.packages).filter((pkg) => manifests.ruby.packages[pkg] !== undefined),
    scope === null ? Object.keys(marks) : [scope],
  );
  if (absent.length > 0) {
    console.error(
      `\nvisibility gate: package(s) not measured: ${absent.join(", ")}.\n` +
        "Regenerate:  API_COMPARE_FORCE=1 pnpm parity:api\n",
    );
    return 1;
  }
  const rows = visibilityRows(manifests, packages);
  if (argv.includes("--report")) {
    for (const row of rows) console.log(renderRow(row));
    for (const row of visibilityRows(manifests, packages, false))
      console.log(`advisory ${renderRow(row)}`);
    return 0;
  }
  const ledger = await loadLedgerScope(undefined, manifests.ruby);
  const counted = rows.filter((row) => !ledger.pair(row));
  console.log(renderSkipped("visibility gate", rows.length - counted.length));
  const measured = countsOf(rows, packages);
  const grew = exceedances(marks, countsOf(counted, packages));
  if (grew.length > 0) {
    console.error(
      `\nvisibility gate: ${grew.length} package(s) GREW past the committed mark.\n${FIX}`,
    );
    for (const v of grew) {
      console.error(`  + ${v.package}: mark ${v.mark} → current ${v.current}`);
      for (const row of counted)
        if (row.package === v.package) console.error(`      ${renderRow(row)}`);
    }
    return 1;
  }
  const stale = scope === null ? staleMarks(marks, measured) : [];
  if (tighten) {
    const next = tightened(marks, measured);
    await writePackageMarks(VISIBILITY_MARK_GATE, next, parityConfig, Object.keys(marks));
    console.log(
      `Wrote each package's ${VISIBILITY_MARK_GATE}-mark.json: narrowed ${stale.length} package(s).`,
    );
    return 0;
  }
  const staleFailure = staleMarkFailure(
    "visibility gate",
    "parity:api:visibility:tighten",
    stale.map((v) => ({ ...v, dimension: "total" })),
  );
  if (staleFailure !== null) {
    console.error(staleFailure);
    return 1;
  }
  console.log(`visibility gate: OK (${rows.length} Rails-private method(s) public, at the mark)`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
  process.exitCode = await main(process.argv.slice(2));
