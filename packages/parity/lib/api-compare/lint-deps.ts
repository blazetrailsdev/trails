#!/usr/bin/env -S pnpm exec tsx
/**
 * Cross-package dependency lint.
 *
 * For each Rails method that uses a sibling package (e.g., ActiveRecord → Arel),
 * checks whether the corresponding TypeScript method also uses it. Reports a
 * score and per-file details, similar to parity:api.
 *
 * Usage:
 *   pnpm exec tsx packages/parity/lib/api-compare/lint-deps.ts [--package activerecord] [--dep arel]
 */

import * as fs from "fs";
import * as path from "path";
import { COMPARED_TS_FILES, walkTsFilesSync } from "./ts-file-walk.js";
import { fileURLToPath } from "url";
import * as ts from "typescript-5";
import type { ApiManifest, ClassInfo } from "@blazetrails/parity/types";
import { OUTPUT_DIR, PACKAGE_DIR_OVERRIDES, packageDirPath, packageSrcDir } from "./config.js";
import { rubyFileToTs, rubyMethodToTs } from "@blazetrails/parity/conventions";
import { isNotImplementedStub } from "./extract-ts-api.js";
import { unreadableArtifactMessage } from "./gate-regen.js";

export const description = "lint cross-package imports against the Rails gem dependency graph";

// ---------------------------------------------------------------------------
// Dependency rules — add new entries to extend to other packages
// ---------------------------------------------------------------------------

interface DepRule {
  package: string;
  dependency: string;
  tsImport: string;
  tsIdentifiers: string[];
  blocking: boolean;
}

export const RULES: DepRule[] = [
  {
    package: "activerecord",
    dependency: "arel",
    tsImport: "@blazetrails/arel",
    tsIdentifiers: ["arelTable", "_arelTable"],
    blocking: true,
  },
  {
    package: "activerecord",
    dependency: "activemodel",
    tsImport: "@blazetrails/activemodel",
    tsIdentifiers: [],
    blocking: true,
  },
  {
    package: "activerecord",
    dependency: "activesupport",
    tsImport: "@blazetrails/activesupport",
    tsIdentifiers: [],
    blocking: false,
  },
  {
    // Rails Arel references ActiveModel::Attribute in nodes/casted.rb,
    // nodes/homogeneous_in.rb, and visitors/{to_sql,dot}.rb.
    package: "arel",
    dependency: "activemodel",
    tsImport: "@blazetrails/activemodel",
    tsIdentifiers: [],
    blocking: false,
  },
];

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(args: string[]) {
  const get = (flag: string) => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : undefined;
  };
  return {
    filterPkg: get("--package") ?? null,
    filterDep: get("--dep") ?? null,
    showUnmatched: args.includes("--show-unmatched"),
  };
}

// ---------------------------------------------------------------------------
// Ruby manifest: collect methods that use a given dependency
// ---------------------------------------------------------------------------

interface RubyDepMethod {
  rubyName: string;
  rubyModule: string;
  rubyFile: string;
  depRefs: string[];
}

function collectRubyDepMethods(ruby: ApiManifest, pkg: string, dep: string): RubyDepMethod[] {
  const rubyPkg = ruby.packages[pkg];
  if (!rubyPkg) return [];

  const results: RubyDepMethod[] = [];
  const seen = new Set<string>();

  const scan = (entities: Record<string, unknown>) => {
    for (const [fqn, raw] of Object.entries(entities)) {
      const info = raw as ClassInfo;

      for (const m of [...info.instanceMethods, ...info.classMethods]) {
        if (m.deps?.includes(dep)) {
          const key = `${fqn}:${m.file || info.file}:${m.name}`;
          if (seen.has(key)) continue;
          seen.add(key);
          results.push({
            rubyName: m.name,
            rubyModule: fqn,
            rubyFile: m.file || info.file || "",
            depRefs: m.depRefs?.[dep] || [],
          });
        }
      }
    }
  };
  scan(rubyPkg.classes);
  scan(rubyPkg.modules);
  return results;
}

// ---------------------------------------------------------------------------
// TS analysis: detect dependency usage per method
// ---------------------------------------------------------------------------

interface TsMethodDepInfo {
  uses: boolean;
  refs: Set<string>;
}
type TsDepMap = Map<string, Map<string, TsMethodDepInfo>>; // file -> method -> dep info

