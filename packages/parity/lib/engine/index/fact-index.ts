/**
 * The query API gates read (RFC 0285 § 1). Built once from a flat list of
 * facts and the file pairing; every query answers from a map made at
 * construction, or from one made on its first call. Pure: no I/O, no
 * `process`.
 */
import type {
  ArmFact,
  CallArgsFact,
  CallFact,
  ClassFact,
  Fact,
  FactKind,
  FileRef,
  MemberFact,
  ReceiptFact,
  Side,
  TagFact,
  TestFact,
} from "./facts.js";

/** A Ruby file and the TS file it ports to, both relative to their package roots. */
export interface FilePair {
  package: string;
  rubyFile: string;
  tsFile: string;
}

/** One recorded parent or mixin edge. `to` is the name as the source writes it. */
export interface IncludeEdge {
  from: ClassFact;
  kind: "superclass" | "include" | "prepend" | "extend";
  to: string;
}

type Of<K extends FactKind> = Extract<Fact, { kind: K }>;

const fileKey = (ref: FileRef) => `${ref.side}:${ref.package}:${ref.file}`;
const packageKey = (side: Side, pkg: string) => `${side}:${pkg}`;

function group<T>(rows: Iterable<T>, key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const bucket = out.get(k);
    if (bucket) bucket.push(row);
    else out.set(k, [row]);
  }
  return out;
}

export class FactIndex {
  readonly facts: readonly Fact[];
  readonly pairs: readonly FilePair[];
  private readonly byFile = new Map<FactKind, Map<string, Fact[]>>();
  private readonly byPackage = new Map<FactKind, Map<string, Fact[]>>();
  private readonly byMember = new Map<FactKind, Map<string, Fact[]>>();
  private readonly memberById = new Map<string, MemberFact>();
  private readonly membersByOwner: Map<string, MemberFact[]>;
  private readonly pairsByFile: Map<string, FileRef[]>;
  private readonly graphs = new Map<string, IncludeEdge[]>();
  private readonly includersByClass = new Map<string, Map<string, IncludeEdge[]>>();

  constructor(facts: Fact[], pairs: FilePair[] = []) {
    this.facts = facts;
    this.pairs = pairs;
    for (const [kind, rows] of group(facts, (fact) => fact.kind) as Map<FactKind, Fact[]>) {
      this.byFile.set(kind, group(rows, fileKey));
      this.byPackage.set(
        kind,
        group(rows, (row) => packageKey(row.side, row.package)),
      );
      this.byMember.set(
        kind,
        group(rows, (row) => ("member" in row ? row.member : "")),
      );
    }
    const members = this.byPackageAll("member");
    for (const member of members) this.memberById.set(member.id, member);
    this.membersByOwner = group(
      members.filter((m) => m.owner !== null),
      (m) => m.owner!,
    );
    this.pairsByFile = new Map();
    for (const p of pairs) {
      const ruby: FileRef = { side: "ruby", package: p.package, file: p.rubyFile };
      const ts: FileRef = { side: "ts", package: p.package, file: p.tsFile };
      for (const [from, to] of [
        [ts, ruby],
        [ruby, ts],
      ] as const) {
        const bucket = this.pairsByFile.get(fileKey(from));
        if (bucket) bucket.push(to);
        else this.pairsByFile.set(fileKey(from), [to]);
      }
    }
  }

  private byPackageAll<K extends FactKind>(kind: K): Of<K>[] {
    return [...(this.byPackage.get(kind)?.values() ?? [])].flat() as Of<K>[];
  }

  private inFile<K extends FactKind>(kind: K, file: FileRef): Of<K>[] {
    return (this.byFile.get(kind)?.get(fileKey(file)) ?? []) as Of<K>[];
  }

  private inPackage<K extends FactKind>(kind: K, side: Side, pkg: string): Of<K>[] {
    return (this.byPackage.get(kind)?.get(packageKey(side, pkg)) ?? []) as Of<K>[];
  }

  private ofMember<K extends "call" | "callArgs" | "arm">(kind: K, member: MemberFact): Of<K>[] {
    return (this.byMember.get(kind)?.get(member.id) ?? []) as Of<K>[];
  }

  private scoped<K extends FactKind>(kind: K, side: Side, pkg: string, file?: string): Of<K>[] {
    return file === undefined
      ? this.inPackage(kind, side, pkg)
      : this.inFile(kind, { side, package: pkg, file });
  }

