import * as ts from "typescript/ast";
import { SymbolFlags, type Project, type Symbol, type Type } from "typescript/sync";
import { tsApi } from "./ts-api.js";
import {
  isActionMailerBaseFile,
  isActiveRecordBaseFile,
  lastName,
  readSkipListWrites,
  SKIP_LIST,
  unwrapped,
  WRITES_SKIP_LIST,
  writtenIn,
} from "./walker.js";
import { holderOf, isImported, namespaceOf, type Link, type Linked } from "./module-links.js";
import { memo } from "./value-flow.js";
import { includesOf, skipListFlags } from "./included-calls.js";
import {
  declaresInherited,
  declaresInheritedColumns,
  inheritedDeclarations,
  declaringClasses,
  type InheritedDeclarations,
} from "./inherited-declarations.js";
import {
  readUrlHelpersIncluded,
  ROUTES_AUGMENTATION,
  type UrlHelpersIncluded,
} from "./url-helpers-included.js";
import type { ModelMacros } from "./model-macros.js";
import { readConstantTable, withRenamedModels, type ConstantTableRows } from "./constant-table.js";

export interface WalkerResult {
  inheritedDeclarations: Map<string, InheritedDeclarations>;
  modelRegistry: Set<string>;
  defaultModels: Set<string>;
  renamedModels: Map<string, string>;
  modelFiles: Set<string>;
  superKeys: Map<string, string>;
  mailerKeys: Set<string>;
  constantTable?: ConstantTableRows;
  urlHelpersIncluded?: UrlHelpersIncluded;
}

export function classKey(fileName: string, className: string): string {
  return `${fileName}#${className}`;
}

export function classKeyFile(key: string): string {
  return key.slice(0, key.lastIndexOf("#"));
}

export function classKeyName(key: string): string {
  return key.slice(key.lastIndexOf("#") + 1);
}

/** @noRailsEquivalent PERMANENT */
export function isExportedName(name: string): boolean {
  return name !== "default" && /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(name);
}

/** @noRailsEquivalent PERMANENT */
export function shortestClassKey(keys: readonly string[]): string | undefined {
  return [...keys].sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0];
}

function symKey(sym: Symbol, project: Project): string {
  for (const handle of sym.declarations) {
    const decl = handle.resolve(project);
    if (decl && ts.isClassDeclaration(decl))
      return classKey(decl.getSourceFile().fileName, decl.name?.text ?? sym.name);
  }
  return classKey("", sym.name);
}

function classSymbols(type: Type): Symbol[] {
  if (type.isUnionType() || type.isIntersectionType()) {
    return type.getTypes().flatMap((member) => classSymbols(member));
  }
  const symbol = type.getSymbol();
  const { ClassDeclaration } = ts.SyntaxKind;
  return symbol?.declarations.some(({ kind }) => kind === ClassDeclaration) ? [symbol] : [];
}