function isPkgSourceFile(sf: ts.SourceFile, pkgSrcDir: string): boolean {
  return (
    sf.fileName.startsWith(pkgSrcDir) &&
    !sf.fileName.endsWith(".test.ts") &&
    !sf.fileName.endsWith(".d.ts")
  );
}

export function collectDirectImports(sf: ts.SourceFile, tsImport: string): Set<string> {
  const names = new Set<string>();
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    const specifier = (stmt.moduleSpecifier as ts.StringLiteral).text;
    if (!isImportFromPackage(specifier, tsImport)) continue;
    const clause = stmt.importClause;
    if (!clause) continue;
    if (clause.name) names.add(clause.name.text);
    if (clause.namedBindings) {
      if (ts.isNamedImports(clause.namedBindings)) {
        for (const el of clause.namedBindings.elements) names.add(el.name.text);
      } else if (ts.isNamespaceImport(clause.namedBindings)) {
        names.add(clause.namedBindings.name.text);
      }
    }
  }
  return names;
}

export function collectImportAliases(sf: ts.SourceFile, tsImport: string): Map<string, string> {
  const aliases = new Map<string, string>();
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    const specifier = (stmt.moduleSpecifier as ts.StringLiteral).text;
    if (!isImportFromPackage(specifier, tsImport)) continue;
    const bindings = stmt.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        if (el.propertyName && el.propertyName.text !== el.name.text) {
          aliases.set(el.name.text, el.propertyName.text);
        }
      }
    }
  }
  return aliases;
}

// Visits every top-level "taint candidate" — a binding whose body or
// initializer could (transitively) use the dep, making the binding
// itself a wrapper that callers should inherit credit from.
//
// Includes non-exported helpers because a same-file caller can still
// reach them, and value-initialized constants (e.g. `const booleanType =
// new BooleanType()`) so that methods referencing the constant by name
// get credited too.
function visitTopLevelTaintCandidates(
  sf: ts.SourceFile,
  callback: (name: ts.Identifier, body: ts.Node, anchor: ts.Node) => void,
) {
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body) {
      callback(stmt.name, stmt, stmt);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          callback(decl.name, decl.initializer, stmt);
        }
      }
    }
  }
}

/**
 * Find top-level functions in the package whose bodies (transitively)
 * reference tsImport. These act as "wrappers" — a method that calls
 * `executionContextId()` should get credit for using activesupport because
 * `executionContextId`'s body calls `getAsyncContext()`.
 *
 * Runs to a fixed point so multi-level wrappers propagate.
 */
export function collectTaintedSymbols(
  program: ts.Program,
  pkgSrcDir: string,
  tsImport: string,
  tsIdentifiers: string[],
  dep: string,
): { tainted: Set<ts.Symbol>; taintedRefs: Map<ts.Symbol, Set<string>> } {
  const checker = program.getTypeChecker();
  const knownIds = new Set(tsIdentifiers);
  const tainted = new Set<ts.Symbol>();
  const taintedRefs = new Map<ts.Symbol, Set<string>>();
  const directCache = new Map<ts.SourceFile, Set<string>>();
  const aliasCache = new Map<ts.SourceFile, Map<string, string>>();
  const getDirect = (sf: ts.SourceFile): Set<string> => {
    let s = directCache.get(sf);
    if (!s) {
      s = collectDirectImports(sf, tsImport);
      directCache.set(sf, s);
    }
    return s;
  };
  const getAlias = (sf: ts.SourceFile): Map<string, string> => {
    let s = aliasCache.get(sf);
    if (!s) {
      s = collectImportAliases(sf, tsImport);
      aliasCache.set(sf, s);
    }
    return s;
  };

  type Candidate = { sf: ts.SourceFile; name: ts.Identifier; body: ts.Node; anchor: ts.Node };
  const candidates: Candidate[] = [];
  for (const sf of program.getSourceFiles()) {
    if (!isPkgSourceFile(sf, pkgSrcDir)) continue;
    visitTopLevelTaintCandidates(sf, (name, body, anchor) => {
      candidates.push({ sf, name, body, anchor });
    });
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const { sf, name, body, anchor } of candidates) {
      const sym = checker.getSymbolAtLocation(name);
      if (!sym) continue;
      const refs = new Set<string>();
      const uses = methodUsesDepImport(
        body,
        getDirect(sf),
        knownIds,
        dep,
        sf,
        anchor,
        {
          checker,
          taintedSymbols: tainted,
          taintedRefs,
          // A lint-deps-ignore opt-out should not taint the wrapper —
          // otherwise an "uses raw SQL; no Arel needed" helper would
          // grant credit to every caller and hide real violations.
          skipIgnoreAnnotation: true,
        },
        refs,
        getAlias(sf),
      );
      if (!uses) continue;
      if (!tainted.has(sym)) {
        tainted.add(sym);
        changed = true;
      }
      let acc = taintedRefs.get(sym);
      if (!acc) {
        acc = new Set();
        taintedRefs.set(sym, acc);
      }
      const before = acc.size;
      for (const r of refs) acc.add(r);
      if (acc.size > before) changed = true;
    }
  }
  return { tainted, taintedRefs };
}

