import * as ts from "./ts-ast.js";
import {
  walk,
  findIncludeCalls,
  isActiveRecordBaseFile,
  mailerActions,
  type WalkOptions,
  type ClassInfo,
} from "./walker.js";
import { defaultTableName, synthesizeDeclares, TS_IGNORE } from "./synthesize.js";
import { inheritDeclarations, type InheritedDeclarations } from "./inherited-declarations.js";
import { classKey, classKeyFile, classKeyName } from "./transitive-extends-walker.js";

const INCLUDED_ALIAS = "__TrailsIncluded";
const INCLUDED_IMPORT_LINE = `import type { Included as ${INCLUDED_ALIAS} } from "@blazetrails/activesupport";`;

export type SchemaScopes = ReadonlyMap<
  string,
  Readonly<Record<string, Readonly<Record<string, import("./synthesize.js").SchemaColumnValue>>>>
>;

export interface LineDelta {
  insertedAtLine: number;
  lineCount: number;
}

export interface VirtualizeResult {
  text: string;
  deltas: LineDelta[];
}

export interface VirtualizeOptions extends WalkOptions {
  isMailerClass?: WalkOptions["isModelClass"];
  prependImports?: readonly string[];
  schemaColumnsByTable?: Readonly<
    Record<string, Readonly<Record<string, import("./synthesize.js").SchemaColumnValue>>>
  >;
  schemaScopes?: SchemaScopes;
  modelSuperKeys?: ReadonlyMap<string, string>;
  inheritedDeclarations?: ReadonlyMap<string, InheritedDeclarations>;
  classNameAliases?: ReadonlyMap<string, string>;
  attributesNullable?: boolean;
  associationTargets?: ReadonlyMap<string, string>;
  globalSuperNameOf?: ReadonlyMap<string, string>;
  composedOfColumns?: ReadonlyMap<string, ReadonlySet<string>>;
  isKnownTarget?: (name: string, host: import("./walker.js").ClassInfo) => boolean;
  onModel?: (model: ModelTable) => void;
  timeZoneAwareAttributes?: boolean;
  tableNamePrefixes?: Readonly<Record<string, string>>;
  modelMacros?: import("./model-macros.js").ModelMacros;
  constantTable?: import("./constant-table.js").ConstantTableRows;
}

export interface ModelTable {
  className: string;
  superName?: string;
  superKey?: string;
  tableName?: string;
  tableNamePrefix?: string;
  dynamicTableName: boolean;
  abstract: boolean;
  optedOut: boolean;
  fileName: string;
}

export interface MissingTable {
  className: string;
  tableName: string;
  fileName: string;
}

export function missingTables(
  models: readonly ModelTable[],
  schema: Readonly<Record<string, unknown>>,
  scopes?: SchemaScopes,
): MissingTable[] {
  const byName = new Map<string, ModelTable>();
  const byKey = new Map<string, ModelTable>();
  for (const m of models) {
    if (!byName.has(m.className)) byName.set(m.className, m);
    byKey.set(classKey(m.fileName, m.className), m);
  }
  const parentOf = (m: ModelTable): ModelTable | undefined =>
    m.superKey !== undefined
      ? byKey.get(m.superKey)
      : m.superName === undefined
        ? undefined
        : byName.get(m.superName);
  const out: MissingTable[] = [];
  for (const m of models) {
    if (m.abstract || m.optedOut) continue;
    const base = baseClassOf(m, parentOf);
    const rooted =
      base.superKey !== undefined && isActiveRecordBaseFile(classKeyFile(base.superKey));
    if (!parentOf(base) && !rooted) continue;
    if (base !== m && base.optedOut) continue;
    if (m.dynamicTableName || base.dynamicTableName) continue;
    const tableName =
      m.tableName ?? base.tableName ?? defaultTableName(base.className, base.tableNamePrefix);
    const scope = scopeFor(scopes, function* () {
      const seen = new Set<ModelTable>();
      let cur: ModelTable | undefined = m;
      for (; cur && !seen.has(cur); cur = parentOf(cur)) {
        seen.add(cur);
        yield cur.className;
        if (!parentOf(cur) && cur.superName) yield cur.superName;
      }
    });
    if (Object.hasOwn(scope ?? schema, tableName)) continue;
    out.push({ className: m.className, tableName, fileName: m.fileName });
  }
  return out;
}