function linkIn(project: Project, sources: readonly ts.SourceFile[]): Link {
  const { checker } = project;
  const { SourceFile } = ts.SyntaxKind;
  const moduleAt = (from: ts.Node): Type | undefined => {
    const loaded = ts.isStringLiteral(from) ? checker.getSymbolAtLocation(from) : undefined;
    return loaded ? checker.getTypeOfSymbol(loaded) : checker.getTypeAtLocation(from);
  };
  const linkOf = (named: Pick<ts.Identifier, "text">, within?: ts.Node): Linked | undefined => {
    const name = named as ts.Identifier;
    const holder = within ?? holderOf(name);
    const from = within ?? (holder && namespaceOf(name));
    if (holder && !from) return undefined;
    const isSpecifier = from && ts.isStringLiteral(from) && checker.getSymbolAtLocation(from);
    const module = isSpecifier ? moduleAt(from) : holder && checker.getTypeAtLocation(holder);
    const isModule = module?.getSymbol()?.declarations.some(({ kind }) => kind === SourceFile);
    if (holder && !isModule) return undefined;
    const isShorthand = name.parent?.kind === ts.SyntaxKind.ShorthandPropertyAssignment;
    const symbol = module
      ? checker.getPropertyOfType(module, name.text)
      : isShorthand && (name.parent as ts.ShorthandPropertyAssignment).name === name
        ? checker.getShorthandAssignmentValueSymbol(name.parent)
        : checker.getSymbolAtLocation(name);
    const isAlias = symbol && (symbol.flags & SymbolFlags.Alias) !== 0;
    const target = isAlias ? checker.getAliasedSymbol(symbol) : symbol;
    for (const handle of target?.declarations ?? []) {
      const node = handle.resolve(project);
      const exported = node && ts.isExportAssignment(node) ? unwrapped(node.expression) : undefined;
      if (exported && ts.isIdentifier(exported) && isImported(exported)) return link(exported);
      const { name: declared } = (node ?? {}) as Partial<ts.ClassDeclaration>;
      const fileName = node?.getSourceFile().fileName;
      const sourceFile = sources.find((sf) => sf.fileName === fileName);
      const isDefault = node && (ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node));
      const isAnonymous = exported || (isDefault && !declared);
      const local = lastName(exported) ?? (isAnonymous ? "default" : declared?.text);
      if (sourceFile && local !== undefined) return { sourceFile, name: local };
    }
    return undefined;
  };
  const linkOfName = memo((name: Pick<ts.Identifier, "text">) => linkOf(name));
  const link = (name: Pick<ts.Identifier, "text">, within?: ts.Node): Linked | undefined =>
    within ? linkOf(name, within) : linkOfName(name);
  const declares = (source: ts.Expression, name: string): boolean => {
    const type = checker.getTypeAtLocation(source);
    return type !== undefined && checker.getPropertyOfType(type, name) !== undefined;
  };
  const read = (sf: ts.SourceFile) => ({ fileName: sf.fileName, text: sf.text, sourceFile: sf });
  const exported = (from: ts.Node): string[] => {
    const module = moduleAt(from);
    return module ? checker.getPropertiesOfType(module).map(({ name }) => name) : [];
  };
  const sourceOf = (specifier: ts.Node): ts.SourceFile | undefined => {
    const module = checker.getSymbolAtLocation(specifier);
    const paths = module?.declarations.map(
      (handle) => handle.resolve(project)?.getSourceFile().fileName,
    );
    return sources.find(({ fileName }) => paths?.includes(fileName));
  };
  return Object.assign(link, { sources: sources.map(read), declares, exported, sourceOf });
}