function analyzeTsDepUsage(
  pkgSrcDir: string,
  tsImport: string,
  tsIdentifiers: string[],
  dep: string,
): TsDepMap {
  const result: TsDepMap = new Map();
  const allFiles = walkTsFilesSync(pkgSrcDir, COMPARED_TS_FILES);
  if (allFiles.length === 0) return result;

  const program = ts.createProgram(allFiles, {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    noEmit: true,
  });

  const checker = program.getTypeChecker();
  const knownIds = new Set(tsIdentifiers);
  const depRoot = packageDirPath(PACKAGE_DIR_OVERRIDES[dep] ?? dep) + path.sep;
  const { tainted: taintedSymbols, taintedRefs } = collectTaintedSymbols(
    program,
    pkgSrcDir,
    tsImport,
    tsIdentifiers,
    dep,
  );

  for (const sourceFile of program.getSourceFiles()) {
    if (!isPkgSourceFile(sourceFile, pkgSrcDir)) continue;

    // Normalize separators to POSIX so the keys match rubyFileToTs
    // output (which uses path.posix.* for cross-platform stability).
    // Without this, Windows path.relative emits backslashes and the
    // tsDepMap.get(rubyFileToTs(...)) lookup misses.
    const relPath = path.relative(pkgSrcDir, sourceFile.fileName).split(path.sep).join("/");
    const importedNames = collectDirectImports(sourceFile, tsImport);
    const aliasMap = collectImportAliases(sourceFile, tsImport);

    const methodMap = new Map<string, TsMethodDepInfo>();
    visitMethodDeclarations(sourceFile, (name, methodNode, anchor) => {
      const refs = new Set<string>();
      const uses = methodUsesDepImport(
        methodNode,
        importedNames,
        knownIds,
        dep,
        sourceFile,
        anchor,
        { checker, taintedSymbols, taintedRefs, depRoot },
        refs,
        aliasMap,
      );
      const existing = methodMap.get(name);
      if (existing === undefined) {
        methodMap.set(name, { uses, refs });
      } else {
        existing.uses = existing.uses || uses;
        for (const r of refs) existing.refs.add(r);
      }
    });
    if (methodMap.size > 0) result.set(relPath, methodMap);
  }

  return result;
}

export function visitMethodDeclarations(
  sourceFile: ts.SourceFile,
  // anchor: the node whose leading trivia holds doc comments (e.g. VariableStatement, not its initializer)
  callback: (name: string, node: ts.Node, anchor: ts.Node) => void,
) {
  const visit = (node: ts.Node) => {
    if (ts.isMethodDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      callback(node.name.text, node, node);
      return;
    }
    if (ts.isGetAccessorDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      callback(node.name.text, node, node);
      return;
    }
    if (ts.isSetAccessorDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      callback(node.name.text, node, node);
      return;
    }
    if (ts.isConstructorDeclaration(node)) {
      callback("constructor", node, node);
      return;
    }
    if (ts.isFunctionDeclaration(node) && node.name) {
      if (!isNotImplementedStub(node.body)) callback(node.name.text, node, node);
      return;
    }
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          if (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)) {
            if (!isNotImplementedStub(decl.initializer.body)) {
              // anchor = VariableStatement so lint-deps-ignore above `const foo = ...` is found
              callback(decl.name.text, decl.initializer, node);
            }
          } else if (ts.isObjectLiteralExpression(decl.initializer)) {
            for (const prop of decl.initializer.properties) {
              if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name) &&
                (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))
              ) {
                if (!isNotImplementedStub(prop.initializer.body)) {
                  callback(prop.name.text, prop.initializer, prop);
                }
              } else if (!ts.isPropertyAssignment(prop)) {
                visit(prop);
              }
            }
          }
        }
      }
      return;
    }
    if (ts.isPropertyDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      if (
        node.initializer &&
        (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
      ) {
        callback(node.name.text, node.initializer, node);
        return;
      }
    }

    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sourceFile, visit);
}