function scopeFor<T>(
  scopes: ReadonlyMap<string, T> | undefined,
  ancestors: () => Iterable<string>,
): T | undefined {
  if (!scopes?.size) return undefined;
  for (const name of ancestors()) {
    const scope = scopes.get(name);
    if (scope) return scope;
  }
  return undefined;
}

function baseClassOf(
  m: ModelTable,
  parentOf: (m: ModelTable) => ModelTable | undefined,
): ModelTable {
  const seen = new Set<ModelTable>([m]);
  let base = m;
  for (let parent = parentOf(base); parent && !parent.abstract; parent = parentOf(base)) {
    if (seen.has(parent)) break;
    seen.add(parent);
    base = parent;
  }
  return base;
}

export function virtualize(
  originalText: string,
  fileName: string,
  options: VirtualizeOptions,
): VirtualizeResult {
  using retained = ts.tsParser().createSourceFile(fileName, originalText);
  const sf = retained.sourceFile;
  const classes = walk(sf, options);
  for (const info of classes) info.tableNamePrefix = options.tableNamePrefixes?.[fileName];
  const { superNameOf: inFileSuperNameOf, ancestorsOf } = buildInheritance(classes);
  const superNameOf: ReadonlyMap<string, string> = (() => {
    if (!options.globalSuperNameOf) return inFileSuperNameOf;
    const merged = new Map<string, string>(options.globalSuperNameOf);
    for (const [k, v] of inFileSuperNameOf) merged.set(k, v);
    return merged;
  })();

  interface Edit {
    pos: number;
    text: string;
    originalLine: number;
    lineCount: number;
  }
  const edits: Edit[] = [];
  const relationScopeLines: string[] = [];
  const classMethodLines: string[] = [];
  const macroImports = new Map<string, string>();
  const macroPackages = new Set<string>();
  const retypingClasses = new Set<string>();
  const isModule = sf.statements.some(
    (st) =>
      ts.isImportDeclaration(st) ||
      ts.isExportDeclaration(st) ||
      ts.isExportAssignment(st) ||
      ((st as { modifiers?: readonly ts.ModifierLike[] }).modifiers ?? []).some(
        (m) => m.kind === ts.SyntaxKind.ExportKeyword,
      ),
  );

  const inFileNames = new Set(classes.map((c) => c.name));
  function* ancestorKeys(name: string): Generator<string> {
    const seen = new Set<string>();
    for (let key: string | undefined = classKey(fileName, name); key && !seen.has(key);) {
      seen.add(key);
      const own = classKeyName(key);
      yield own;
      const resolved: string | undefined = options.modelSuperKeys?.get(key);
      if (resolved) {
        key = resolved;
        continue;
      }
      const sup = key.startsWith(fileName + "#") ? inFileSuperNameOf.get(own) : undefined;
      if (sup === undefined) return;
      if (inFileNames.has(sup)) key = classKey(fileName, sup);
      else {
        yield sup;
        return;
      }
    }
  }

  for (const info of options.onModel ? classes : []) {
    options.onModel!({
      className: info.name,
      superName: inFileSuperNameOf.get(info.name),
      superKey: options.modelSuperKeys?.get(classKey(fileName, info.name)),
      tableName: info.tableName,
      tableNamePrefix: info.tableNamePrefix,
      dynamicTableName: info.dynamicTableName,
      abstract: info.abstract,
      optedOut: info.skip || info.noSchema,
      fileName,
    });
  }

  for (const info of classes) {
    if (info.skip) continue;
    if (info.openBracePos < 0) continue;
    const mergeAttributeInterface = canMergeInterface(info.classDecl);
    const synthesized = synthesizeDeclares(info, {
      mergeAttributeInterface,
      schemaColumnsByTable:
        scopeFor(options.schemaScopes, () => ancestorKeys(info.name)) ??
        options.schemaColumnsByTable,
      classNameAliases: options.classNameAliases,
      attributesNullable: options.attributesNullable,
      timeZoneAwareAttributes: options.timeZoneAwareAttributes,
      associationTargets: options.associationTargets,
      composedOfColumns: options.composedOfColumns,
      isKnownTarget: options.isKnownTarget,
      ancestors: ancestorsOf.get(info),
      inheritedDeclarations: options.inheritedDeclarations
        ? options.inheritedDeclarations.get(classKey(fileName, info.name))
        : ancestorsOf
            .get(info)
            ?.reduceRight<InheritedDeclarations | undefined>(inheritDeclarations, undefined),
      tableNamePrefixes: options.tableNamePrefixes,
      superNameOf,
      superName: superEntityName(info.classDecl),
      modelMacros: options.modelMacros,
      constantTable: options.constantTable,
    });
    const { classLines, interfaceLines, macros, retypesAttribute } = synthesized;
    if (retypesAttribute) {
      retypingClasses.add(info.name);
      classLines.push(...writtenProperties(info.classDecl));
      const written = writtenInterfaces(info.classDecl).find((st) => st.pos < info.classDecl.pos);
      if (written) {
        const pos = written.getStart();
        const exported = isExported(written) ? "export " : "";
        edits.push({
          pos,
          text: `${TS_IGNORE}\n${exported}interface ${info.name}${typeParamsText(sf, written)} {}\n`,
          originalLine: sf.getLineAndCharacterOfPosition(pos).line - 1,
          lineCount: 2,
        });
      }
    }
    for (const name of macros.imports) macroPackages.add(name);
    const interfaces = macros.interfaces.map(({ from, name, heritage, lines }) => {
      const [root, ...rest] = name.split(".");
      const imported = `${root}\0${from}`;
      const alias = macroImports.get(imported) ?? `__Trails${root}${macroImports.size || ""}`;
      macroImports.set(imported, alias);
      const type = [alias, ...rest].join(".");
      interfaceLines.push(...lines(type));
      return heritage(type);
    });
    const heritage = [...new Set(interfaces)];
    if (isModule && info.classDecl.parent === sf && !typeParamsText(sf, info.classDecl)) {
      relationScopeLines.push(...synthesized.relationScopeLines);
      classMethodLines.unshift(...synthesized.classMethodLines);
    }
    if (classLines.length > 0) {
      const block = "\n" + classLines.join("\n") + "\n";
      edits.push({
        pos: info.openBracePos,
        text: block,
        originalLine: sf.getLineAndCharacterOfPosition(info.openBracePos).line,
        lineCount: classLines.length + 1,
      });
    }
    if (interfaceLines.length > 0 || heritage.length > 0) {
      const prefix = !isExported(info.classDecl)
        ? ""
        : mergeAttributeInterface
          ? "export "
          : "export default ";
      const extended = heritage.length > 0 ? ` extends ${heritage.join(", ")}` : "";
      const header = `${prefix}interface ${info.name}${typeParamsText(sf, info.classDecl)}${extended} {`;
      const ignored = retypesAttribute ? [TS_IGNORE] : [];
      const lines = [...ignored, header, ...interfaceLines, "}"];
      const block = "\n" + lines.join("\n") + "\n";
      const pos = info.classDecl.getEnd();
      edits.push({
        pos,
        text: block,
        originalLine: sf.getLineAndCharacterOfPosition(pos).line,
        lineCount: lines.length + 1,
      });
    }
  }

  for (const info of options.isMailerClass
    ? walk(sf, { isModelClass: options.isMailerClass })
    : []) {
    const actions = mailerActions(info);
    if (info.openBracePos < 0 || actions.length === 0) continue;
    const lines = actions.map(
      (name) =>
        `  declare static ${name}: { ${name}(...args: Parameters<${info.name}["${name}"]>): import("@blazetrails/actionmailer").MessageDelivery }["${name}"];`,
    );
    edits.push({
      pos: info.openBracePos,
      text: "\n" + lines.join("\n") + "\n",
      originalLine: sf.getLineAndCharacterOfPosition(info.openBracePos).line,
      lineCount: lines.length + 1,
    });
  }

  const augmentations = [
    {
      header: `interface RelationScopes<T extends import("@blazetrails/activerecord").Base>`,
      lines: relationScopeLines,
    },
    { header: "interface RelationClassMethods", lines: classMethodLines },
  ].filter(({ lines }) => lines.length > 0);
  if (augmentations.length > 0) {
    const lines = [
      "",
      `declare module "@blazetrails/activerecord" {`,
      ...augmentations.flatMap(({ header, lines }) => [
        `  ${header} {`,
        ...lines.map((l) => `    ${l}`),
        "  }",
      ]),
      "}",
      "",
    ];
    const block = lines.join("\n");
    edits.push({
      pos: originalText.length,
      text: originalText.endsWith("\n") ? block.slice(1) : block,
      originalLine: sf.getLineAndCharacterOfPosition(originalText.length).line,
      lineCount: lines.length - 1,
    });
  }

  edits.sort((a, b) => b.pos - a.pos);

  let text = originalText;
  for (const e of edits) {
    text = text.slice(0, e.pos) + e.text + text.slice(e.pos);
  }

  const sortedEdits = edits
    .slice()
    .sort((a, b) => a.originalLine - b.originalLine || a.pos - b.pos);
  let cumulative = 0;
  const deltas: LineDelta[] = sortedEdits.map((e) => {
    const d: LineDelta = { insertedAtLine: e.originalLine + cumulative, lineCount: e.lineCount };
    cumulative += e.lineCount;
    return d;
  });

  const includes = findIncludeCalls(sf);
  const effectivePrepends: string[] = [];
  if (options.prependImports) effectivePrepends.push(...options.prependImports);
  for (const [imported, alias] of macroImports) {
    const [root, from] = imported.split("\0");
    effectivePrepends.push(`import type { ${root} as ${alias} } from ${JSON.stringify(from)};`);
  }
  for (const name of macroPackages) {
    effectivePrepends.push(`import type {} from ${JSON.stringify(name)};`);
  }
  if (includes.length > 0) {
    const aliasState = checkIncludedAliasBinding(sf, INCLUDED_ALIAS);
    if (aliasState !== "different") {
      const userInterfaces = collectInterfaceNames(sf);
      interface Group {
        mods: string[];
        exported: boolean;
        typeParams: string;
      }
      const grouped = new Map<string, Group>();
      for (const inc of includes) {
        if (userInterfaces.has(inc.className)) continue;
        const entry = grouped.get(inc.className);
        if (entry) entry.mods.push(inc.moduleExpr);
        else
          grouped.set(inc.className, {
            mods: [inc.moduleExpr],
            exported: inc.classExported,
            typeParams: inc.classTypeParams,
          });
      }
      const interfaceLines: string[] = [];
      for (const [className, { mods, exported, typeParams }] of grouped) {
        const heritage = mods.map((m) => `${INCLUDED_ALIAS}<typeof ${m}>`).join(", ");
        const prefix = exported ? "export " : "";
        if (retypingClasses.has(className)) interfaceLines.push(TS_IGNORE);
        interfaceLines.push(`${prefix}interface ${className}${typeParams} extends ${heritage} {}`);
      }
      if (interfaceLines.length > 0) {
        if (aliasState === "absent") effectivePrepends.push(INCLUDED_IMPORT_LINE);
        effectivePrepends.push(...interfaceLines);
      }
    }
  }

  const prependLines = effectivePrepends.length > 0 ? effectivePrepends : undefined;
  if (prependLines && prependLines.length > 0) {
    const importBlock = prependLines.join("\n") + "\n";
    const insertPos = findDirectiveEnd(text);
    const before = text.slice(0, insertPos);
    const newlineCount = (before.match(/\r?\n/g) ?? []).length;
    const insertedAtLine =
      insertPos === 0 ? -1 : before.endsWith("\n") ? newlineCount - 1 : newlineCount;
    text = text.slice(0, insertPos) + importBlock + text.slice(insertPos);
    const prependedLines = (importBlock.match(/\r?\n/g) ?? []).length;
    for (const d of deltas) {
      d.insertedAtLine += prependedLines;
    }
    deltas.unshift({ insertedAtLine, lineCount: prependedLines });
  }

  return { text, deltas };
}

