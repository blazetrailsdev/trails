/**
 * The query API gates read (RFC 0285 § 1). Built once from a flat list of
 * facts and the file pairing; every query answers from a map made at
 * construction. Pure: no I/O, no `process`.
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

function group<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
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

  constructor(facts: Fact[], pairs: FilePair[] = []) {
    this.facts = facts;
    this.pairs = pairs;
    for (const [kind, rows] of group(facts, (fact) => fact.kind) as Map<FactKind, Fact[]>) {
      this.byFile.set(kind, group(rows, fileKey));
      this.byPackage.set(
        kind,
        group(rows, (row) => `${row.side}:${row.package}`),
      );
      this.byMember.set(
        kind,
        group(rows, (row) => ("member" in row ? row.member : "")),
      );
    }
    for (const fact of facts) if (fact.kind === "member") this.memberById.set(fact.id, fact);
  }

  private inFile<K extends FactKind>(kind: K, file: FileRef): Of<K>[] {
    return (this.byFile.get(kind)?.get(fileKey(file)) ?? []) as Of<K>[];
  }

  private inPackage<K extends FactKind>(kind: K, side: Side, pkg: string): Of<K>[] {
    return (this.byPackage.get(kind)?.get(`${side}:${pkg}`) ?? []) as Of<K>[];
  }

  private ofMember<K extends "call" | "callArgs" | "arm">(kind: K, member: MemberFact): Of<K>[] {
    return (this.byMember.get(kind)?.get(member.id) ?? []) as Of<K>[];
  }

  /** Every package either side has a fact for, sorted. */
  packages(): string[] {
    return [...new Set(this.facts.map((fact) => fact.package))].sort();
  }

  classes(file: FileRef): ClassFact[] {
    return this.inFile("class", file);
  }

  members(file: FileRef): MemberFact[] {
    return this.inFile("member", file);
  }

  member(id: string): MemberFact | null {
    return this.memberById.get(id) ?? null;
  }

  membersOf(owner: ClassFact): MemberFact[] {
    return this.inPackage("member", owner.side, owner.package).filter((m) => m.owner === owner.id);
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

  private scoped<K extends FactKind>(kind: K, side: Side, pkg: string, file?: string): Of<K>[] {
    return file === undefined
      ? this.inPackage(kind, side, pkg)
      : this.inFile(kind, { side, package: pkg, file });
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
    return this.pairs
      .filter(
        (p) =>
          p.package === file.package && (file.side === "ts" ? p.tsFile : p.rubyFile) === file.file,
      )
      .map((p) =>
        file.side === "ts"
          ? { side: "ruby", package: p.package, file: p.rubyFile }
          : { side: "ts", package: p.package, file: p.tsFile },
      );
  }

  /** A package's recorded superclass and mixin edges, in declaration order. */
  includeGraph(side: Side, pkg: string): IncludeEdge[] {
    return this.inPackage("class", side, pkg).flatMap((from) => [
      ...(from.superclass === null
        ? []
        : [{ from, kind: "superclass" as const, to: from.superclass }]),
      ...from.includes.map((to) => ({ from, kind: "include" as const, to })),
      ...from.prepends.map((to) => ({ from, kind: "prepend" as const, to })),
      ...from.extends.map((to) => ({ from, kind: "extend" as const, to })),
    ]);
  }

  /**
   * The edges that name `target`, by its name or its Ruby path. Package-scoped,
   * as the recorded-edge walk in `api-compare/include-graph.ts` is: an edge
   * resolving only in another package never lends a class its members.
   */
  includers(target: ClassFact): IncludeEdge[] {
    return this.includeGraph(target.side, target.package).filter(
      (edge) => edge.to === target.name || edge.to === target.rubyPath,
    );
  }
}