/**
 * Match an import specifier against a package root, including subpath
 * imports (e.g. "@blazetrails/activesupport/message-verifier" matches
 * tsImport "@blazetrails/activesupport"). Requires a "/" boundary so
 * "@blazetrails/activesupporting" does not match "@blazetrails/activesupport".
 */
export function isImportFromPackage(specifier: string, tsImport: string): boolean {
  return specifier === tsImport || specifier.startsWith(tsImport + "/");
}

export function isWithinTypeNode(node: ts.Node): boolean {
  let current = node.parent;
  while (current) {
    if (ts.isTypeNode(current)) return true;
    current = current.parent;
  }
  return false;
}

export function hasLintDepsIgnore(node: ts.Node, dep: string, sourceFile: ts.SourceFile): boolean {
  const fullText = sourceFile.getFullText();
  const nodeStart = node.getFullStart();
  const trivia = fullText.slice(nodeStart, node.getStart(sourceFile));
  const re = /\/\/\s*lint-deps-ignore:\s*(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(trivia)) !== null) {
    if (m[1] === dep) return true;
  }
  return false;
}

export interface TransitiveContext {
  checker: ts.TypeChecker;
  taintedSymbols: Set<ts.Symbol>;
  taintedRefs?: Map<ts.Symbol, Set<string>>;
  /** The dep package's directory; a module function declared outside it earns no module ref. */
  depRoot?: string;
  // Suppresses lint-deps-ignore detection. Used during taint
  // computation so an opt-out helper doesn't spuriously taint callers.
  skipIgnoreAnnotation?: boolean;
}

export function methodUsesDepImport(
  node: ts.Node,
  importedNames: Set<string>,
  knownIdentifiers: Set<string>,
  dep: string,
  sourceFile: ts.SourceFile,
  anchor: ts.Node = node,
  transitive?: TransitiveContext,
  collectRefs?: Set<string>,
  aliasMap?: Map<string, string>,
): boolean {
  if (!transitive?.skipIgnoreAnnotation && hasLintDepsIgnore(anchor, dep, sourceFile)) return true;
  const recordRef = (name: string) => collectRefs?.add(aliasMap?.get(name) ?? name);
  let found = false;
  // Walk top-down so we can distinguish:
  //   - signature type positions (param/return/typeParam of the function
  //     itself) — these COUNT because the method's API surface is
  //     bound to the dep;
  //   - body type positions (casts, satisfies, local-var annotations) —
  //     these DON'T count because they have no runtime effect;
  //   - runtime references — always count.
  const check = (n: ts.Node, inSignatureType: boolean) => {
    if (found && !collectRefs) return;

    // Resolve namespace property accesses: Nodes.OuterJoin → "OuterJoin"
    if (ts.isPropertyAccessExpression(n)) {
      let root: ts.Expression = n.expression;
      while (ts.isPropertyAccessExpression(root)) root = root.expression;
      if (ts.isIdentifier(root) && importedNames.has(root.text)) {
        found = true;
        recordRef(n.name.text);
        if (root === n.expression) {
          if (aliasMap?.has(root.text)) recordRef(root.text);
          if (collectRefs && transitive) {
            const constant = declaredConstantName(root, transitive.checker);
            if (constant) collectRefs.add(constant);
          }
        }
        if (!collectRefs) return;
      }
    }

    if (ts.isIdentifier(n)) {
      if (!isDeclarationName(n)) {
        // Skip namespace identifiers that are the left side of a property
        // access — the property access handler above captures the leaf.
        const receiver =
          collectRefs !== undefined &&
          ts.isPropertyAccessExpression(n.parent) &&
          n.parent.expression === n;
        if (!isWithinTypeNode(n) || inSignatureType) {
          if (!receiver && (importedNames.has(n.text) || knownIdentifiers.has(n.text))) {
            found = true;
            recordRef(n.text);
            if (collectRefs && transitive && importedNames.has(n.text)) {
              const owner = moduleFunctionOwner(n, transitive.checker, transitive.depRoot);
              if (owner) collectRefs.add(owner);
              const constant = declaredConstantName(n, transitive.checker);
              if (constant) collectRefs.add(constant);
            }
            if (!collectRefs) return;
          }
          if (transitive && transitive.taintedSymbols.size > 0) {
            const sym = transitive.checker.getSymbolAtLocation(n);
            if (sym) {
              const resolved =
                sym.flags & ts.SymbolFlags.Alias ? transitive.checker.getAliasedSymbol(sym) : sym;
              if (transitive.taintedSymbols.has(resolved)) {
                found = true;
                const wrapperRefs = transitive.taintedRefs?.get(resolved);
                if (collectRefs && wrapperRefs && wrapperRefs.size > 0) {
                  for (const r of wrapperRefs) collectRefs.add(r);
                } else {
                  recordRef(n.text);
                }
                if (!collectRefs) return;
              }
            }
          }
        }
      }
    }
    ts.forEachChild(n, (c) => {
      // Non-body children of a function-like are signature territory
      // (typeParameters, parameters, return type) — stay in sig mode.
      const childInSig =
        inSignatureType || (ts.isFunctionLike(n) && c !== (n as ts.FunctionLikeDeclaration).body);
      check(c, childInSig);
    });
  };
  check(node, false);
  return found;
}