function canMergeInterface(cls: ts.ClassDeclaration): boolean {
  return !(cls.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
}

function writtenInterfaces(cls: ts.ClassDeclaration): ts.InterfaceDeclaration[] {
  const { statements } = cls.parent as ts.SourceFile | ts.ModuleBlock | ts.Block;
  return statements
    .filter(ts.isInterfaceDeclaration)
    .filter((st) => st.name.text === cls.name?.text);
}

function writtenProperties(cls: ts.ClassDeclaration): string[] {
  const nameOf = (m: ts.Node): string | undefined =>
    (m as Partial<ts.NamedMemberBase>).name?.getText().replace(/^\[?["'`]?|["'`]?\]?$/g, "");
  const properties = new Map<string, string>();
  for (const m of writtenInterfaces(cls).flatMap((st) => [...st.members])) {
    const name = nameOf(m);
    if (m.kind !== ts.SyntaxKind.PropertySignature || name === undefined) continue;
    if (!properties.has(name)) properties.set(name, m.getText().replace(/[;,]?$/, ";"));
  }
  properties.delete("constructor");
  for (const m of cls.members) {
    const { parameters = [] } = m as { parameters?: readonly ts.ParameterDeclaration[] };
    const declared =
      m.kind === ts.SyntaxKind.Constructor
        ? parameters.filter((p) => (p.modifiers ?? []).length > 0)
        : [m].filter((m) => !(m as Partial<ts.NamedMemberBase>).modifiers?.some(isStaticModifier));
    for (const node of declared) properties.delete(nameOf(node) ?? "");
  }
  return [...properties.values()].flatMap((text) => `  declare ${text}`.split("\n"));
}

function isStaticModifier(m: ts.Node): boolean {
  return m.kind === ts.SyntaxKind.StaticKeyword;
}

function isExported(cls: ts.ClassDeclaration | ts.InterfaceDeclaration): boolean {
  return (cls.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function typeParamsText(
  sf: ts.SourceFile,
  cls: ts.ClassDeclaration | ts.InterfaceDeclaration,
): string {
  const params = cls.typeParameters;
  if (!params || params.length === 0) return "";
  return `<${sf.text.slice(params[0].pos, params[params.length - 1].end)}>`;
}

function buildInheritance(classes: readonly ClassInfo[]): {
  superNameOf: ReadonlyMap<string, string>;
  ancestorsOf: ReadonlyMap<ClassInfo, ClassInfo[]>;
} {
  const superNameOf = new Map<string, string>();
  const byName = new Map<string, ClassInfo>();
  for (const info of classes) {
    if (!byName.has(info.name)) byName.set(info.name, info);
    const superName = directSuperName(info.classDecl);
    if (superName && !superNameOf.has(info.name)) superNameOf.set(info.name, superName);
  }
  const ancestorsOf = new Map<ClassInfo, ClassInfo[]>();
  for (const info of classes) {
    const chain: ClassInfo[] = [];
    const seen = new Set<string>([info.name]);
    let superName = superNameOf.get(info.name);
    while (superName && !seen.has(superName)) {
      seen.add(superName);
      const anc = byName.get(superName);
      if (anc) chain.push(anc);
      superName = superNameOf.get(superName);
    }
    ancestorsOf.set(info, chain);
  }
  return { superNameOf, ancestorsOf };
}

function directSuperName(cls: ts.ClassDeclaration): string | undefined {
  const name = superEntityName(cls);
  return name?.includes(".") ? undefined : name;
}

function superEntityName(cls: ts.ClassDeclaration): string | undefined {
  for (const hc of cls.heritageClauses ?? []) {
    if (hc.token !== ts.SyntaxKind.ExtendsKeyword) continue;
    const t = hc.types[0];
    if (!t || !ts.isExpressionWithTypeArguments(t)) continue;
    const name = t.expression.getText().replace(/\s*\.\s*/g, ".");
    if (/^[\p{ID_Start}$_][\p{ID_Continue}$.]*$/u.test(name)) return name;
  }
  return undefined;
}

type AliasBindingState = "absent" | "matches" | "different";

function checkIncludedAliasBinding(sf: ts.SourceFile, alias: string): AliasBindingState {
  let state: AliasBindingState = "absent";
  const escalate = (next: AliasBindingState): void => {
    if (next === "different") state = "different";
    else if (next === "matches" && state !== "different") state = "matches";
  };
  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt)) {
      const clause = stmt.importClause;
      if (!clause) continue;
      if (clause.name?.text === alias) {
        escalate("different");
        continue;
      }
      const named = clause.namedBindings;
      if (!named) continue;
      if (ts.isNamespaceImport(named) && named.name.text === alias) {
        escalate("different");
        continue;
      }
      if (!ts.isNamedImports(named)) continue;
      for (const el of named.elements) {
        if (el.name.text !== alias) continue;
        const importedName = el.propertyName?.text ?? el.name.text;
        const fromActivesupport =
          ts.isStringLiteralLikeNode(stmt.moduleSpecifier) &&
          stmt.moduleSpecifier.text === "@blazetrails/activesupport";
        if (fromActivesupport && importedName === "Included") escalate("matches");
        else escalate("different");
      }
      continue;
    }
    if (
      (ts.isTypeAliasDeclaration(stmt) ||
        ts.isInterfaceDeclaration(stmt) ||
        ts.isClassDeclaration(stmt) ||
        ts.isFunctionDeclaration(stmt) ||
        ts.isEnumDeclaration(stmt) ||
        ts.isModuleDeclaration(stmt)) &&
      stmt.name &&
      ts.isIdentifier(stmt.name) &&
      stmt.name.text === alias
    ) {
      escalate("different");
      continue;
    }
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.name.text === alias) escalate("different");
      }
    }
  }
  return state;
}

