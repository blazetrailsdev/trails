/**
 * The fact index's row types (RFC 0285 § 1).
 *
 * A fact is one row about one source file. Both sides populate the same
 * kinds, and a gate reads facts and nothing else. Pure types and two pure
 * functions: no I/O, no `process`.
 */
import type { MethodInfo, ParamInfo } from "../../types.js";
import type { TestGate } from "../../test-compare/types.js";

export type Side = "ruby" | "ts";

export interface FileRef {
  side: Side;
  package: string;
  /** Relative to the package's TS root or the gem's Ruby root, POSIX. */
  file: string;
}

interface Row extends FileRef {
  /** Null where the source of the row records no line (a class in today's manifests). */
  line: number | null;
}

/** A class or module declaration. `id` is unique within the index. */
export interface ClassFact extends Row {
  kind: "class";
  id: string;
  name: string;
  declaration: "class" | "module";
  /** The qualified Ruby path (`ActiveModel::API`), where the source records one. */
  rubyPath: string | null;
  /** On a barrel entry, the `file:Name` key of the declaration it re-exports; null on the declaration itself. */
  reExportedFrom: string | null;
  superclass: string | null;
  /** The file the superclass is declared in, where the source records it. */
  superclassFile: string | null;
  includes: string[];
  prepends: string[];
  extends: string[];
  /** Ruby only: the ivars, without `@`, the instance side assigns (`ClassInfo.ivars`); empty on the TS side. */
  ivars: string[];
  /** Ruby only: the ivars assigned on the class object (`ClassInfo.classIvars`). */
  classIvars: string[];
}

/**
 * Today's manifests do not tell a TS getter from a zero-argument method, so an
 * accessor is a `method` row until the extraction records the difference.
 */
export type MemberKind = "method" | "constant";

/**
 * A method or constant. `owner` is its class's id, or null for a file-level
 * member. `file` is where the member is declared; `hostFile` is the file whose
 * class surface carries it, which differs for a synthesized mixin or a
 * merged host (`MethodInfo.declaredIn`).
 */
export interface MemberFact extends Row {
  kind: "member";
  id: string;
  owner: string | null;
  hostFile: string;
  name: string;
  memberKind: MemberKind;
  static: boolean;
  visibility: MethodInfo["visibility"];
  params: ParamInfo[];
  /** Whether a predicate's type can hold a boolean; null where the source does not say. */
  admitsBoolean: boolean | null;
  endLine: number | null;
}

/** One name in a member body's call set. */
export interface CallFact extends Row {
  kind: "call";
  member: string;
  name: string;
}

/** One call site of a member body, with its argument stream. */
export interface CallArgsFact extends Row {
  kind: "callArgs";
  member: string;
  name: string;
  args: string[];
  flags: string[];
  recv: string | null;
}

export type TagName =
  | "internal"
  | "noRailsEquivalent"
  | "perf"
  | "missingRailsCall"
  | "missingRailsArgs"
  | "missingRailsName"
  | "inventedArm"
  | "inlinedFrom";

/**
 * A JSDoc tag. `subject` is the id of the member or class it documents, or
 * null for a file-level tag. Read from today's manifests, `internal` is
 * recorded only on a public TS member: the manifest's `internal` flag also
 * marks every private or protected member, tagged or not.
 */
export interface TagFact extends Row {
  kind: "tag";
  tag: TagName;
  subject: string | null;
  value: string | null;
}

/** One control token (branch, guard, throw site) of a member body, in body order. */
export interface ArmFact extends Row {
  kind: "arm";
  member: string;
  position: number;
  token: string;
}

/**
 * A `PERMANENT` / `CONVERGEABLE <story-id>` token and the tag that carries it.
 * Read from today's manifests, only `noRailsEquivalent`, `missingRailsCall`
 * and `missingRailsArgs` keep their reason text; a receipt on `inventedArm`,
 * `missingRailsName` or `perf` is not in the manifest and has no row.
 */
export interface ReceiptFact extends Row {
  kind: "receipt";
  tag: TagName;
  subject: string | null;
  token: "PERMANENT" | "CONVERGEABLE";
  story: string | null;
}

export interface TestFact extends Row {
  kind: "test";
  name: string;
  ancestors: string[];
  gate: TestGate | null;
  pending: boolean;
  assertionCount: number | null;
  assertionKinds: string[];
}

export type Fact =
  | ClassFact
  | MemberFact
  | CallFact
  | CallArgsFact
  | TagFact
  | ArmFact
  | ReceiptFact
  | TestFact;

export type FactKind = Fact["kind"];

/** `side:package:file:Owner#name` for an instance member, `.name` for a static one, `:name` at file level. */
export function memberId(
  file: FileRef,
  owner: string | null,
  name: string,
  isStatic: boolean,
): string {
  const prefix = `${file.side}:${file.package}:${file.file}:`;
  return owner === null ? `${prefix}:${name}` : `${prefix}${owner}${isStatic ? "." : "#"}${name}`;
}

export function classId(file: FileRef, name: string): string {
  return `${file.side}:${file.package}:${file.file}:${name}`;
}

/** What a gate reports. Its id is what `parity explain`, baselines and the equivalence harness key on. */
export interface Finding {
  gate: string;
  package: string;
  file: string;
  subject: string;
  kind: string;
  line: number | null;
  message: string;
}

/** Stable across runs: built from the five identifying fields only, `|`-joined with `|` and `\` escaped. */
export function findingId(
  finding: Pick<Finding, "gate" | "package" | "file" | "subject" | "kind">,
): string {
  return [finding.gate, finding.package, finding.file, finding.subject, finding.kind]
    .map((part) => part.replace(/[\\|]/g, "\\$&"))
    .join("|");
}