/**
 * The module an imported top-level function belongs to, or null for any other
 * identifier. Ruby names a module function through its module:
 * `ActiveModel::Type.default_value`
 * (activerecord/lib/arel/nodes/homogeneous_in.rb:51) extracts the dep ref
 * `Type`. The port is a top-level function of the file mirroring that module
 * (activemodel/lib/type.ts's `defaultValue`), imported by its bare name, so
 * its module is the declaring file's basename. With `depRoot`, a function
 * declared outside that package directory has no module there and answers null.
 */
export function moduleFunctionOwner(
  id: ts.Identifier,
  checker: ts.TypeChecker,
  depRoot?: string,
): string | null {
  const sym = checker.getSymbolAtLocation(id);
  if (!sym) return null;
  const resolved = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
  const decl = resolved.declarations?.[0];
  if (!decl) return null;
  const isFunction = ts.isVariableDeclaration(decl)
    ? decl.initializer !== undefined &&
      (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)) &&
      ts.isSourceFile(decl.parent.parent.parent)
    : ts.isFunctionDeclaration(decl) && ts.isSourceFile(decl.parent);
  if (!isFunction) return null;
  if (depRoot !== undefined && !decl.getSourceFile().fileName.startsWith(depRoot)) return null;
  return path
    .basename(decl.getSourceFile().fileName)
    .replace(/(\.d)?\.ts$/, "")
    .replace(/-/g, "");
}

/**
 * The name an imported constant is declared under, or null for an identifier
 * that is not one. Ruby names a constant where it is defined:
 * `ActiveModel::Type::Binary::Data.new(value)`
 * (activerecord/lib/active_record/encryption/encrypted_attribute_type.rb:168)
 * extracts the dep ref `Data`, and
 * `ActiveModel::Type::SerializeCastValue.serialize(...)`
 * (activerecord/lib/active_record/insert_all.rb:243) extracts
 * `SerializeCastValue`. The port reaches the first through a re-export alias
 * (`Data as BinaryData`) and the second as the receiver of a module method, so
 * neither spelling is the identifier or the member the walk records. A Ruby
 * constant is capitalised, and so is the class, namespace or module object
 * porting it. The walk also records every member of a chain rooted at an
 * import, so `Duration.ISO8601Parser.ParsingError` answers
 * `ActiveSupport::Duration::ISO8601Parser::ParsingError`
 * (activerecord/lib/active_record/connection_adapters/postgresql/oid/interval.rb:21).
 */
export function declaredConstantName(id: ts.Identifier, checker: ts.TypeChecker): string | null {
  const sym = checker.getSymbolAtLocation(id);
  if (!sym) return null;
  const resolved = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
  return /^[A-Z]/.test(resolved.name) ? resolved.name : null;
}