  /** Every package either side has a fact for, sorted. */
  packages(): string[] {
    return [
      ...new Set(
        [...this.byPackage.values()]
          .flatMap((m) => [...m.keys()])
          .map((k) => k.slice(k.indexOf(":") + 1)),
      ),
    ].sort();
  }

  classes(file: FileRef): ClassFact[] {
    return this.inFile("class", file);
  }

  /** The members declared in a file. A member a mixin or merged host carries is under its own file. */
  members(file: FileRef): MemberFact[] {
    return this.inFile("member", file);
  }

  member(id: string): MemberFact | null {
    return this.memberById.get(id) ?? null;
  }

  /** A class's whole recorded surface, synthesized and merged members included. */
  membersOf(owner: ClassFact): MemberFact[] {
    return this.membersByOwner.get(owner.id) ?? [];
  }

  callsOf(member: MemberFact): CallFact[] {
    return this.ofMember("call", member);
  }

  callArgsOf(member: MemberFact): CallArgsFact[] {
    return this.ofMember("callArgs", member);
  }

  armsOf(member: MemberFact): ArmFact[] {
    return this.ofMember("arm", member);
  }

  /** Tags in a package, or in one file of it when `file` is given. */
  tagsIn(side: Side, pkg: string, file?: string): TagFact[] {
    return this.scoped("tag", side, pkg, file);
  }

  receiptsIn(side: Side, pkg: string, file?: string): ReceiptFact[] {
    return this.scoped("receipt", side, pkg, file);
  }

  testsIn(side: Side, pkg: string, file?: string): TestFact[] {
    return this.scoped("test", side, pkg, file);
  }

  /**
   * The files on the other side a file pairs with: the Ruby files a TS file
   * ports (several, where an override folds them into one), or the one TS
   * file a Ruby file ports to, whether or not that file exists yet.
   */
  pair(file: FileRef): FileRef[] {
    return this.pairsByFile.get(fileKey(file)) ?? [];
  }

  /** A package's recorded edges, per class: its superclass, then includes, prepends and extends. */
  includeGraph(side: Side, pkg: string): IncludeEdge[] {
    const key = packageKey(side, pkg);
    let edges = this.graphs.get(key);
    if (!edges) {
      edges = this.inPackage("class", side, pkg).flatMap((from) => [
        ...(from.superclass === null
          ? []
          : [{ from, kind: "superclass" as const, to: from.superclass }]),
        ...from.includes.map((to) => ({ from, kind: "include" as const, to })),
        ...from.prepends.map((to) => ({ from, kind: "prepend" as const, to })),
        ...from.extends.map((to) => ({ from, kind: "extend" as const, to })),
      ]);
      this.graphs.set(key, edges);
    }
    return edges;
  }

  /**
   * The edges that name `target`, by its name or its Ruby path, read as the
   * recorded-edge walk in `api-compare/include-graph.ts` reads them
   * (`buildIncludeGraph`, `includeGraphEntities`): only within the package, a
   * barrel re-export entry collapses onto the declaration it re-exports and
   * still answers its own name, and an edge is followed only to a name that
   * resolves to exactly one declaration.
   */
  includers(target: ClassFact): IncludeEdge[] {
    const key = packageKey(target.side, target.package);
    let byTarget = this.includersByClass.get(key);
    if (!byTarget) {
      const classes = this.inPackage("class", target.side, target.package);
      const byFileName = new Map(classes.map((c) => [`${c.file}:${c.name}`, c]));
      const origin = (c: ClassFact): ClassFact => {
        const seen = new Set<string>();
        let current = c;
        while (current.reExportedFrom !== null && !seen.has(current.reExportedFrom)) {
          seen.add(current.reExportedFrom);
          const next = byFileName.get(current.reExportedFrom);
          if (!next) break;
          current = next;
        }
        return current;
      };
      const named = new Map<string, Set<ClassFact>>();
      for (const c of classes) {
        for (const name of new Set([c.name, c.rubyPath ?? c.name])) {
          const origins = named.get(name) ?? new Set<ClassFact>();
          origins.add(origin(c));
          named.set(name, origins);
        }
      }
      byTarget = new Map();
      for (const edge of this.includeGraph(target.side, target.package)) {
        if (edge.kind === "superclass") continue;
        const resolved = [...(named.get(edge.to) ?? [])];
        if (resolved.length !== 1) continue;
        const id = resolved[0].id;
        const bucket = byTarget.get(id);
        if (bucket) bucket.push(edge);
        else byTarget.set(id, [edge]);
      }
      this.includersByClass.set(key, byTarget);
    }
    return byTarget.get(target.id) ?? [];
  }
}