function collectInterfaceNames(sf: ts.SourceFile): Set<string> {
  const out = new Set<string>();
  for (const stmt of sf.statements) {
    if (ts.isInterfaceDeclaration(stmt) && stmt.name) out.add(stmt.name.text);
  }
  return out;
}

function findDirectiveEnd(text: string): number {
  const lineRe = /([^\r\n]*)(\r?\n|$)/g;
  let pos = 0;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(text)) !== null) {
    const [full, line, terminator] = match;
    if (terminator === "" && line === "") break;
    const trimmed = line.trimStart();
    const isSingleLineBlockPragma =
      (trimmed.startsWith("/* @ts-nocheck") || trimmed.startsWith("/* @ts-check")) &&
      trimmed.includes("*/");
    if (
      trimmed.startsWith("#!") ||
      trimmed.startsWith("/// <") ||
      trimmed.startsWith("// @ts-nocheck") ||
      trimmed.startsWith("// @ts-check") ||
      isSingleLineBlockPragma ||
      trimmed === ""
    ) {
      pos += full.length;
      if (terminator === "") break;
    } else {
      break;
    }
  }
  return pos;
}

export function remapLine(virtualLine: number, deltas: readonly LineDelta[]): number | null {
  let line = virtualLine;
  for (let i = deltas.length - 1; i >= 0; i--) {
    const d = deltas[i];
    if (!d) continue;
    const injectedStart = d.insertedAtLine;
    const injectedEnd = d.insertedAtLine + d.lineCount;
    if (line > injectedEnd) {
      line -= d.lineCount;
    } else if (line > injectedStart && line <= injectedEnd) {
      return null;
    }
  }
  return line;
}
