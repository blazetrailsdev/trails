import * as ts from "typescript/ast";
import type { Project, Symbol } from "typescript/sync";
import { tsApi } from "./ts-api.js";
import { isActionMailerBaseFile, isActiveRecordBaseFile } from "./walker.js";
import {
  INHERITED_DECLARATION,
  inheritedStateMachines,
  stateMachineClasses,
  type InheritedStateMachines,
} from "./state-machines.js";
import {
  readUrlHelpersIncluded,
  ROUTES_AUGMENTATION,
  type UrlHelpersIncluded,
} from "./url-helpers-included.js";
import { readConstantTable, type ConstantTableRows } from "./constant-table.js";

export interface WalkerResult {
  inheritedStateMachines: Map<string, InheritedStateMachines>;
  modelRegistry: Map<string, string>;
  defaultModels: Set<string>;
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
export function resolveModel(
  modelRegistry: ReadonlyMap<string, string>,
  fromFile: string,
  name: string,
): string | undefined {
  const files = [...modelRegistry]
    .filter(([key]) => classKeyName(key) === name)
    .map(([, file]) => file)
    .sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  for (let dir = fromFile.replace(/\.[cm]?tsx?$/, ""); dir.includes("/");) {
    const found = files.find((file) => file.slice(0, file.lastIndexOf("/")) === dir);
    if (found !== undefined) return found;
    dir = dir.slice(0, dir.lastIndexOf("/"));
  }
  return files[0];
}

function symKey(sym: Symbol, project: Project): string {
  for (const handle of sym.declarations) {
    const decl = handle.resolve(project);
    if (decl && ts.isClassDeclaration(decl))
      return classKey(decl.getSourceFile().fileName, decl.name?.text ?? sym.name);
  }
  return classKey("", sym.name);
}

export function collectBaseDescendants(configPath: string): WalkerResult {
  const snapshot = tsApi().createSnapshot({ openProjects: [configPath] });
  try {
    const project = snapshot.getConfiguredProject(configPath)!;
    const { program, checker } = project;
    const modelRegistry = new Map<string, string>();
    const defaultModels = new Set<string>();
    const modelFiles = new Set<string>();
    const superKeys = new Map<string, string>();
    const memo = new Map<Symbol, boolean>();
    const mailerSuperKeys = new Map<string, string>();
    const mailerMemo = new Map<Symbol, boolean>();
    let constantTable: ConstantTableRows | undefined;
    let urlHelpersIncluded: UrlHelpersIncluded | undefined;

    for (const fileName of program.getSourceFileNames()) {
      const sf = program.getSourceFile(fileName);
      if (sf && sf.isDeclarationFile) constantTable = readConstantTable(sf, constantTable);
      if (sf && ROUTES_AUGMENTATION.test(fileName))
        urlHelpersIncluded = readUrlHelpersIncluded(sf, urlHelpersIncluded);
      if (!sf || sf.isDeclarationFile) continue;
      const defaults = new Set<string>();
      sf.forEachChild((node) => {
        if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) {
          if (!node.isExportEquals) defaults.add(node.expression.text);
        }
        const clause = ts.isExportDeclaration(node) && !node.moduleSpecifier && node.exportClause;
        for (const element of clause && ts.isNamedExports(clause) ? clause.elements : []) {
          if (element.name.text === "default") {
            defaults.add((element.propertyName ?? element.name).text);
          }
        }
      });
      sf.forEachChild((node) => {
        if (ts.isClassDeclaration(node) && node.name) {
          const sym = checker.getSymbolAtLocation(node.name);
          if (sym) walkClass(sym, project, mailerMemo, mailerSuperKeys, isActionMailerBaseFile);
          if (sym && walkClass(sym, project, memo, superKeys)) {
            modelFiles.add(sf.fileName);
            const key = classKey(sf.fileName, node.name.text);
            modelRegistry.set(key, sf.fileName);
            const isDefault =
              defaults.has(node.name.text) ||
              node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword);
            if (isDefault) defaultModels.add(key);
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

    const usesStateMachines = [...modelFiles].some((fileName) =>
      INHERITED_DECLARATION.test(program.getSourceFile(fileName)!.text),
    );
    return {
      modelRegistry,
      defaultModels,
      modelFiles,
      superKeys,
      mailerKeys: new Set(mailerSuperKeys.keys()),
      constantTable,
      urlHelpersIncluded,
      inheritedStateMachines: inheritedStateMachines(
        usesStateMachines ? superKeys : new Map(),
        (fileName) => {
          const sf = program.getSourceFile(fileName);
          return sf && stateMachineClasses(sf);
        },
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
