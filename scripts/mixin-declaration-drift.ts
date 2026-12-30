/**
 * Drift lint: a mixed-in module class vs the adapter interface that declares it.
 *
 * `include()` installs a mixin class's methods on the adapter prototype at
 * runtime. TypeScript cannot see them on the class type, so each adapter
 * restates the mixed-in surface in a declaration-merged
 * `export interface <Adapter> { ... }`. Declaration merging never checks that
 * interface against the mixin: change a signature in the mixin class and the
 * adapter's declared type silently goes stale, leaving call sites typed against
 * a signature that no longer exists.
 *
 * `Included<>` from @blazetrails/activesupport does not close this: for a class
 * module `keyof` widens to `string`, so the mapped type collapses to `{}` with
 * no error and every call falls back to the base signature.
 *
 * This module compares the two by source signature. Only names present in BOTH
 * the interface and the mixin's public instance methods are compared — an
 * interface member sourced from somewhere else (a concrete subclass) is not the
 * mixin's business, and a mixin method the interface omits is a safe failure
 * (call sites error rather than typecheck against a lie).
 *
 * Constraints: no `node:` specifiers, no `process` references.
 */

import * as ts from "typescript/ast";
import { parseSource } from "../packages/parity/lib/parse-source.js";

export interface SignatureEntry {
  name: string;
  signature: string;
}

export interface Drift {
  name: string;
  mixin: string;
  declared: string;
}

function parse(fileName: string, source: string): ts.SourceFile {
  return parseSource(fileName, source);
}

/**
 * Type text with every space, leading union pipe, and trailing type-literal
 * member separator removed — all three are things Prettier adds or drops when a
 * type wraps, so the two declarations compare on what they mean rather than on
 * how they happened to be formatted.
 */
function typeText(node: ts.TypeNode | undefined): string | null {
  if (!node) return null;
  return node.getText().replace(/\s+/g, "").replace(/^\|/, "").replace(/;\}/g, "}");
}

/**
 * Normalized signature: type parameters, parameters, return type. Class-only
 * spellings that an interface cannot express are erased so they never read as
 * drift — a `this` parameter, a defaulted parameter (which the interface spells
 * `?`), a destructured element's default, and the `_` prefix an unused
 * parameter carries.
 *
 * A parameter typed only by inference (`columnName = "id"`) has no annotation to
 * compare, so its type is `null` — a wildcard the declared side always matches.
 */
function signatureOf(node: ts.MethodDeclaration | ts.MethodSignatureDeclaration): string {
  const typeParams = node.typeParameters?.length
    ? `<${node.typeParameters.map((p) => p.getText().replace(/\s+/g, "")).join(",")}>`
    : "";
  const params = node.parameters
    .filter((p) => !(ts.isIdentifier(p.name) && p.name.text === "this"))
    .map((p, i, all) => {
      const dots = p.dotDotDotToken ? "..." : "";
      const optional = p.questionToken || p.initializer ? "?" : "";
      const name = (
        i === all.length - 1 ? kwargsNameText(p.name) : bindingNameText(p.name)
      ).replace(/^_+/, "");
      const type = p.type ? typeText(p.type) : p.initializer ? WILDCARD : "";
      return `${dots}${name}${optional}: ${type}`;
    })
    .join(", ");
  return `${typeParams}(${params}): ${typeText(node.type) ?? ""}`;
}

/**
 * A trailing Ruby kwargs pattern, `{ ifExists, ...options }`, compares as its
 * `**options` rest, `options`: TypeScript rejects an optional destructured
 * parameter with no initializer in an interface (TS2339), so the declaration
 * names it plainly, and its explicit keys are left to the type literal.
 */
function kwargsNameText(name: ts.BindingName): string {
  if (ts.isObjectBindingPattern(name)) {
    const rest = name.elements.find((e) => e.dotDotDotToken && e.name && ts.isIdentifier(e.name));
    if (rest) return (rest.name as ts.Identifier).text;
  }
  return bindingNameText(name);
}

function bindingNameText(name: ts.BindingName): string {
  if (ts.isIdentifier(name)) return name.text;
  const elements = name.elements.map((e) => {
    if (!e.name) return "";
    const property = e.propertyName ? `${e.propertyName.getText()}: ` : "";
    return `${e.dotDotDotToken ? "..." : ""}${property}${bindingNameText(e.name)}`;
  });
  return ts.isObjectBindingPattern(name)
    ? `{ ${elements.join(", ")} }`
    : `[${elements.join(", ")}]`;
}

/** Stands in for a parameter type TypeScript infers rather than spells. */
const WILDCARD = "*";

/**
 * A getter's signature, spelled the way an interface has to restate it: a
 * property type. `get schemaCreation(): T` on the mixin is `readonly
 * schemaCreation: T` on the interface, so both sides normalize to `: T`.
 */
function propertySignatureOf(
  node: ts.GetAccessorDeclaration | ts.PropertySignatureDeclaration,
): string {
  return `: ${typeText(node.type) ?? ""}`;
}

function isPublicInstanceMember(
  member: ts.ClassElement,
): member is ts.MethodDeclaration | ts.GetAccessorDeclaration {
  if (!ts.isMethodDeclaration(member) && !ts.isGetAccessorDeclaration(member)) return false;
  const modifiers = member.getModifiers() ?? [];
  return !modifiers.some(
    (m) =>
      m.kind === ts.SyntaxKind.PrivateKeyword ||
      m.kind === ts.SyntaxKind.ProtectedKeyword ||
      m.kind === ts.SyntaxKind.StaticKeyword,
  );
}