export function collectBaseDescendants(configPath: string, macros?: ModelMacros): WalkerResult {
  const snapshot = tsApi().createSnapshot({ openProjects: [configPath] });
  try {
    const project = snapshot.getConfiguredProject(configPath)!;
    const { program, checker } = project;
    const modelRegistry = new Set<string>();
    const defaultModels = new Set<string>();
    const renamedModels = new Map<string, string>();
    const modelFiles = new Set<string>();
    const superKeys = new Map<string, string>();
    const memo = new Map<Symbol, boolean>();
    const mailerSuperKeys = new Map<string, string>();
    const mailerMemo = new Map<Symbol, boolean>();
    const listWrites: { key: string; mutated: boolean; value?: ts.Node }[] = [];
    const sources = program
      .getSourceFileNames()
      .map((fileName) => program.getSourceFile(fileName))
      .filter((sf) => sf !== undefined)
      .filter((sf) => !sf.isDeclarationFile && !sf.fileName.includes("/node_modules/"));
    const link = linkIn(project, sources);
    const usesSkipList = sources.some((sf) => sf.text.includes(SKIP_LIST));
    let constantTable: ConstantTableRows | undefined;
    let urlHelpersIncluded: UrlHelpersIncluded | undefined;

    for (const fileName of program.getSourceFileNames()) {
      const sf = program.getSourceFile(fileName);
      if (sf && sf.isDeclarationFile) constantTable = readConstantTable(sf, constantTable);
      if (sf && ROUTES_AUGMENTATION.test(fileName))
        urlHelpersIncluded = readUrlHelpersIncluded(sf, urlHelpersIncluded);
      if (!sf || sf.isDeclarationFile) continue;
      const writes = (
        usesSkipList && WRITES_SKIP_LIST.test(sf.text) ? readSkipListWrites(sf, link) : []
      ).filter(({ receiver }) => receiver.kind !== ts.SyntaxKind.SuperKeyword);
      const isRead = writtenIn(sf);
      const types = checker.getTypeAtLocation(writes.map(({ receiver }) => receiver));
      for (const [i, { receiver, mutated, value }] of writes.entries()) {
        for (const symbol of types[i] ? classSymbols(types[i]) : []) {
          const key = symKey(symbol, project);
          const named =
            receiver.getText() === symbol.name || receiver.kind === ts.SyntaxKind.ThisKeyword;
          const isOwn = classKeyFile(key) === sf.fileName && named;
          if (!classKeyFile(key) || (isOwn && isRead(receiver))) continue;
          listWrites.push({ key, mutated, value });
        }
      }
      const defaults = new Set<string>();
      const named = new Set<string>();
      const renamed: [name: string, local: string][] = [];
      sf.forEachChild((node) => {
        if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) {
          if (!node.isExportEquals) defaults.add(node.expression.text);
        }
        const clause = ts.isExportDeclaration(node) && !node.moduleSpecifier && node.exportClause;
        for (const element of clause && ts.isNamedExports(clause) ? clause.elements : []) {
          const local = (element.propertyName ?? element.name).text;
          if (element.name.text === "default") defaults.add(local);
          else if (element.name.text === local) named.add(local);
          else if (isExportedName(element.name.text)) renamed.push([element.name.text, local]);
        }
      });
      sf.forEachChild((node) => {
        if (ts.isClassDeclaration(node) && node.name) {
          const sym = checker.getSymbolAtLocation(node.name);
          if (sym) walkClass(sym, project, mailerMemo, mailerSuperKeys, isActionMailerBaseFile);
          if (sym && walkClass(sym, project, memo, superKeys)) {
            modelFiles.add(sf.fileName);
            const key = classKey(sf.fileName, node.name.text);
            const has = (kind: ts.SyntaxKind): boolean =>
              node.modifiers?.some((modifier) => modifier.kind === kind) ?? false;
            const isDefault = defaults.has(node.name.text) || has(ts.SyntaxKind.DefaultKeyword);
            if (isDefault) defaultModels.add(key);
            for (const [name, local] of renamed)
              if (local === node.name.text) renamedModels.set(classKey(sf.fileName, name), key);
            if (isDefault || named.has(node.name.text) || has(ts.SyntaxKind.ExportKeyword)) {
              modelRegistry.add(key);
            }
          }
        }
      });
    }

    const nested = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node) && node.name) {
        const sym = checker.getSymbolAtLocation(node.name);
        if (sym) walkClass(sym, project, memo, superKeys);
      }
      node.forEachChild(nested);
    };
    for (const fileName of modelFiles) program.getSourceFile(fileName)!.forEachChild(nested);

    const skipListWrites = skipListFlags(listWrites, superKeys, link);
    const modules = includesOf(link);
    const textOf = (fileName: string) => program.getSourceFile(fileName)?.text;
    const usesInherited =
      declaresInheritedColumns(superKeys, textOf) ||
      [...superKeys.keys()].some(
        (key) => modules.has(key) || declaresInherited(textOf(classKeyFile(key)) ?? "", macros),
      );
    return {
      modelRegistry,
      defaultModels,
      renamedModels,
      modelFiles,
      superKeys,
      mailerKeys: new Set(mailerSuperKeys.keys()),
      constantTable: constantTable && withRenamedModels(constantTable, renamedModels),
      urlHelpersIncluded,
      inheritedDeclarations: inheritedDeclarations(
        usesInherited || skipListWrites.size > 0 ? superKeys : new Map(),
        (fileName) => {
          const sf = program.getSourceFile(fileName);
          return sf && declaringClasses(sf, link);
        },
        skipListWrites,
        link,
        macros,
      ),
    };
  } finally {
    snapshot.dispose();
  }
}

function walkClass(
  sym: Symbol,
  project: Project,
  memo: Map<Symbol, boolean>,
  superKeys: Map<string, string>,
  isBaseFile = isActiveRecordBaseFile,
): boolean {
  const cached = memo.get(sym);
  if (cached !== undefined) return cached;

  memo.set(sym, false);

  if (sym.name === "Base") {
    const root = sym.declarations.some((handle) => {
      const decl = handle.resolve(project);
      return (
        decl !== undefined &&
        ts.isClassDeclaration(decl) &&
        isBaseFile(decl.getSourceFile().fileName)
      );
    });
    if (root) {
      memo.set(sym, true);
      return true;
    }
  }

  for (const handle of sym.declarations) {
    const decl = handle.resolve(project);
    if (!decl || !ts.isClassDeclaration(decl)) continue;
    for (const heritage of decl.heritageClauses ?? []) {
      if (heritage.token !== ts.SyntaxKind.ExtendsKeyword) continue;
      for (const typeNode of heritage.types) {
        if (!ts.isExpressionWithTypeArguments(typeNode)) continue;
        const parentType = project.checker.getTypeAtLocation(typeNode.expression);
        const parentTypes = parentType.isIntersectionType() ? parentType.getTypes() : [parentType];
        for (const type of parentTypes) {
          const parentSym = type.getSymbol();
          if (!parentSym) continue;
          if (walkClass(parentSym, project, memo, superKeys, isBaseFile)) {
            superKeys.set(symKey(sym, project), symKey(parentSym, project));
            memo.set(sym, true);
            return true;
          }
        }
      }
    }
  }

  return false;
}