function isDeclarationName(id: ts.Identifier): boolean {
  const parent = id.parent;
  if (!parent) return false;
  if (ts.isParameter(parent) && parent.name === id) return true;
  if (ts.isMethodDeclaration(parent) && parent.name === id) return true;
  if (ts.isFunctionDeclaration(parent) && parent.name === id) return true;
  if (ts.isVariableDeclaration(parent) && parent.name === id) return true;
  if (ts.isPropertyDeclaration(parent) && parent.name === id) return true;
  if (ts.isGetAccessorDeclaration(parent) && parent.name === id) return true;
  if (ts.isSetAccessorDeclaration(parent) && parent.name === id) return true;
  if (ts.isTypeParameterDeclaration(parent) && parent.name === id) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Cross-reference
// ---------------------------------------------------------------------------

interface Violation {
  rubyFile: string;
  tsFile: string;
  rubyMethod: string;
  tsMethod: string;
  rubyModule: string;
  depRefs: string[];
}

interface RefMismatch {
  rubyFile: string;
  tsFile: string;
  rubyMethod: string;
  tsMethod: string;
  rubyModule: string;
  rubyRefs: string[];
  tsRefs: string[];
  missingInTs: string[];
}

interface Compliant {
  rubyFile: string;
  tsFile: string;
  rubyMethod: string;
  tsMethod: string;
  rubyModule: string;
}

interface Unmatched {
  rubyFile: string;
  rubyMethod: string;
  rubyModule: string;
}

interface CrossReferenceResult {
  violations: Violation[];
  compliant: Compliant[];
  unmatched: Unmatched[];
  refMismatches: RefMismatch[];
}

const RUBY_NAMESPACE_ROOTS = new Set(["Arel", "ActiveModel", "ActiveRecord", "ActiveSupport"]);

// Ruby method calls that appear as depRefs (e.g. Rails calls `arel_table`
// on a model). Not type/class references — the TS equivalent is a property
// access on `this`, not an import from the dep package.
const RUBY_METHOD_REFS = new Set([
  "arel_table",
  "arel_attribute",
  "arel_column",
  "resolve_arel_attribute",
]);

// Ruby mixins whose methods are applied structurally at build time in the
// dep package (e.g. `include(NodeExpression, Expressions)`). AR code calls
// the mixed-in methods but never references the module name itself.
const RUBY_MIXIN_REFS = new Set(["Predications", "Expressions"]);

const RUBY_UNPORTED_REFS = new Set(["Dependencies"]);

/**
 * Whether a Ruby dep ref names a constant with no trails counterpart.
 * `ActiveSupport::Dependencies` is the Zeitwerk load interlock
 * (`Dependencies.interlock.permit_concurrent_loads`,
 * activerecord/lib/active_record/connection_adapters/abstract/connection_pool/queue.rb:117),
 * which SKIP_GROUPS in packages/parity/lib/conventions.ts already leaves unmirrored
 * for dependencies.rb and dependencies/interlock.rb.
 */
export function isUnportedRubyRef(ref: string): boolean {
  return ref.split("::").some((part) => RUBY_UNPORTED_REFS.has(part));
}

/**
 * The spellings a TS ref may answer a Ruby dep ref by: its leaf constant, or
 * the whole path joined, which is how a constant whose leaf is a JS global is
 * exported (`ActiveSupport::JSON` is `ActiveSupportJSON`,
 * activesupport/lib/json.ts).
 */
export function rubyRefSpellings(ref: string): string[] {
  const leaf = normalizeRubyRef(ref);
  if (leaf === null) return [];
  const camel = snakeToCamel(leaf);
  return [leaf, camel, "_" + camel, ref.split("::").join("")].map((r) => r.toLowerCase());
}

function normalizeRubyRef(ref: string): string | null {
  const parts = ref.split("::");
  const leaf = parts.pop() ?? ref;
  if (RUBY_NAMESPACE_ROOTS.has(leaf)) return null;
  if (RUBY_METHOD_REFS.has(ref)) return null;
  if (RUBY_MIXIN_REFS.has(leaf)) return null;
  return leaf;
}

function snakeToCamel(s: string): string {
  return s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function crossReference(rubyMethods: RubyDepMethod[], tsDepMap: TsDepMap): CrossReferenceResult {
  const violations: Violation[] = [];
  const compliant: Compliant[] = [];
  const unmatched: Unmatched[] = [];
  const refMismatches: RefMismatch[] = [];
  const seen = new Set<string>();

  for (const rm of rubyMethods) {
    const tsCandidates = rubyMethodToTs(rm.rubyName);
    if (!tsCandidates) continue;
    const depRefs = rm.depRefs.filter((ref) => !isUnportedRubyRef(ref));
    if (rm.depRefs.length > 0 && depRefs.length === 0) continue;

    const tsFile = rubyFileToTs(rm.rubyFile);
    // Key by Ruby method name — two Ruby methods can map to the same TS candidate
    // (`is_number?` and `number?` both → "isNumber"), keying by TS name drops one.
    const dedupeKey = `${tsFile}:${rm.rubyName}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const fileMethods = tsDepMap.get(tsFile);
    if (!fileMethods) {
      unmatched.push({
        rubyFile: rm.rubyFile,
        rubyMethod: rm.rubyName,
        rubyModule: rm.rubyModule,
      });
      continue;
    }

    let matchedTsName: string | null = null;
    let info: TsMethodDepInfo | undefined;
    for (const candidate of tsCandidates) {
      if (fileMethods.has(candidate)) {
        matchedTsName = candidate;
        info = fileMethods.get(candidate)!;
        break;
      }
    }

    if (!matchedTsName || !info) {
      unmatched.push({
        rubyFile: rm.rubyFile,
        rubyMethod: rm.rubyName,
        rubyModule: rm.rubyModule,
      });
      continue;
    }

    const entry = {
      rubyFile: rm.rubyFile,
      tsFile,
      rubyMethod: rm.rubyName,
      tsMethod: matchedTsName,
      rubyModule: rm.rubyModule,
    };

    // Method name matching a Ruby depRef class name counts as implementing
    // that protocol (e.g., serializeCastValue → ActiveModel::Type::SerializeCastValue).
    const implementsProtocol =
      !info.uses &&
      depRefs.some((ref) => {
        const simpleName = ref.split("::").pop() ?? "";
        return simpleName.toLowerCase() === matchedTsName.toLowerCase();
      });
    if (info.uses || implementsProtocol) {
      compliant.push(entry);

      if (depRefs.length > 0 && info.refs.size > 0) {
        const rubyNormalized = depRefs.map(normalizeRubyRef).filter((r): r is string => r !== null);
        const tsRefNames = [...info.refs];
        const tsSet = new Set(tsRefNames.map((r) => r.toLowerCase()));
        const missingInTs = depRefs
          .filter((ref) => {
            const spellings = rubyRefSpellings(ref);
            return spellings.length > 0 && !spellings.some((spelling) => tsSet.has(spelling));
          })
          .map((ref) => normalizeRubyRef(ref)!);
        if (missingInTs.length > 0) {
          refMismatches.push({
            ...entry,
            rubyRefs: rubyNormalized,
            tsRefs: tsRefNames,
            missingInTs,
          });
        }
      }
    } else {
      violations.push({ ...entry, depRefs });
    }
  }

  return { violations, compliant, unmatched, refMismatches };
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

interface LintResult {
  rule: DepRule;
  violations: Violation[];
  compliant: Compliant[];
  unmatched: Unmatched[];
  refMismatches: RefMismatch[];
}

function printReport(results: LintResult[], showUnmatched: boolean) {
  for (const { rule, violations, compliant, unmatched, refMismatches } of results) {
    const total = violations.length + compliant.length;
    const pct = total > 0 ? Math.round((compliant.length / total) * 1000) / 10 : 100;

    console.log(`\nDependency Lint -- ${rule.package} -> ${rule.dependency}`);
    console.log("=".repeat(60));

    const violationsByFile = new Map<string, Violation[]>();
    for (const v of violations) {
      const list = violationsByFile.get(v.tsFile) || [];
      list.push(v);
      violationsByFile.set(v.tsFile, list);
    }

    const compliantByFile = new Map<string, Compliant[]>();
    for (const c of compliant) {
      const list = compliantByFile.get(c.tsFile) || [];
      list.push(c);
      compliantByFile.set(c.tsFile, list);
    }

    const allFiles = new Set([...violationsByFile.keys(), ...compliantByFile.keys()]);
    for (const f of [...allFiles].sort()) {
      const fv = violationsByFile.get(f) || [];
      const fc = compliantByFile.get(f) || [];
      if (fv.length === 0) continue;

      console.log(`\n  ${f}`);
      for (const v of fv) {
        const refs = v.depRefs.slice(0, 3).join(", ");
        console.log(`    \u2717 ${v.tsMethod} -- Rails uses ${rule.dependency} (${refs})`);
      }
      for (const c of fc) {
        console.log(`    \u2713 ${c.tsMethod}`);
      }
    }

    console.log(`\n  ${compliant.length}/${total} methods use ${rule.dependency} (${pct}%)`);
    if (violations.length > 0) {
      console.log(`  ${violations.length} methods need ${rule.dependency} migration`);
    }
    if (unmatched.length > 0) {
      console.log(
        `  ${unmatched.length} Rails ${rule.dependency}-using methods not yet implemented in TS`,
      );
      if (showUnmatched) {
        for (const u of unmatched) {
          console.log(`    ? ${u.rubyModule}#${u.rubyMethod} (${u.rubyFile})`);
        }
      }
    }
    if (refMismatches.length > 0) {
      console.log(
        `\n  ${refMismatches.length} ref mismatches (uses ${rule.dependency} but different types):`,
      );
      for (const m of refMismatches) {
        console.log(`    ≠ ${m.tsMethod} -- missing ${m.missingInTs.join(", ")}  (${m.tsFile})`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export async function main(argv: string[] = []): Promise<void> {
  const { filterPkg, filterDep, showUnmatched } = parseArgs(argv);

  const rubyPath = path.join(OUTPUT_DIR, "rails-api.json");
  const unreadable = await unreadableArtifactMessage(
    "dependency lint",
    rubyPath,
    process.env,
    "pnpm parity:api:deps",
  );
  if (unreadable !== null) {
    console.error(unreadable);
    process.exit(1);
  }
  const ruby: ApiManifest = JSON.parse(fs.readFileSync(rubyPath, "utf-8"));

  const activeRules = RULES.filter((r) => {
    if (filterPkg && r.package !== filterPkg) return false;
    if (filterDep && r.dependency !== filterDep) return false;
    return true;
  });

  if (activeRules.length === 0) {
    console.error("No matching dependency rules found.");
    console.error("Available rules:");
    for (const r of RULES) {
      console.error(`  --package ${r.package} --dep ${r.dependency}`);
    }
    process.exit(1);
  }

  const allResults: LintResult[] = [];

  for (const rule of activeRules) {
    const rubyMethods = collectRubyDepMethods(ruby, rule.package, rule.dependency);

    const pkgSrcDir = packageSrcDir(rule.package);
    const tsDepMap = analyzeTsDepUsage(
      pkgSrcDir,
      rule.tsImport,
      rule.tsIdentifiers,
      rule.dependency,
    );

    const { violations, compliant, unmatched, refMismatches } = crossReference(
      rubyMethods,
      tsDepMap,
    );
    allResults.push({ rule, violations, compliant, unmatched, refMismatches });
  }

  // Write JSON report
  const report = {
    generatedAt: new Date().toISOString(),
    rules: allResults.map(({ rule, violations, compliant, unmatched, refMismatches }) => ({
      package: rule.package,
      dependency: rule.dependency,
      summary: {
        compliant: compliant.length,
        violations: violations.length,
        unmatched: unmatched.length,
        refMismatches: refMismatches.length,
        total: violations.length + compliant.length,
        percent:
          violations.length + compliant.length > 0
            ? Math.round((compliant.length / (violations.length + compliant.length)) * 1000) / 10
            : 100,
      },
      violations,
      compliant,
      unmatched,
      refMismatches,
    })),
  };

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const jsonPath = path.join(OUTPUT_DIR, "dep-lint.json");
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  printReport(allResults, showUnmatched);

  const blockingViolations = allResults.reduce(
    (sum, r) => sum + (r.rule.blocking ? r.violations.length : 0),
    0,
  );
  if (blockingViolations > 0) {
    process.exit(1);
  }
}

const resolveReal = (p: string): string => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};
if (
  process.argv[1] &&
  resolveReal(fileURLToPath(import.meta.url)) === resolveReal(process.argv[1])
) {
  await main(process.argv.slice(2));
}