/** Public instance method and getter signatures of `className` in `source`. */
export function mixinSignatures(
  fileName: string,
  source: string,
  className: string,
): SignatureEntry[] {
  const entries: SignatureEntry[] = [];
  for (const statement of parse(fileName, source).statements) {
    if (!ts.isClassDeclaration(statement) || statement.name?.text !== className) continue;
    for (const member of statement.members) {
      if (!isPublicInstanceMember(member)) continue;
      const name = member.name.getText();
      if (name.startsWith("#")) continue;
      entries.push({
        name,
        signature: ts.isGetAccessorDeclaration(member)
          ? propertySignatureOf(member)
          : signatureOf(member),
      });
    }
  }
  return entries;
}

/**
 * A member whose leading comment carries `drift-ok:` declares a signature that
 * deliberately differs from the mixin's — a concrete subclass widening the
 * return type, say — and states why right there. It is exempt from the diff.
 */
export const WAIVER = "drift-ok:";

function isWaived(source: string, member: ts.TypeElement): boolean {
  return (ts.getLeadingCommentRanges(source, member.pos) ?? []).some((range) =>
    source.slice(range.pos, range.end).includes(WAIVER),
  );
}

/** Method- and property-member signatures of `interface <interfaceName>` in `source`. */
export function interfaceSignatures(
  fileName: string,
  source: string,
  interfaceName: string,
): SignatureEntry[] {
  const entries: SignatureEntry[] = [];
  for (const statement of parse(fileName, source).statements) {
    if (!ts.isInterfaceDeclaration(statement) || statement.name.text !== interfaceName) continue;
    for (const member of statement.members) {
      if (isWaived(source, member)) continue;
      if (ts.isMethodSignatureDeclaration(member)) {
        entries.push({ name: member.name.getText(), signature: signatureOf(member) });
      } else if (ts.isPropertySignatureDeclaration(member)) {
        entries.push({ name: member.name.getText(), signature: propertySignatureOf(member) });
      }
    }
  }
  return entries;
}

/**
 * Names the interface declares as required methods — the set that must exist at
 * runtime. Optional members (`explain?`) declare a method the base may not have
 * at all and callers reach with `?.`, so they are excluded; waived members are
 * excluded for the reason their comment gives.
 */
export function requiredInterfaceMethodNames(
  fileName: string,
  source: string,
  interfaceName: string,
): string[] {
  const names: string[] = [];
  for (const statement of parse(fileName, source).statements) {
    if (!ts.isInterfaceDeclaration(statement) || statement.name.text !== interfaceName) continue;
    for (const member of statement.members) {
      if (!ts.isMethodSignatureDeclaration(member) && !ts.isPropertySignatureDeclaration(member))
        continue;
      if (member.postfixToken?.kind === ts.SyntaxKind.QuestionToken || isWaived(source, member))
        continue;
      names.push(member.name.getText());
    }
  }
  return [...new Set(names)];
}

/**
 * Declared method names nothing on the prototype chain provides. A mixin method
 * that is renamed or deleted leaves its interface declaration behind, and
 * `include()` stops installing it — call sites keep typechecking against a
 * method that is no longer there. The chain (not just the mixin) is the
 * reference because an adapter's interface also restates methods its own class,
 * its superclasses, and its other mixins provide.
 */
export function findUninstalled(declaredNames: string[], prototype: object): string[] {
  return declaredNames.filter((name) => !(name in prototype)).sort();
}

/** Signature equality, with the mixin's inferred-type wildcards matching anything. */
export function matches(mixinSignature: string, declaredSignature: string): boolean {
  if (!mixinSignature.includes(WILDCARD)) return mixinSignature === declaredSignature;
  const pattern = mixinSignature
    .split(WILDCARD)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*?");
  return new RegExp(`^${pattern}$`).test(declaredSignature);
}

/**
 * Names declared by the interface whose signature no longer matches the mixin's.
 * A name the interface declares more than once is an overload set, which a
 * single mixin method cannot be compared against — those are skipped.
 */
export function findDrift(mixin: SignatureEntry[], declared: SignatureEntry[]): Drift[] {
  const mixinByName = new Map<string, SignatureEntry[]>();
  for (const entry of mixin) {
    mixinByName.set(entry.name, [...(mixinByName.get(entry.name) ?? []), entry]);
  }
  const declaredByName = new Map<string, SignatureEntry[]>();
  for (const entry of declared) {
    declaredByName.set(entry.name, [...(declaredByName.get(entry.name) ?? []), entry]);
  }

  const drift: Drift[] = [];
  for (const [name, declaredEntries] of declaredByName) {
    const mixinEntries = mixinByName.get(name);
    if (!mixinEntries || mixinEntries.length !== 1 || declaredEntries.length !== 1) continue;
    if (matches(mixinEntries[0].signature, declaredEntries[0].signature)) continue;
    drift.push({
      name,
      mixin: mixinEntries[0].signature,
      declared: declaredEntries[0].signature,
    });
  }
  return drift.sort((a, b) => a.name.localeCompare(b.name));
}
