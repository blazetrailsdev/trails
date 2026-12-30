import * as ts from "./ts-ast.js";
import { isCopied, memo, returnsOf, valueFlow } from "./value-flow.js";
import { bySource } from "./by-source.js";
import {
  argumentsTo,
  bindingOf,
  calledFunctions,
  declarationsOf,
  holderOf,
  importedNodes,
  isFunction,
  isImported,
  ownerOf,
  scopeOf,
  usersOf,
  type Link,
} from "./module-links.js";
import { isIncludedList, readIncludedCalls, type IncludedList } from "./included-calls.js";
import type { InheritedStateMachines } from "./state-machines.js";

export type AssociationKind = "hasMany" | "hasAndBelongsToMany" | "belongsTo" | "hasOne";

export interface AttributeCall {
  kind: "attribute";
  name: string;
  trailsType: string;
  options: RecordLiteral;
}

export interface AssociationCall {
  kind: AssociationKind;
  name: string;
  options: RecordLiteral;
}

export interface AttachedCall {
  kind: "hasOneAttached" | "hasManyAttached";
  name: string;
}

export interface RichTextCall {
  kind: "hasRichText";
  name: string;
}

export interface SecurePasswordCall {
  kind: "hasSecurePassword";
  attribute: string;
  resetToken: "byDefault" | "withOptions" | null;
}

export interface SecureTokenCall {
  kind: "hasSecureToken";
  attribute: string;
}

export interface StoreAccessorCall {
  kind: "storeAccessor";
  accessors: string[];
}

export interface DelegatedTypeCall {
  kind: "delegatedType";
  name: string;
  types: string[];
  primaryKey: string | null;
}

export interface NestedAttributesCall {
  kind: "acceptsNestedAttributesFor";
  names: string[];
}

export interface ScopeCall {
  kind: "scope";
  name: string;
  paramsAfterThis: string[];
  typeParameters?: string[];
  returns?: ScopeReturn[];
  isAsync?: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface ScopeReturn {
  type?: string;
  through?: string;
}

/** @noRailsEquivalent PERMANENT */
export const SCOPE_RELATION = "__Relation";

/** @noRailsEquivalent PERMANENT */
export interface SerializeCall {
  kind: "serialize";
  name: string;
}

export interface EnumCall {
  kind: "enum";
  attr: string;
  values: string[];
  mappedValues: string[];
  options: RecordLiteral;
}

export interface AliasAttributeCall {
  kind: "aliasAttribute";
  name: string;
  target: string;
}

export interface StateMachineCall {
  kind: "stateMachine";
  name?: string;
  attribute?: string;
  namespace?: string;
  action?: string;
  plural?: string | false;
  scopes: boolean;
  states: string[];
  events: string[];
  valuedStates: string[];
  onThis: boolean;
  unread: boolean;
}

export type WrittenStateMachine = Pick<
  StateMachineCall,
  "attribute" | "namespace" | "action" | "unread"
> & { name: string };

export interface AasmCall {
  kind: "aasm";
  name: string;
  namespace?: string;
  createScopes: boolean;
  states: string[];
  events: string[];
  unread: boolean;
}

export type RuntimeCall =
  | AttributeCall
  | AssociationCall
  | AttachedCall
  | RichTextCall
  | SecurePasswordCall
  | SecureTokenCall
  | StoreAccessorCall
  | DelegatedTypeCall
  | NestedAttributesCall
  | ScopeCall
  | EnumCall
  | AliasAttributeCall
  | SerializeCall
  | StateMachineCall
  | AasmCall;

/** @internal */
export interface IncludeCall {
  className: string;
  moduleExpr: string;
  classExported: boolean;
  classTypeParams: string;
}

export type RecordLiteral = Record<string, string>;

/** @noRailsEquivalent PERMANENT */
export const SUPERCLASS = "super";

/** @noRailsEquivalent PERMANENT */
export interface SkippedAttributes {
  names: string[];
  ancestors: string[];
  dynamic: boolean;
  constants?: string[];
  shares?: string[];
}

/** @noRailsEquivalent PERMANENT */
export const SKIP_LIST = "skipTimeZoneConversionForAttributes";

const ARRAY_MUTATORS = new Set([
  "push",
  "unshift",
  "splice",
  "pop",
  "shift",
  "sort",
  "reverse",
  "fill",
  "copyWithin",
]);

export interface ClassInfo {
  name: string;
  classDecl: ts.ClassDeclaration;
  openBracePos: number;
  calls: RuntimeCall[];
  existingMembers: Set<string>;
  existingStaticMembers: Set<string>;
  definedStaticMembers: Set<string>;
  declaredRelationScopes: Set<string>;
  classMethods: Map<string, ts.MethodDeclaration[]>;
  existingMemberTypes: Map<string, string>;
  existingStateMachines: Map<string, WrittenStateMachine>;
  hasAasmMethods: boolean;
  skip: boolean;
  noSchema: boolean;
  abstract: boolean;
  dynamicTableName: boolean;
  skipSchemaColumns: Set<string>;
  serializedColumns: Set<string>;
  includedCalls: readonly RuntimeCall[];
  includedLists: IncludedList[];
  skipTimeZoneConversionForAttributes?: SkippedAttributes;
  mutatesInheritedList?: boolean;
  tableName?: string;
  tableNamePrefix?: string;
}

export const ANY_STATE_MACHINE = "*";

export interface WalkOptions {
  isModelClass: (cls: ts.ClassDeclaration) => boolean;
  inheritedStateMachines?: ReadonlyMap<string, InheritedStateMachines>;
  link?: Link;
}

export function walk(sourceFile: ts.SourceFile, opts: WalkOptions): ClassInfo[] {
  const out: ClassInfo[] = [];

  const isModel = opts.isModelClass;
  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) && node.name && isModel(node)) {
      out.push(buildClassInfo(node, sourceFile, opts));
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);

  const visitModelEnum = (node: ts.Node): void => {
    if (ts.isExpressionStatement(node)) {
      const call = node.expression;
      if (
        ts.isCallExpression(call) &&
        ts.isPropertyAccessExpression(call.expression) &&
        ts.isIdentifier(call.expression.expression) &&
        call.expression.name.text === "enum"
      ) {
        const enumCall = readEnumCall(call);
        if (enumCall) {
          const info = resolveLexicalClassInfo(out, node, call.expression.expression.text);
          if (info) info.calls.push(enumCall);
        }
      }
    }
    node.forEachChild(visitModelEnum);
  };
  visitModelEnum(sourceFile);

  recordMergedInterfaceMembers(sourceFile, out);
  readSkipAssignments(sourceFile, out, opts.link);

  return out;
}

function isRelationScopes({ name, parent }: ts.InterfaceDeclaration): boolean {
  if (name.text !== "RelationScopes" || !ts.isModuleBlock(parent)) return false;
  return lastName(parent.parent) === "@blazetrails/activerecord";
}

function recordMergedInterfaceMembers(sourceFile: ts.SourceFile, out: readonly ClassInfo[]): void {
  const stateMachineMethods = referencesTo(sourceFile, "StateMachineMethods");
  const aasmMethods = referencesTo(sourceFile, "AASMMethods");
  const visit = (node: ts.Node): void => {
    if (ts.isInterfaceDeclaration(node)) {
      const scopes = isRelationScopes(node) ? node.members : [];
      for (const info of out) {
        for (const scope of scopes) {
          const name = lastName(scope);
          const isProperty = scope.kind === ts.SyntaxKind.PropertySignature;
          const isOwn = nodesIn(scope).some((n) => ts.isIdentifier(n) && n.text === info.name);
          const isDeclared = isOwn && info.existingStaticMembers.has(name ?? "");
          if (name && (isProperty || isDeclared)) info.declaredRelationScopes.add(name);
        }
        if (info.name !== node.name.text) continue;
        for (const clause of node.heritageClauses ?? []) {
          for (const node of stateMachineMethods(clause)) {
            const line = readShape(node.typeArguments?.[0]);
            info.existingStateMachines.set(line.name, line);
          }
          info.hasAasmMethods ||= aasmMethods(clause).length > 0;
        }
        for (const m of node.members) {
          const name = (m as Partial<ts.NamedMemberBase>).name;
          if (!name) continue;
          if (ts.isIdentifier(name) || ts.isStringLiteralLikeNode(name)) {
            info.existingMembers.add(name.text);
            const type = (m as { type?: ts.TypeNode }).type;
            if (m.kind === ts.SyntaxKind.PropertySignature && type) {
              info.existingMemberTypes.set(name.text, type.getText());
            }
          }
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
}

type TypeReference = ts.ExpressionWithTypeArguments | ts.TypeReferenceNode;

function referencesTo(
  sourceFile: ts.SourceFile,
  typeName: string,
): (node: ts.Node) => TypeReference[] {
  const locals = new Set([typeName]);
  const declared = new Map<string, ts.Node>();
  for (const stmt of sourceFile.statements) {
    if (ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt)) {
      declared.set(stmt.name.text, stmt);
    }
    if (!ts.isImportDeclaration(stmt)) continue;
    const named = stmt.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    for (const el of named.elements) {
      if (el.propertyName?.text === typeName) locals.add(el.name.text);
    }
  }

  return (root) => {
    const references: TypeReference[] = [];
    const seen = new Set<ts.Node>();
    const visit = (node: ts.Node): void => {
      if (seen.has(node)) return;
      seen.add(node);
      const reference = ts.isExpressionWithTypeArguments(node)
        ? node.expression
        : ts.isTypeReferenceNode(node)
          ? node.typeName
          : undefined;
      if (reference) {
        const name = reference.getText().replace(/^.*\./s, "");
        if (locals.has(name)) references.push(node as TypeReference);
        const target = declared.get(name);
        if (target) visit(target);
      }
      node.forEachChild(visit);
    };
    visit(root);
    return references;
  };
}

function readShape(shape: ts.TypeNode | undefined): WrittenStateMachine {
  if (!shape || !ts.isTypeLiteralNode(shape)) return { name: ANY_STATE_MACHINE, unread: true };
  const line: WrittenStateMachine = { name: "state", unread: false };
  for (const m of shape.members) {
    if (!ts.isPropertySignatureDeclaration(m)) continue;
    const key = m.name.getText();
    if (key !== "name" && key !== "attribute" && key !== "namespace" && key !== "action") continue;
    const literal = m.type && ts.isLiteralTypeNode(m.type) ? m.type.literal : undefined;
    if (literal && ts.isStringLiteralLikeNode(literal)) line[key] = literal.text;
    else if (key === "name") return { name: ANY_STATE_MACHINE, unread: true };
    else line.unread = true;
  }
  return line;
}

function resolveLexicalClassInfo(
  out: readonly ClassInfo[],
  usage: ts.Node,
  name: string,
): ClassInfo | undefined {
  for (let node: ts.Node | undefined = usage.parent; node; node = node.parent) {
    const statements = ts.isSourceFile(node)
      ? node.statements
      : ts.isBlock(node) || ts.isModuleBlock(node)
        ? node.statements
        : undefined;
    if (!statements) continue;
    for (const stmt of statements) {
      if (ts.isClassDeclaration(stmt) && stmt.name?.text === name) {
        const info = out.find((c) => c.classDecl === stmt);
        if (info) return info;
      }
    }
  }
  return out.find((c) => c.name === name);
}

function buildClassInfo(
  cls: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
  { inheritedStateMachines, link }: WalkOptions,
): ClassInfo {
  const included = link && readIncludedCalls(cls, link);
  const info: ClassInfo = {
    name: cls.name!.text,
    classDecl: cls,
    openBracePos: findOpenBrace(sourceFile.text, cls),
    calls: [],
    existingMembers: new Set(),
    existingStaticMembers: new Set(),
    definedStaticMembers: new Set(),
    declaredRelationScopes: new Set(),
    classMethods: new Map(),
    existingMemberTypes: new Map(),
    existingStateMachines: new Map(),
    hasAasmMethods: false,
    skip: hasSkipMarker(cls, sourceFile),
    noSchema: hasMarker(cls, sourceFile, /@trails-typegen\s+no-schema\b/),
    abstract: false,
    dynamicTableName: false,
    skipSchemaColumns: parseSkipColumns(cls, sourceFile),
    serializedColumns: new Set(),
    includedCalls:
      included?.calls ??
      inheritedStateMachines?.get(constantKey(sourceFile, cls.name!.text))?.includedCalls ??
      [],
    includedLists: included?.lists ?? [],
  };

  for (const member of cls.members) {
    readSkipMember(member, info, link);
    if (info.skip) {
      readSkippedMember(member, info);
      continue;
    }
    recordExistingMember(member, info);
    if (ts.isClassStaticBlockDeclaration(member)) {
      for (const s of member.body.statements) {
        readStaticAssignment(s, info);
        const call = readCall(s);
        if (call) info.calls.push(call);
      }
    }
  }
  if (!info.skip) info.calls.push(...info.includedCalls);
  for (const call of info.calls)
    if (call.kind === "serialize") info.serializedColumns.add(call.name);

  return info;
}

function readSkippedMember(member: ts.ClassElement, info: ClassInfo): void {
  if (!ts.isClassStaticBlockDeclaration(member)) return;
  for (const s of member.body.statements) {
    const call = readCall(s);
    if (call?.kind === "stateMachine" || call?.kind === "aasm") info.calls.push(call);
  }
}

const ACTIVE_RECORD_BASE_PATH =
  /(?:@blazetrails|\/packages)\/activerecord\/(?:lib|dist|src)\/base\.(?:d\.)?[cm]?ts$/;

export function isActiveRecordBaseFile(fileName: string): boolean {
  return ACTIVE_RECORD_BASE_PATH.test(fileName);
}

const ACTION_MAILER_BASE_PATH =
  /(?:@blazetrails|\/packages)\/actionmailer\/(?:lib|dist|src)\/base\.(?:d\.)?[cm]?ts$/;

/** @noRailsEquivalent PERMANENT */
export function isActionMailerBaseFile(fileName: string): boolean {
  return ACTION_MAILER_BASE_PATH.test(fileName);
}

/** @noRailsEquivalent PERMANENT */
export function mailerActions(info: ClassInfo): string[] {
  if (info.skip || info.classDecl.typeParameters?.length) return [];
  const actions = new Set<string>();
  for (const member of info.classDecl.members) {
    if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name)) continue;
    const hidden = (member.modifiers ?? []).some(
      (m) =>
        m.kind === ts.SyntaxKind.StaticKeyword ||
        m.kind === ts.SyntaxKind.PrivateKeyword ||
        m.kind === ts.SyntaxKind.ProtectedKeyword,
    );
    const name = member.name.text;
    if (!hidden && !info.existingStaticMembers.has(name)) actions.add(name);
  }
  return [...actions];
}

function findOpenBrace(text: string, cls: ts.ClassDeclaration): number {
  const after = cls.name?.end ?? cls.pos;
  const idx = text.indexOf("{", after);
  return idx === -1 ? -1 : idx + 1;
}

function hasSkipMarker(cls: ts.ClassDeclaration, sf: ts.SourceFile): boolean {
  return hasMarker(cls, sf, /@trails-typegen\s+skip(?!-)/);
}

function hasMarker(cls: ts.ClassDeclaration, sf: ts.SourceFile, pattern: RegExp): boolean {
  const ranges = ts.getLeadingCommentRanges(sf.text, cls.pos) ?? [];
  for (const r of ranges) {
    if (pattern.test(sf.text.slice(r.pos, r.end))) return true;
  }
  return false;
}

function readStaticAssignment(stmt: ts.Statement, info: ClassInfo): void {
  if (!ts.isExpressionStatement(stmt)) return;
  const expr = stmt.expression;
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
    expr.expression.name.text === "primaryAbstractClass"
  ) {
    info.abstract = true;
    return;
  }
  if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return;
  const left = expr.left;
  if (!ts.isPropertyAccessExpression(left)) return;
  if (left.expression.kind !== ts.SyntaxKind.ThisKeyword) return;
  readStaticValue(left.name.text, expr.right, info);
}

function readStaticValue(name: string, value: ts.Expression, info: ClassInfo): void {
  if (name === "tableName") {
    const literal = ts.isStringLiteralLikeNode(value);
    info.tableName = literal ? value.text : undefined;
    info.dynamicTableName = !literal;
  }
  if (name === "abstractClass" && value.kind === ts.SyntaxKind.TrueKeyword) info.abstract = true;
}

/** @noRailsEquivalent PERMANENT */
export function dynamicSkippedAttributes(): SkippedAttributes {
  return { names: [], ancestors: [], dynamic: true };
}

function isSkipListName(name: ts.Node | undefined): boolean {
  const computed = name?.kind === ts.SyntaxKind.ComputedPropertyName;
  if (computed) return literalText((name as ts.ComputedPropertyName).expression) === SKIP_LIST;
  if (!name || !(ts.isStringLiteralLikeNode(name) || ts.isIdentifier(name))) return false;
  return name.text === SKIP_LIST;
}

function readDeclaredList(type: ts.TypeNode | undefined): SkippedAttributes | undefined {
  if (type?.kind !== ts.SyntaxKind.TupleType) return undefined;
  const names = (type as ts.TupleTypeNode).elements.map((element) => {
    const literal = ts.isLiteralTypeNode(element) ? element.literal : undefined;
    return literal && ts.isStringLiteralLikeNode(literal) ? literal.text : undefined;
  });
  if (!names.every((name) => name !== undefined)) return dynamicSkippedAttributes();
  return { names, ancestors: [], dynamic: false };
}

function readSkipMember(member: ts.ClassElement, info: ClassInfo, link: Link | undefined): void {
  const { name, modifiers } = member as Partial<ts.NamedMemberBase>;
  const has = (kind: ts.SyntaxKind): boolean => modifiers?.some((m) => m.kind === kind) ?? false;
  if (!isSkipListName(name) || !has(ts.SyntaxKind.StaticKeyword)) return;
  info.includedLists = info.includedLists.filter(({ at }) => at > member.pos);
  let value: ts.Expression | undefined;
  if (ts.isPropertyDeclaration(member)) {
    value = member.initializer;
    const declared = value ? undefined : readDeclaredList(member.type);
    if (declared || has(ts.SyntaxKind.DeclareKeyword)) {
      info.skipTimeZoneConversionForAttributes = declared;
      return;
    }
  } else if (member.kind === ts.SyntaxKind.GetAccessor) {
    const statements = (member as ts.GetAccessorDeclaration).body?.statements;
    const [only] = statements ?? [];
    if (statements?.length === 1 && only.kind === ts.SyntaxKind.ReturnStatement) {
      value = (only as ts.ReturnStatement).expression;
    }
  } else return;
  info.skipTimeZoneConversionForAttributes = value
    ? readSkippedAttributes(value, info, link)
    : dynamicSkippedAttributes();
}

type SkipListAccess = ts.PropertyAccessExpression | ts.ElementAccessExpression;

/** @noRailsEquivalent PERMANENT */
export function isAccess(node: ts.Node): node is SkipListAccess {
  return ts.isPropertyAccessExpression(node) || node.kind === ts.SyntaxKind.ElementAccessExpression;
}

/** @noRailsEquivalent PERMANENT */
export function accessName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  const key = (node as Partial<ts.ElementAccessExpression>).argumentExpression;
  return key && literalText(key);
}

const constantStrings = bySource(() => new Map<string, string | undefined>());
let importLink: Link | undefined;

function withLink<T>(link: Link | undefined, read: () => T): T {
  const previous = importLink;
  importLink = link;
  try {
    return read();
  } finally {
    importLink = previous;
  }
}

/** @noRailsEquivalent PERMANENT */
export function literalText(expression: ts.Expression): string | undefined {
  const key = unwrapped(expression);
  if (ts.isStringLiteralLikeNode(key)) return key.text;
  const member = ts.isPropertyAccessExpression(key) ? key.name : key;
  if (importLink && ts.isIdentifier(member) && isImported(member)) {
    const bound = importedBinding(member, importLink);
    const value = bound && constantDeclaration(valueFlow(bound.getSourceFile()).uses(bound))?.value;
    return value && ts.isStringLiteralLikeNode(value) ? value.text : undefined;
  }
  if (!ts.isIdentifier(key)) return undefined;
  const strings = constantStrings(key.getSourceFile());
  if (!strings.has(key.text)) {
    const value = constantDeclaration(
      namesIn(nodesIn(key.getSourceFile())).filter(({ text }) => text === key.text),
    )?.value;
    strings.set(key.text, value && ts.isStringLiteralLikeNode(value) ? value.text : undefined);
  }
  return strings.get(key.text);
}

/** @noRailsEquivalent PERMANENT */
export function isSkipList(node: ts.Node): node is SkipListAccess {
  return accessName(node) === SKIP_LIST;
}

/** @noRailsEquivalent PERMANENT */
export function isWrapped(
  node: ts.Node,
): node is
  ts.ParenthesizedExpression | ts.AsExpression | ts.SatisfiesExpression | ts.NonNullExpression {
  return (
    node.kind === ts.SyntaxKind.ParenthesizedExpression ||
    node.kind === ts.SyntaxKind.AsExpression ||
    node.kind === ts.SyntaxKind.SatisfiesExpression ||
    node.kind === ts.SyntaxKind.NonNullExpression
  );
}

/** @noRailsEquivalent PERMANENT */
export function unwrapped(node: ts.Expression): ts.Expression {
  while (isWrapped(node)) node = node.expression;
  return node;
}

/** @noRailsEquivalent PERMANENT */
export function wrapping(node: ts.Node): ts.Node {
  while (isWrapped(node.parent)) node = node.parent;
  return node;
}

/** @noRailsEquivalent PERMANENT */
export function isMemberName(node: ts.Node): boolean {
  const { parent } = node;
  const { name, propertyName, right } = parent as Partial<ts.BindingElement & ts.QualifiedName>;
  if (parent.kind === ts.SyntaxKind.BindingElement) return propertyName === node;
  if (parent.kind === ts.SyntaxKind.QualifiedName) return right === node;
  return name === node && /^(Prop|Method|[GS]etA|EnumM)/.test(ts.SyntaxKind[parent.kind]);
}

/** @noRailsEquivalent PERMANENT */
export function isBinding(node: ts.Identifier): boolean {
  const { kind } = node.parent;
  return (
    (node.parent as Partial<ts.BindingElement>).name === node &&
    !isMemberName(node) &&
    kind !== ts.SyntaxKind.ShorthandPropertyAssignment &&
    kind !== ts.SyntaxKind.ExportSpecifier
  );
}

/** @noRailsEquivalent PERMANENT */
export function nodesIn(root: ts.Node): ts.Node[] {
  const nodes: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.HeritageClause) return;
    nodes.push(node);
    node.forEachChild(visit);
  };
  visit(root);
  return nodes;
}

/** @noRailsEquivalent PERMANENT */
export function namesIn(nodes: readonly ts.Node[]): ts.Identifier[] {
  return nodes.filter(ts.isIdentifier).filter((node) => !isMemberName(node));
}

function isListValue(reference: ts.Node): boolean {
  const node = wrapping(reference);
  const { parent } = node;
  if (parent.kind === ts.SyntaxKind.ReturnStatement) {
    const getter = parent.parent.parent as ts.GetAccessorDeclaration;
    return getter.kind === ts.SyntaxKind.GetAccessor && isSkipListName(getter.name);
  }
  if (ts.isBinaryExpression(parent)) {
    const { left, operatorToken } = parent;
    const assigns = operatorToken.kind === ts.SyntaxKind.EqualsToken;
    return left !== node && assigns && isSkipList(unwrapped(left));
  }
  return (
    (ts.isPropertyDeclaration(parent) || ts.isPropertyAssignment(parent)) &&
    isSkipListName(parent.name)
  );
}

/** @noRailsEquivalent PERMANENT */
export const ASSIGNMENT = /^[^=!<>]*=$/;

/** @noRailsEquivalent PERMANENT */
export function isWritten(reference: ts.Node): boolean {
  const node = wrapping(reference);
  const { parent } = node;
  return ts.isBinaryExpression(parent)
    ? parent.left === node && ASSIGNMENT.test(parent.operatorToken.getText())
    : parent.kind === ts.SyntaxKind.DeleteExpression ||
        /^(\+\+|--)|(\+\+|--)$/.test(parent.getText());
}

function isRead(reference: ts.Node): boolean {
  const node = wrapping(reference);
  const { parent } = node;
  if (isAccess(parent)) {
    const outer = wrapping(parent).parent;
    const isCalled = ts.isCallExpression(outer) && unwrapped(outer.expression) === parent;
    const isTarget = ts.isArrayLiteralExpression(outer) || ts.isPropertyAssignment(outer);
    const isIndexed = !ts.isPropertyAccessExpression(parent) && (isCalled || isTarget);
    return !isIndexed && !isMutation(parent) && !isWritten(parent);
  }
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    return accessName(parent.expression) === "concat" || isCopied(parent);
  }
  if (parent.kind === ts.SyntaxKind.ForOfStatement) {
    return (parent as ts.ForOfStatement).expression === node;
  }
  const { SpreadElement, TypeQuery, ExportSpecifier, ExportAssignment } = ts.SyntaxKind;
  const reads = [SpreadElement, TypeQuery, ExportSpecifier, ExportAssignment];
  return reads.includes(parent.kind) || isListValue(node);
}

/** @noRailsEquivalent PERMANENT */
export function isMutation(node: ts.Node): node is SkipListAccess {
  const name = accessName(node);
  if (name !== undefined && ARRAY_MUTATORS.has(name)) return true;
  const isKept = isSkipList(node) || (ts.isPropertyAccessExpression(node) && name !== "length");
  return isAccess(node) && !isKept && isWritten(node);
}

/** @noRailsEquivalent PERMANENT */
export function lastName(node: ts.Node | undefined): string | undefined {
  const { name, text } = (node ?? {}) as { name?: { text?: string }; text?: string };
  return name?.text ?? text;
}

/** @noRailsEquivalent PERMANENT */
export function mutatedArgument(node: ts.Node): ts.Expression | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  const { expression: callee, arguments: args } = node;
  const text = callee.getText();
  if (/^(Object\.(assign|defineProperty|defineProperties)|Reflect\.(set|\w+Property))$/.test(text))
    return args[0];
  if (!ts.isPropertyAccessExpression(callee) || !/^(call|apply|bind)$/.test(callee.name.text))
    return undefined;
  return ARRAY_MUTATORS.has(lastName(callee.expression) ?? "") ? args[0] : undefined;
}

const PRIMITIVE =
  /^(String|BigInt)Literal$|^(True|False|Null)Keyword$|^(Prefix|Postfix)Unary|^(Template|TypeOf|Void|Delete)Expression$/;
const PRIMITIVE_GLOBAL = /^(JSON\.stringify|String|Boolean|Number|Array\.isArray)$/;
const PRIMITIVE_METHOD = /\.(join|includes|indexOf|lastIndexOf|findIndex|some|every|has|toString)$/;

const heldKeys = bySource(() => new Map<ts.Node, string>());

function heldKey(node: ts.Node | undefined): string | undefined {
  if (!node || !ts.isIdentifier(node) || isMemberName(node)) return lastName(node);
  if (holderOf(node) && !isBinding(node)) return node.text;
  const keys = heldKeys(node.getSourceFile());
  const known = keys.get(node);
  if (known !== undefined) return known;
  const bound = bindingOf(node);
  const owner = bound && ownerOf(bound);
  const isVariable = owner?.kind === ts.SyntaxKind.VariableDeclaration;
  const isLocal = isVariable && !ts.isSourceFile(scopeOf(bound!));
  const isOwn = isLocal || owner?.kind === ts.SyntaxKind.Parameter;
  const key = isOwn ? `${node.text}@${node.getSourceFile().fileName}:${bound!.pos}` : node.text;
  keys.set(node, key);
  return key;
}

function isChangedLater(
  list: ts.Node,
  nodes: readonly ts.Node[],
  renamed: readonly [from: string, to: string][],
  holder?: ts.Node,
): boolean {
  const held = new Set<string | undefined>();
  const hold = (target: ts.Node): void => {
    const names = ts.isPropertyAccessExpression(target) ? [target.name] : nodesIn(target);
    for (const name of names.filter(ts.isIdentifier)) {
      held.add(heldKey(name));
      const { kind, modifiers } = name.parent as Partial<ts.ParameterDeclaration>;
      const isProperty = kind === ts.SyntaxKind.Parameter && modifiers?.length;
      if (isProperty || (kind as ts.SyntaxKind) === ts.SyntaxKind.ShorthandPropertyAssignment)
        held.add(name.text);
    }
  };
  const { parent: direct } = wrapping(list);
  const isVariable = direct.kind === ts.SyntaxKind.VariableDeclaration;
  const aliases = new Set([heldKey(isVariable ? (direct as ts.VariableDeclaration).name : holder)]);
  const isHolding = (node: ts.Node): boolean => {
    if (node !== list && !(ts.isIdentifier(node) && held.has(heldKey(node)))) return false;
    if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) return false;
    const isAlias = node === list || (aliases.has(heldKey(node)) && !isMemberName(node));
    return !isAlias || !isRead(node) || isListValue(node);
  };
  const functionsOf = memo((call: ts.CallExpression): ts.FunctionDeclaration[] =>
    importLink ? calledFunctions(call, importLink) : [],
  );
  const isMentioned = (source: ts.Node): boolean => nodesIn(source).some(isHolding);
  const isBuiltIn = ({ expression }: ts.CallExpression): boolean => {
    const root = nodesIn(expression).find(ts.isIdentifier);
    if (!root || isMemberName(root)) return false;
    const bound = bindingOf(root);
    if (!bound) return PRIMITIVE_GLOBAL.test(expression.getText());
    const isParameter = ownerOf(bound).kind === ts.SyntaxKind.Parameter;
    return isParameter && PRIMITIVE_METHOD.test(expression.getText());
  };
  const isPrimitive = (value: ts.Node, reached: Set<ts.Node>): boolean => {
    const node = unwrapped(value as ts.Expression);
    const { whenTrue, whenFalse } = node as Partial<ts.ConditionalExpression>;
    if (whenTrue && whenFalse) return [whenTrue, whenFalse].every((v) => isPrimitive(v, reached));
    if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.getText();
      if (/^(\|\||&&|\?\?)$/.test(operator))
        return [node.left, node.right].every((v) => isPrimitive(v, reached));
      return operator !== "," && !ASSIGNMENT.test(operator);
    }
    if (ts.isIdentifier(node)) {
      const { parent, initializer: value } = (bindingOf(node)?.parent ??
        {}) as Partial<ts.VariableDeclaration>;
      if (!value || isFunction(value) || !/^const\b/.test(parent?.getText() ?? ""))
        return node.text === "undefined";
      return reached.add(value).has(value);
    }
    if (ts.isCallExpression(node)) {
      for (const fn of functionsOf(node)) reached.add(fn);
      return functionsOf(node).length > 0 || isBuiltIn(node);
    }
    if (ts.isPropertyAccessExpression(node)) return node.name.text === "length";
    if (ts.isNumericLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return true;
    return PRIMITIVE.test(ts.SyntaxKind[node.kind]);
  };
  const isStoredBy = (called: ts.Node): boolean => {
    const { ForOfStatement, TaggedTemplateExpression, VariableDeclarationList } = ts.SyntaxKind;
    const reached = new Set([called]);
    for (const fn of reached) {
      for (const node of nodesIn(fn)) {
        if (ts.isBinaryExpression(node) && isWritten(node.left) && isMentioned(node.right))
          return true;
        if (ts.isIdentifier(node) && node.text === "arguments") return true;
        const { initializer: target, expression } = node as ts.ForOfStatement;
        const isLoop = node.kind === ForOfStatement && target.kind !== VariableDeclarationList;
        if (isLoop && isMentioned(expression)) return true;
        if (node.kind === TaggedTemplateExpression && isMentioned(node)) return true;
        if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) continue;
        if (!node.arguments?.some(isMentioned)) continue;
        const call = node as ts.CallExpression;
        const isGlobal = PRIMITIVE_GLOBAL.test(call.expression.getText()) && isBuiltIn(call);
        if (functionsOf(call).length === 0 && !isGlobal) return true;
        for (const fn of functionsOf(call)) reached.add(fn);
      }
    }
    return false;
  };
  let isStoring = memo(isStoredBy);
  const isReadOnly = memo((called: ts.Node): boolean => {
    const reached = new Set([called]);
    for (const item of reached) {
      const values = isFunction(item) ? returnsOf(item).filter((v) => v !== item.type) : [item];
      if (!values.every((value) => isPrimitive(value, reached))) return false;
    }
    return true;
  });
  const isComputed = (call: ts.Node): boolean => {
    const known = ts.isCallExpression(call) ? functionsOf(call) : [];
    return known.length > 0 && known.every((fn) => isReadOnly(fn) && !isStoring(fn));
  };
  const isHeld = (source: ts.Node): boolean => {
    if (source.kind === ts.SyntaxKind.HeritageClause || isComputed(source)) return false;
    if (ts.isPropertyAccessExpression(source) && source.name.text === "length") return false;
    let isFound = isHolding(source);
    source.forEachChild((child) => {
      isFound ||= isHeld(child);
    });
    return isFound;
  };
  const isGiven = (fn: ts.FunctionDeclaration, i: number): boolean => {
    const key = heldKey(fn.parameters[i]?.name);
    return nodesIn(fn).some((node) => {
      if (!ts.isBinaryExpression(node) || !isWritten(node.left))
        return held.has(key) && node === fn.parameters[i];
      return isHeld(node.right) && namesIn(nodesIn(node.left)).some((n) => heldKey(n) === key);
    });
  };
  const isPassedHeld = (node: ts.Node): boolean => {
    if (!ts.isCallExpression(node)) return isHeld(node);
    return isHeld(node.expression) || node.arguments.some(isHeld);
  };
  const isOnlyGivenLiterals = (fn: ts.Node, param: ts.ParameterDeclaration): boolean =>
    nodes
      .filter((node) => ts.isIdentifier(node) && node.text === lastName(fn))
      .every((node) => {
        if (node.parent === fn) return true;
        const callee = wrapping(ts.isPropertyAccessExpression(node.parent) ? node.parent : node);
        const { parent: call } = callee;
        if (!ts.isCallExpression(call) || call.expression !== callee) return false;
        const arg = call.arguments[(fn as ts.MethodDeclaration).parameters.indexOf(param)];
        const { properties } = (arg ? unwrapped(arg) : {}) as Partial<ts.ObjectLiteralExpression>;
        return properties?.every((property) => lastName(property) !== undefined) ?? false;
      });
  if (holder) hold(holder);
  for (let size = -1; size < held.size;) {
    size = held.size;
    isStoring = memo(isStoredBy);
    for (const [local, name] of renamed) {
      for (const key of held) {
        if (key === local || key?.startsWith(`${local}()`))
          held.add(name + key.slice(local.length));
      }
    }
    for (const node of nodes) {
      const { name, parameters } = node as Partial<ts.FunctionDeclaration>;
      const { parent } = wrapping(node);
      const called = `${lastName(node) ?? lastName(parent) ?? ""}()`;
      const isArgument = ts.isCallExpression(parent) && isPassedHeld(parent);
      const shift = Number(parameters?.[0]?.name.getText() === "this");
      parameters?.forEach(({ name: param, dotDotDotToken: rest }, i) => {
        const isPassed = (key: string | undefined): boolean => {
          if (!key?.startsWith(called) || key === called) return false;
          const at = Number(key.slice(called.length)) - i + shift;
          return at === 0 || (at > 0 && rest !== undefined);
        };
        const isAny = isArgument || held.has(called);
        if (!isAny && !rest && [...aliases].some(isPassed)) aliases.add(heldKey(param));
        if (isAny || [...held].some(isPassed)) hold(param);
      });
      const isShorthand = node.kind === ts.SyntaxKind.ShorthandPropertyAssignment;
      const isTaken = isShorthand
        ? isWritten(node.parent)
        : node.kind === ts.SyntaxKind.BindingElement;
      const param =
        isTaken && !isShorthand ? (node.parent.parent as ts.ParameterDeclaration) : null;
      const taker = param?.parent;
      const isPassed = taker && ts.isMethodDeclaration(taker) && isOnlyGivenLiterals(taker, param);
      const { propertyName } = node as ts.BindingElement;
      if (isTaken && !isPassed && held.has(lastName(node)) && !propertyName) hold(name!);
      if (ts.isClassDeclaration(node) || ts.isSourceFile(node) || !isPassedHeld(node)) continue;
      if (name && !ts.isPropertyAccessExpression(node)) hold(name);
      if (ts.isBinaryExpression(node) && isWritten(node.left)) hold(node.left);
      if (node.kind === ts.SyntaxKind.ForOfStatement) {
        const { expression, initializer } = node as ts.ForOfStatement;
        if (isHeld(expression)) hold(initializer);
      }
      if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) continue;
      const callee = node.expression as ts.PropertyAccessExpression;
      const args = [...(node.arguments ?? [])];
      const known = ts.isCallExpression(node) ? functionsOf(node) : [];
      args.forEach((arg, i) => {
        const name = unwrapped(arg);
        if (ts.isIdentifier(name) && args.some(isHeld) && known.some((fn) => isGiven(fn, i)))
          hold(name);
      });
      if (
        (known.length === 0 || known.some(isStoring)) &&
        lastName(callee.expression) &&
        args.some(isHeld)
      )
        hold(callee.expression);
      const names = [callee.expression, ...args].map(lastName);
      for (const name of names) if (name) held.add(`${name}()`);
      const method = lastName(callee);
      const passed = args.flatMap((arg, i) => (isHeld(arg) ? i : []));
      const isSpread = args.some((arg) => arg.kind === ts.SyntaxKind.SpreadElement);
      if (method && passed.length > 0 && !isSpread) {
        for (const i of passed) {
          held.add(`${method}()${i}`);
          const arg = unwrapped(args[i]);
          if (arg === list || (ts.isIdentifier(arg) && aliases.has(heldKey(arg))))
            aliases.add(`${method}()${i}`);
        }
      } else if (method) held.add(`${method}()`);
    }
  }
  return nodes.some((node) => {
    const mutated = isMutation(node) ? node.expression : mutatedArgument(node);
    return mutated !== undefined && isHeld(mutated);
  });
}

function constantDeclaration(
  references: readonly ts.Identifier[],
): { value: ts.Expression; uses: ts.Identifier[] } | undefined {
  const [bound, ...others] = references.filter(isBinding);
  const declaration = bound?.parent as ts.VariableDeclaration | undefined;
  if (others.length > 0 || declaration?.kind !== ts.SyntaxKind.VariableDeclaration)
    return undefined;
  if (!declaration.initializer) return undefined;
  if (!/^const\b/.test(declaration.parent.getText())) return undefined;
  const uses = references.filter((node) => !isBinding(node));
  return { value: unwrapped(declaration.initializer), uses };
}

function importedBinding(name: ts.Identifier, link: Link): ts.Identifier | undefined {
  const target = link(name);
  const names = target ? namesIn(declarationsOf(target).flatMap(nodesIn)) : [];
  return names.find((n) => isBinding(n) && n.text === target?.name);
}

function readConstant(name: ts.Identifier, link: Link | undefined): ts.Expression | undefined {
  if (isImported(name)) {
    const bound = link && importedBinding(name, link);
    return bound && readConstant(bound, link);
  }
  const { value, uses } = constantDeclaration(valueFlow(name.getSourceFile()).uses(name)) ?? {};
  if (!value || !uses || ts.isStringLiteralLikeNode(value)) return value;
  const lists = uses.filter(isListValue).length;
  const shared =
    lists > 1 ||
    (lists === 1 &&
      uses.length > 1 &&
      readSkipListWrites(name.getSourceFile()).some(({ mutated }) => mutated));
  return !shared && uses.every(isRead) ? value : undefined;
}

function linkedNodes(
  sourceFile: ts.SourceFile,
  link?: Link,
  renamed: [string, string][] = [],
): (node: ts.Node, withStatics?: boolean) => readonly ts.Node[] {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).flatMap(nodesIn);
  const imported = new Set(namesIn(imports).map(({ text }) => text));
  const isShared = (name: ts.Identifier): boolean =>
    /^[^A-Z]/.test(name.text) &&
    imported.has(name.text) &&
    !(ts.isCallExpression(name.parent) && name.parent.expression === name);
  const statements = sourceFile.statements.map((statement) => {
    const nodes = nodesIn(statement);
    const declared = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.flatMap(({ name }) => namesIn(nodesIn(name)))
      : [(statement as Partial<ts.FunctionDeclaration>).name];
    const names = new Set(namesIn(nodes).map(({ text }) => text));
    declared.push(...namesIn(nodes).filter(isShared));
    return { statement, nodes, names, declared: declared.flatMap((name) => name?.text ?? []) };
  });
  return (node, withStatics = false) => {
    const linked = new Set(
      statements.filter(({ statement: { pos, end } }) => pos <= node.pos && node.end <= end),
    );
    for (const from of linked) {
      for (const to of statements) {
        const isLinked =
          from.declared.some((name) => to.names.has(name)) ||
          to.declared.some((name) => from.names.has(name));
        if (isLinked && !ts.isImportDeclaration(to.statement)) linked.add(to);
      }
    }
    const local = [...linked].flatMap(({ nodes }) => nodes);
    if (!link) return local;
    return [...new Set([...local, ...importedNodes(node, link, renamed, withStatics)])];
  };
}

function isConstructed(type: ts.Node): boolean {
  let { parent } = type;
  const isParent = (kinds: RegExp): boolean => kinds.test(ts.SyntaxKind[parent.kind]);
  while (isParent(/^(Union|Intersection|Parenthesized)Type$/)) parent = parent.parent;
  return isParent(/^(TypeReference|ConstructorType|ConstructSignature)$/);
}

function isUnknown(node: ts.Node): boolean {
  const { parameters } = node as Partial<ts.FunctionDeclaration>;
  const isTry = node.kind === ts.SyntaxKind.TryStatement;
  if (parameters || isTry || lastName(node) === "arguments") return true;
  if (node.kind !== ts.SyntaxKind.ThisKeyword || enclosingMember(node)) return false;
  return !isAccess(node.parent) || isSkipList(node.parent);
}

function isClassName(receiver: ts.Node, flow: ReturnType<typeof valueFlow>): boolean {
  const { ThisKeyword, SuperKeyword } = ts.SyntaxKind;
  if (receiver.kind === SuperKeyword) return true;
  if (receiver.kind === ThisKeyword) return enclosingMember(receiver) !== undefined;
  let root = receiver;
  while (ts.isPropertyAccessExpression(root)) root = root.expression;
  const isClass = /^[A-Z]/.test(lastName(receiver) ?? "");
  return ts.isIdentifier(root) && !flow.isVariable(root) && isClass;
}

function readAssignedList(
  sources: readonly ts.Expression[],
  mentionsList: (source: ts.Node) => boolean,
): { value?: ts.Expression } | undefined {
  const properties = sources.flatMap((source) => {
    const literal = unwrapped(source);
    return ts.isObjectLiteralExpression(literal) ? [...literal.properties] : [undefined];
  }) as (ts.PropertyAssignment | undefined)[];
  const at = properties.map((property) => isSkipListName(property?.name)).lastIndexOf(true);
  const list = properties[at];
  const isKnown = properties.slice(at + 1).every((property) => lastName(property) !== undefined);
  if (isKnown)
    return list && { value: ts.isPropertyAssignment(list) ? list.initializer : undefined };
  return list || sources.some(mentionsList) ? {} : undefined;
}

function readDefinedList(
  call: ts.CallExpression,
  mentionsList: (source: ts.Node) => boolean,
): { value?: ts.Expression } | undefined {
  const [, key, value, receiver] = call.arguments;
  const callee = call.expression.getText();
  if (callee === "Object.defineProperties" && key) {
    const list = readAssignedList([key], mentionsList);
    return list && { value: propertyValue(list.value, "value") };
  }
  if (!key || literalText(key) !== SKIP_LIST) return undefined;
  if (callee === "Reflect.set") return { value: receiver ? undefined : value };
  if (!/^(Object|Reflect)\.defineProperty$/.test(callee)) return undefined;
  return { value: propertyValue(value, "value") };
}

function takenAs(id: ts.Identifier): ts.Identifier {
  const bound = holderOf(id) || isMemberName(id) ? undefined : bindingOf(id);
  const { propertyName = bound } = (bound?.parent ?? {}) as Partial<ts.BindingElement>;
  const taken = propertyName as ts.Identifier | undefined;
  return taken && isImported(taken) ? taken : id;
}

function isValue(id: ts.Identifier): boolean {
  if (id.parent.kind === ts.SyntaxKind.BindingElement) return false;
  if (isBinding(id) || (isMemberName(id) && !isImported(id))) return false;
  const used = wrapping(holderOf(id) ? id.parent : id).parent;
  if (/^(Import|Export)/.test(ts.SyntaxKind[used.kind])) return false;
  return (
    !ts.isCallExpression(used) || unwrapped(used.expression) !== (holderOf(id) ? id.parent : id)
  );
}

function reaches(
  from: ts.Node,
  name: string | undefined,
  nodes: readonly ts.Node[],
  link: Link | undefined,
): boolean {
  const targetOf = (used: ts.Identifier): string => {
    const id = takenAs(used);
    return (isImported(id) && link?.(id)?.name) || id.text;
  };
  const names = nodes.filter(ts.isIdentifier);
  if (names.some((id) => targetOf(id) === name && isValue(id))) return true;
  const reached = new Set([from]);
  for (const node of reached) {
    for (const used of nodesIn(node).filter(ts.isIdentifier)) {
      if (isBinding(used)) continue;
      const target = targetOf(used);
      if (target === name) return true;
      for (const other of nodes) if (isDeclaring(other, target)) reached.add(other);
    }
  }
  return false;
}

function isDeclaring(node: ts.Node, name: string): boolean {
  return /^(Function|Method|Variable|Class|Property)(Decl|Assign)/.test(ts.SyntaxKind[node.kind])
    ? lastName(node) === name
    : ts.isBinaryExpression(node) && isWritten(node.left) && lastName(node.left) === name;
}

function assignedNames(root: ts.Node): (string | undefined)[] {
  const targets = nodesIn(root).flatMap((node) => {
    if (ts.isBinaryExpression(node)) return isWritten(node.left) ? nodesIn(node.left) : [];
    const isLoop = /^For(Of|In)/.test(ts.SyntaxKind[node.kind]);
    return isLoop ? nodesIn((node as ts.ForOfStatement).initializer) : [];
  });
  return targets.filter(({ parent }) => !isAccess(parent)).map(lastName);
}

function otherArguments(
  receiver: ts.Node,
  nodes: readonly ts.Node[],
  link: Link | undefined,
): Set<ts.Node> {
  const others = new Set<ts.Node>();
  const parameter = ts.isIdentifier(receiver) ? bindingOf(receiver)?.parent : undefined;
  if (parameter?.kind !== ts.SyntaxKind.Parameter) return others;
  const fn = parameter.parent as ts.FunctionExpression;
  const { SpreadElement } = ts.SyntaxKind;
  const name = lastName(fn) ?? lastName(wrapping(fn).parent);
  if (reaches(fn, name, nodes, link)) return others;
  const defaults = namesIn(fn.parameters.flatMap(({ initializer: i }) => (i ? nodesIn(i) : [])));
  const isReassigned = assignedNames(fn).includes(receiver.getText());
  if ((parameter as ts.ParameterDeclaration).dotDotDotToken || isReassigned) return others;
  const parameters = fn.parameters.filter(({ name }) => name.getText() !== "this");
  const index = parameters.indexOf(parameter as ts.ParameterDeclaration);
  for (const call of nodes.filter(ts.isCallExpression)) {
    const callee = unwrapped(call.expression);
    const used = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
    if (!ts.isIdentifier(used) || (used !== callee && !isImported(used))) continue;
    const id = takenAs(used);
    const local = { sourceFile: id.getSourceFile(), name: id.text };
    const target = isImported(id) ? link?.(id) : local;
    if (target?.sourceFile !== fn.getSourceFile() || target.name !== name) continue;
    const spread = call.arguments.findIndex(({ kind }) => kind === SpreadElement);
    const passed = spread === -1 ? call.arguments : call.arguments.slice(0, spread);
    for (const [i, arg] of passed.entries()) {
      const own = new Set(parameters[i] && namesIn(nodesIn(parameters[i].name)).map(lastName));
      if (i === index || defaults.some(({ text }) => own.has(text))) continue;
      for (const node of nodesIn(arg)) others.add(node);
    }
  }
  return others;
}

/** @noRailsEquivalent PERMANENT */
export interface SkipListWrite {
  receiver: ts.Node;
  mutated: boolean;
  statement?: ts.Node;
  value?: ts.Expression;
}

/** @noRailsEquivalent PERMANENT */
export function readSkipListWrites(sourceFile: ts.SourceFile, link?: Link): SkipListWrite[] {
  return withLink(link, () => skipListWritesIn(sourceFile, link));
}

function skipListWritesIn(sourceFile: ts.SourceFile, link: Link | undefined): SkipListWrite[] {
  const writes: SkipListWrite[] = [];
  const renamed: [string, string][] = [];
  const linkedIn = bySource((file) => linkedNodes(file, link, renamed));
  const linkedTo = linkedIn(sourceFile);
  const flow = valueFlow(sourceFile);
  const seenIn = bySource(() => [false, true].map(() => new Map<unknown, Set<string>>()));
  const passed = new Set<string>();
  const crosses = (node: ts.Node, withStatics = false): boolean =>
    link !== undefined && importedNodes(node, link, [], withStatics).length > 0;
  const isChanged = (node: ts.Node, holder?: ts.Node): boolean =>
    crosses(node, true)
      ? isChangedLater(node, linkedTo(node, true), renamed, holder)
      : flow.isChangedLater(node, holder);
  const isReadOnly = (node: ts.Node): boolean => {
    const { parent } = node;
    return isSkipList(parent) && !isWritten(parent) && isRead(parent);
  };
  const add = (
    expression: ts.Expression,
    { mutated, statement, value }: Omit<SkipListWrite, "receiver">,
  ): void => {
    const receiver = unwrapped(expression);
    const file = receiver.getSourceFile();
    const flow = valueFlow(file);
    writes.push({ receiver, mutated, statement, value });
    if (isClassName(receiver, flow)) return;
    const isLinked = crosses(expression);
    const seen = isLinked ? undefined : seenIn(file)[+mutated];
    const { nodes, classes } = flow.reaching(expression, false, seen);
    const names = link ? [receiver, ...nodes].filter(ts.isIdentifier) : [];
    for (const bound of new Set(names.map(bindingOf))) {
      const id = bound && `${file.fileName}:${bound.pos} ${mutated}`;
      if (!id || passed.has(id) || !passed.add(id)) continue;
      for (const arg of argumentsTo(bound, link!)) add(arg, { mutated });
    }
    if (!isLinked && !classes.some(({ node }) => isUnknown(node))) {
      for (const { node, instance } of classes) {
        if (node === receiver || instance || isReadOnly(node)) continue;
        writes.push({ receiver: node, mutated, value });
      }
      return;
    }
    const ids = new Set<string>();
    const linked = linkedIn(file)(expression);
    const others = otherArguments(receiver, linked, link);
    for (const node of linked) {
      if (others.has(node)) continue;
      const isThis = node.kind === ts.SyntaxKind.ThisKeyword;
      if (!isThis && !ts.isPropertyAccessExpression(node) && !ts.isIdentifier(node)) continue;
      if (node === receiver || isMemberName(node) || isReadOnly(node)) continue;
      if (node.parent.kind === ts.SyntaxKind.TypeReference && !isConstructed(node.parent)) continue;
      const text = node.getText();
      const id = `${node.getSourceFile().fileName}#${text}`;
      const isLoaded =
        ts.isPropertyAccessExpression(node) && isImported(node.name as ts.Identifier);
      if ((!isLoaded && !/^[\w$.]+$/.test(text)) || (!isThis && ids.has(id))) continue;
      ids.add(id);
      writes.push({ receiver: node, mutated, value });
    }
  };
  const mentionsList = (target: ts.Expression, source: ts.Node): boolean =>
    link?.declares(source as ts.Expression, SKIP_LIST, unwrapped(target)) === true ||
    (crosses(source) ? linkedTo(source) : [...flow.reaching(source, true).nodes]).some((node) =>
      isSkipList(node)
        ? !isClassName(node.expression, flow)
        : !ts.isPropertyDeclaration(node) &&
          isSkipListName((node as Partial<ts.PropertyAssignment>).name),
    );
  const visit = (node: ts.Node): void => {
    node.forEachChild(visit);
    if (ts.isCallExpression(node)) {
      const [target, ...sources] = node.arguments;
      if (!target) return;
      const mentions = (source: ts.Node): boolean => mentionsList(target, source);
      const list =
        node.expression.getText() === "Object.assign"
          ? readAssignedList(sources, mentions)
          : readDefinedList(node, mentions);
      if (list) add(target, { mutated: false, statement: node.parent, value: list.value });
      return;
    }
    if (
      node.kind === ts.SyntaxKind.BindingElement ||
      (ts.isObjectLiteralExpression(node.parent ?? node) && isWritten(node.parent))
    ) {
      const { name, propertyName, initializer } = node as ts.BindingElement;
      const holder = node.kind === ts.SyntaxKind.BindingElement ? name : (initializer ?? name);
      const taken = isSkipListName(propertyName ?? name) && isChanged(node, holder);
      if (taken) add(node as ts.Expression, { mutated: true });
      return;
    }
    if (!isSkipList(node)) return;
    let target: ts.Node = node;
    while (
      isWrapped(target.parent) ||
      (isAccess(target.parent) && target.parent.expression === target)
    ) {
      target = target.parent;
    }
    const write = target.parent;
    const assigned =
      ts.isBinaryExpression(write) &&
      write.left === target &&
      ASSIGNMENT.test(write.operatorToken.getText());
    const access = unwrapped(target as ts.Expression);
    const called = ts.isCallExpression(write) && write.expression === target && isMutation(access);
    const kept = isRead(node) ? isListValue(node) : isChanged(node);
    if (!assigned && !called && !kept) return;
    const value =
      assigned && target === node && write.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ? write.right
        : undefined;
    const mutated = !assigned || target !== wrapping(node);
    add(node.expression, { mutated, statement: write.parent, value });
  };
  visit(sourceFile);
  return writes;
}

/** @noRailsEquivalent PERMANENT */
export const WRITES_SKIP_LIST = new RegExp(
  `${SKIP_LIST}|\\b(Object\\.(assign|define)|Reflect\\.(set|define))|\\[[^[\\],"'\`]+\\]`,
);

/** @noRailsEquivalent PERMANENT */
export function writtenIn(sourceFile: ts.SourceFile): (receiver: ts.Node) => boolean {
  let written: Set<number> | undefined;
  return (receiver) => {
    if (receiver.getSourceFile() !== sourceFile) return false;
    written ??= new Set(readSkipListWrites(sourceFile).map(({ receiver: { pos } }) => pos));
    return written.has(receiver.pos);
  };
}

function constantKey(sourceFile: ts.SourceFile, name: string): string {
  return `${sourceFile.fileName}#${name}`;
}

/** @noRailsEquivalent PERMANENT */
export function readChangedConstants(constants: ReadonlySet<string>, link: Link): string[] {
  const isChanged = (key: string): boolean => {
    const hash = key.lastIndexOf("#");
    const declared = link.sources.find(({ fileName }) => fileName === key.slice(0, hash));
    if (!declared) return false;
    const target = { sourceFile: declared.sourceFile, name: key.slice(hash + 1) };
    return usersOf(target, link).some((name) => {
      const sourceFile = name.getSourceFile();
      const node = holderOf(name) ? name.parent : name;
      const { name: holder } = node as Partial<ts.BindingElement>;
      const isTaken = node.kind === ts.SyntaxKind.BindingElement;
      if (isListValue(node))
        return readSkipListWrites(sourceFile, link).some(({ mutated }) => mutated);
      const renamed: [string, string][] = [];
      const linked = linkedNodes(sourceFile, link, renamed)(node, true);
      return !isRead(node) && isChangedLater(node, linked, renamed, isTaken ? holder : undefined);
    });
  };
  return withLink(link, () => [...constants].filter(isChanged));
}

function readSkipAssignments(
  sourceFile: ts.SourceFile,
  out: readonly ClassInfo[],
  link: Link | undefined,
): void {
  const deferred = new Set<ClassInfo>();
  const include = (info: ClassInfo, before = Infinity): void => {
    for (const { at, value, receiver } of info.includedLists.filter(({ at }) => at <= before)) {
      if (!deferred.has(info))
        info.skipTimeZoneConversionForAttributes = value
          ? readSkippedAttributes(value, info, link, receiver)
          : dynamicSkippedAttributes();
      info.includedLists = info.includedLists.filter((list) => list.at !== at);
    }
  };
  if (!sourceFile.text.includes(SKIP_LIST)) return out.forEach((info) => include(info));
  for (const { receiver, mutated, statement, value } of readSkipListWrites(sourceFile)) {
    const info = receiverClassInfo(out, receiver);
    if (!info) continue;
    if (link && isIncludedList(value, constantKey(sourceFile, info.name), link)) continue;
    include(info, receiver.pos);
    if (mutated) {
      const own = info.skipTimeZoneConversionForAttributes;
      const inherited = receiver.kind === ts.SyntaxKind.SuperKeyword;
      if (inherited || !own) info.mutatesInheritedList = true;
      if (inherited && own) continue;
    }
    let scope = statement;
    while (scope && !(scope as Partial<ts.FunctionDeclaration>).parameters) scope = scope.parent;
    if (scope || !statement) deferred.add(info);
    const block = statement?.parent;
    const unconditional =
      statement !== undefined &&
      block !== undefined &&
      ts.isExpressionStatement(statement) &&
      (ts.isSourceFile(block) ||
        (ts.isClassStaticBlockDeclaration(block.parent) && block.parent.parent === info.classDecl));
    info.skipTimeZoneConversionForAttributes =
      value && unconditional && !deferred.has(info)
        ? readSkippedAttributes(value, info, link)
        : dynamicSkippedAttributes();
  }
  for (const info of out) include(info);
}

function receiverClassInfo(out: readonly ClassInfo[], receiver: ts.Node): ClassInfo | undefined {
  if (ts.isIdentifier(receiver)) return resolveLexicalClassInfo(out, receiver, receiver.text);
  if (receiver.kind !== ts.SyntaxKind.ThisKeyword && receiver.kind !== ts.SyntaxKind.SuperKeyword) {
    return undefined;
  }
  const cls = staticClass(receiver);
  return cls && out.find((info) => info.classDecl === cls);
}

function enclosingMember(receiver: ts.Node): ts.Node | undefined {
  let member = receiver;
  while (!ts.isClassDeclaration(member.parent)) {
    member = member.parent;
    if (
      ts.isSourceFile(member) ||
      ts.isFunctionDeclaration(member) ||
      ts.isFunctionExpression(member)
    ) {
      return undefined;
    }
  }
  return member;
}

/** @noRailsEquivalent PERMANENT */
export function staticClass(receiver: ts.Node): ts.ClassDeclaration | undefined {
  const member = enclosingMember(receiver);
  if (!member) return undefined;
  const isStatic =
    ts.isClassStaticBlockDeclaration(member) ||
    (member as Partial<ts.NamedMemberBase>).modifiers?.some(
      (m) => m.kind === ts.SyntaxKind.StaticKeyword,
    );
  return isStatic ? (member.parent as ts.ClassDeclaration) : undefined;
}

function readSkippedAttributes(
  value: ts.Expression,
  info: ClassInfo,
  link: Link | undefined,
  self = "this",
): SkippedAttributes {
  const out: SkippedAttributes = { names: [], ancestors: [], dynamic: false };
  const [parent] =
    info.classDecl.heritageClauses?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)
      ?.types ?? [];
  const superclass =
    parent && ts.isExpressionWithTypeArguments(parent) ? parent.expression.getText() : undefined;
  const constants = new Set<string>();
  const readValue = (
    value: ts.Expression,
    read: (value: ts.Expression) => void,
    isShared = false,
  ): void => {
    const el = unwrapped(value);
    const member = ts.isPropertyAccessExpression(el) ? el.name : el;
    const isLinked = ts.isIdentifier(member) && isImported(member) && link?.(member);
    const name = isLinked ? member : el;
    if (!ts.isIdentifier(name)) return read(el);
    const id = constantKey(name.getSourceFile(), name.text);
    const constant = constants.has(id) ? undefined : readConstant(name, link);
    if (!constant) {
      out.dynamic = true;
      return;
    }
    const { parent } = wrapping(constant);
    const key = constantKey(parent.getSourceFile(), lastName(parent)!);
    (out.constants ??= []).push(key);
    if (isShared) (out.shares ??= []).push(key);
    constants.add(id);
    readValue(constant, read, isShared);
    constants.delete(id);
  };
  const readElement = (el: ts.Expression): void => {
    if (ts.isStringLiteralLikeNode(el)) out.names.push(el.text);
    else if (el.kind === ts.SyntaxKind.SpreadElement)
      readValue((el as ts.SpreadElement).expression, readList);
    else out.dynamic = true;
  };
  const readArgument = (arg: ts.Expression): void => {
    if (ts.isStringLiteralLikeNode(arg)) out.names.push(arg.text);
    else readList(arg);
  };
  const readList = (list: ts.Expression): void => {
    if (ts.isArrayLiteralExpression(list)) {
      for (const el of list.elements) readValue(el, readElement);
      return;
    }
    if (
      ts.isCallExpression(list) &&
      ts.isPropertyAccessExpression(list.expression) &&
      list.expression.name.text === "concat"
    ) {
      readValue(list.expression.expression, readList);
      for (const arg of list.arguments) readValue(arg, readArgument);
      return;
    }
    if (!isSkipList(list)) {
      out.dynamic = true;
      return;
    }
    const receiver = unwrapped(list.expression);
    const own = info.skipTimeZoneConversionForAttributes;
    const isSelf = [self, info.name].includes(receiver.getText());
    if (isSelf && own) {
      out.names.push(...own.names);
      out.ancestors.push(...own.ancestors);
      if (own.constants) (out.constants ??= []).push(...own.constants);
      out.dynamic ||= own.dynamic || constants.size > 0;
    } else if (
      isSelf ||
      receiver.kind === ts.SyntaxKind.SuperKeyword ||
      receiver.getText() === superclass
    ) {
      out.ancestors.push(SUPERCLASS);
    } else out.ancestors.push(receiver.getText());
  };
  readValue(value, readList, true);
  return out;
}

function parseSkipColumns(cls: ts.ClassDeclaration, sf: ts.SourceFile): Set<string> {
  const out = new Set<string>();
  const ranges = ts.getLeadingCommentRanges(sf.text, cls.pos) ?? [];
  for (const r of ranges) {
    const text = sf.text.slice(r.pos, r.end);
    const m = /@trails-typegen\s+skip-columns:\s*([^\n*]+)/.exec(text);
    if (m && m[1]) {
      for (const col of m[1].split(",")) {
        const trimmed = col.trim();
        if (trimmed) out.add(trimmed);
      }
    }
  }
  return out;
}

function recordExistingMember(m: ts.ClassElement, info: ClassInfo): void {
  const member = m as Partial<ts.NamedMemberBase>;
  let name: string | undefined;
  if (member.name) {
    if (ts.isIdentifier(member.name)) name = member.name.text;
    else if (ts.isStringLiteralLikeNode(member.name)) name = member.name.text;
  }
  if (!name) return;
  const modifiers = member.modifiers;
  const isStatic = modifiers?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword) ?? false;
  if (isStatic) info.existingStaticMembers.add(name);
  else info.existingMembers.add(name);
  if (isStatic && (!ts.isPropertyDeclaration(m) || m.initializer))
    info.definedStaticMembers.add(name);
  const isPublic = !modifiers?.some(
    (mod) =>
      mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword,
  );
  if (isStatic && isPublic && ts.isMethodDeclaration(m)) {
    info.classMethods.set(name, [...(info.classMethods.get(name) ?? []), m]);
  }

  if (!ts.isPropertyDeclaration(m)) return;
  if (isStatic && m.initializer) readStaticValue(name, m.initializer, info);
  if (!isStatic && m.type) info.existingMemberTypes.set(name, m.type.getText());
}

function readSerializeCall(call: ts.CallExpression): SerializeCall | null {
  const [nameArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  return { kind: "serialize", name: nameArg.text };
}

type TypeText = (type: ts.Node) => string;

/** @noRailsEquivalent PERMANENT */
export function readCall(
  node: ts.Node,
  receiver = "this",
  typeText: TypeText = (type) => type.getText(),
): RuntimeCall | null {
  const call = ts.isExpressionStatement(node) ? node.expression : node;
  if (!ts.isCallExpression(call)) return null;
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee)) return null;
  const method = callee.name.text;
  if (method === "stateMachine" && isExtendOf(callee.expression, receiver)) {
    return readStateMachineCall(call, false);
  }
  if (unwrapped(callee.expression).getText() !== receiver) return null;

  switch (method) {
    case "attribute":
      return readAttributeCall(call);
    case "hasMany":
    case "hasAndBelongsToMany":
    case "belongsTo":
    case "hasOne":
      return readAssociationCall(method, call);
    case "hasOneAttached":
    case "hasManyAttached":
      return readAttachedCall(method, call);
    case "hasRichText":
      return readRichTextCall(call);
    case "hasSecurePassword":
      return readSecurePasswordCall(call);
    case "hasSecureToken":
      return readSecureTokenCall(call);
    case "store":
      return readStoreCall(call);
    case "storeAccessor":
      return readStoreAccessorCall(call);
    case "delegatedType":
      return readDelegatedTypeCall(call);
    case "acceptsNestedAttributesFor":
      return readNestedAttributesCall(call);
    case "scope":
      return readScopeCall(call, typeText);
    case "enum":
      return readEnumCall(call);
    case "aliasAttribute":
      return readAliasAttributeCall(call);
    case "serialize":
      return readSerializeCall(call);
    case "stateMachine":
      return readStateMachineCall(call, true);
    case "aasm":
      return readAasmCall(call);
    default:
      return null;
  }
}

function readAttributeCall(call: ts.CallExpression): AttributeCall | null {
  const [nameArg, typeArg, optsArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  if (!typeArg || !ts.isStringLiteralLikeNode(typeArg)) return null;
  return {
    kind: "attribute",
    name: nameArg.text,
    trailsType: typeArg.text,
    options: readRecordLiteral(optsArg),
  };
}

function readAliasAttributeCall(call: ts.CallExpression): AliasAttributeCall | null {
  const [newArg, oldArg] = call.arguments;
  if (!newArg || !ts.isStringLiteralLikeNode(newArg)) return null;
  if (!oldArg || !ts.isStringLiteralLikeNode(oldArg)) return null;
  return { kind: "aliasAttribute", name: newArg.text, target: oldArg.text };
}

function readAssociationCall(
  kind: AssociationKind,
  call: ts.CallExpression,
): AssociationCall | null {
  const [nameArg, optsArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  return {
    kind,
    name: nameArg.text,
    options: readRecordLiteral(optsArg),
  };
}

function readAttachedCall(
  kind: AttachedCall["kind"],
  call: ts.CallExpression,
): AttachedCall | null {
  const [nameArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  return { kind, name: nameArg.text };
}

function readRichTextCall(call: ts.CallExpression): RichTextCall | null {
  const [nameArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  return { kind: "hasRichText", name: nameArg.text };
}

function readAttributeName(arg: ts.Expression | undefined, byDefault: string): string | null {
  if (!arg || isUndefined(arg)) return byDefault;
  return ts.isStringLiteralLikeNode(arg) ? arg.text : null;
}

function readSecurePasswordCall(call: ts.CallExpression): SecurePasswordCall | null {
  const [nameArg, optsArg] = call.arguments;
  const attribute = readAttributeName(nameArg, "password");
  if (attribute === null) return null;
  return { kind: "hasSecurePassword", attribute, resetToken: readResetToken(optsArg) };
}

function readResetToken(options: ts.Expression | undefined): SecurePasswordCall["resetToken"] {
  if (!options || isUndefined(options)) return "byDefault";
  if (!ts.isObjectLiteralExpression(options)) return null;
  if (!options.properties.every((p) => ts.isPropertyAssignment(p))) return null;
  const option = propertyValue(options, "resetToken");
  if (!option || option.kind === ts.SyntaxKind.TrueKeyword) return "byDefault";
  return ts.isObjectLiteralExpression(option) ? "withOptions" : null;
}

function readSecureTokenCall(call: ts.CallExpression): SecureTokenCall | null {
  const attribute = readAttributeName(call.arguments[0], "token");
  return attribute === null ? null : { kind: "hasSecureToken", attribute };
}

function readStringLiterals(args: readonly ts.Expression[]): string[] {
  return args.flatMap((arg) => {
    if (ts.isStringLiteralLikeNode(arg)) return [arg.text];
    return ts.isArrayLiteralExpression(arg) ? readStringLiterals([...arg.elements]) : [];
  });
}

function readAccessors(
  storeArg: ts.Expression | undefined,
  keys: readonly ts.Expression[],
  options: ts.Expression | undefined,
): StoreAccessorCall | null {
  if (!storeArg || !ts.isStringLiteralLikeNode(storeArg)) return null;
  const affix = (key: string, wrap: (name: string) => string): string | null => {
    const value = propertyValue(options, key);
    if (value?.kind === ts.SyntaxKind.TrueKeyword) return wrap(storeArg.text);
    const name = readNameOption(options, key);
    if (name === false) return null;
    return name == null ? "" : wrap(name);
  };
  const prefix = affix("prefix", (name) => `${name}_`);
  const suffix = affix("suffix", (name) => `_${name}`);
  if (prefix === null || suffix === null) return null;
  const accessors = readStringLiterals(keys).map((key) => `${prefix}${key}${suffix}`);
  return { kind: "storeAccessor", accessors };
}

function readStoreAccessorCall(call: ts.CallExpression): StoreAccessorCall | null {
  const [storeArg, ...rest] = call.arguments;
  const last = rest.at(-1);
  const options = last && ts.isObjectLiteralExpression(last) ? rest.pop() : undefined;
  return readAccessors(storeArg, rest, options);
}

function readStoreCall(call: ts.CallExpression): StoreAccessorCall | null {
  const [storeArg, options] = call.arguments;
  const accessors = propertyValue(options, "accessors");
  return accessors ? readAccessors(storeArg, [accessors], options) : null;
}

function readDelegatedTypeCall(call: ts.CallExpression): DelegatedTypeCall | null {
  const [roleArg, optsArg] = call.arguments;
  if (!roleArg || !ts.isStringLiteralLikeNode(roleArg)) return null;
  const types = propertyValue(optsArg, "types");
  const primaryKey = readNameOption(optsArg, "primaryKey");
  return {
    kind: "delegatedType",
    name: roleArg.text,
    types: types ? readStringLiterals([types]) : [],
    primaryKey: primaryKey === false ? null : (primaryKey ?? "id"),
  };
}

function readNestedAttributesCall(call: ts.CallExpression): NestedAttributesCall {
  return { kind: "acceptsNestedAttributesFor", names: readStringLiterals([...call.arguments]) };
}

function readScopeCall(call: ts.CallExpression, typeText: TypeText): ScopeCall | null {
  const [nameArg, fnArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  if (!fnArg) return { kind: "scope", name: nameArg.text, paramsAfterThis: [] };
  if (!ts.isArrowFunction(fnArg) && !ts.isFunctionExpression(fnArg)) {
    return { kind: "scope", name: nameArg.text, paramsAfterThis: [] };
  }
  const { parameters: params, typeParameters } = fnArg;
  const types = typeParameters?.map((p) => typeText(p).replace(/^unknown$/, p.name.text));
  const annotated = fnArg.type && typeText(fnArg.type);
  const type = isKnown(annotated) ? annotated : undefined;
  const returns = type ? [{ type }] : readScopeReturns(fnArg, typeText);
  const isAsync = !fnArg.asteriskToken && !type && /^async\b/.test(fnArg.getText());
  const rest = params.length > 0 && params[0].name.getText() === "this" ? params.slice(1) : params;
  return {
    kind: "scope",
    name: nameArg.text,
    paramsAfterThis: rest.map((p) => renderScopeParam(p, typeText)),
    ...(types && { typeParameters: types }),
    ...((isAsync || returns.some(({ type }) => type)) && { returns }),
    ...(isAsync && { isAsync }),
  };
}

function readScopeReturns(fn: FunctionLiteral, typeText: TypeText): ScopeReturn[] {
  const kinds = ts.SyntaxKind;
  const reading = new Set<ts.Node>();
  const typesRead = [
    new Map<ts.Node, string | undefined>(),
    new Map<ts.Node, string | undefined>(),
  ];
  const known = (type: ts.Node): string | undefined =>
    isKnown(typeText(type)) ? typeText(type) : undefined;
  const wrap = (generic: string, type: string | undefined): string | undefined =>
    type && `${generic}<${type}>`;
  const typeOfName = (name: ts.Identifier, isThrough: boolean): string | undefined => {
    if (isUndefined(name)) return "undefined";
    const binding = bindingOf(name);
    if (!binding || ts.isSourceFile(scopeOf(binding))) return known(name)?.replace(/^/, "typeof ");
    const declaration = binding.parent as ts.ParameterDeclaration & ts.VariableDeclaration;
    const { kind, type, questionToken } = declaration;
    if (ts.isFunctionDeclaration(declaration)) return typeOfFunction(declaration);
    if (kind !== kinds.Parameter && kind !== kinds.VariableDeclaration) return undefined;
    const text = type && known(type);
    if (type) return text && questionToken ? `(${text} | undefined)` : text;
    return combined(readConst(name) ?? [{}], isThrough);
  };
  const readConst = (name: ts.Identifier): ScopeReturn[] | undefined => {
    const binding = bindingOf(name);
    const { kind, type, initializer } = (binding?.parent ?? {}) as Partial<ts.VariableDeclaration>;
    if (kind !== kinds.VariableDeclaration || ts.isSourceFile(scopeOf(binding!)) || type)
      return undefined;
    if (!initializer || reading.has(initializer)) return undefined;
    if (!/^const\b/.test(binding!.parent.parent.getText())) return undefined;
    reading.add(initializer);
    const returns = read(initializer);
    reading.delete(initializer);
    return returns;
  };
  const combined = (returns: ScopeReturn[], isThrough: boolean): string | undefined => {
    const types = returns.map(({ type, through }) => (isThrough ? (through ?? type) : type));
    if (types.length === 1) return types[0];
    return types.every((type) => type) ? `(${types.join(" | ")})` : undefined;
  };
  const typeOfBinary = (node: ts.BinaryExpression, isThrough: boolean): string | undefined => {
    const operator = node.operatorToken.getText();
    if (/^(&&|\|\||\?\?)$/.test(operator)) return combined(read(node), isThrough);
    if (/^([<>]=?|[=!]==?|in|instanceof)$/.test(operator)) return "boolean";
    const types = [typeOf(node.left), typeOf(node.right, isThrough)];
    if (/^[,=]$/.test(operator)) return types[1];
    if (operator === "+" && types.some((type) => type !== "number"))
      return types.includes("string") ? "string" : sum(types);
    if (!/^([-+/%&|^]|\*\*?|<<|>>>?)$/.test(operator)) return undefined;
    return types.includes("number") ? "number" : numeric(types[0] ?? types[1]);
  };
  const sum = ([left = "unknown", right = "unknown"]: (string | undefined)[]): string =>
    `([${left}, ${right}] extends [infer __A, infer __B] ? true extends (unknown extends __A ? false : [__A] extends [string] ? true : false) | (unknown extends __B ? false : [__B] extends [string] ? true : false) ? string : unknown extends __A | __B ? string | number | bigint : [__A, __B] extends [number, number] ? number : [__A, __B] extends [bigint, bigint] ? bigint : string | number | bigint : never)`;
  const numeric = (type = "unknown"): string =>
    type === "number"
      ? type
      : `(NonNullable<${type}> extends infer __T ? __T extends number ? number : __T extends bigint ? bigint : number | bigint : never)`;
  const typeOfFunction = (node: ts.FunctionDeclaration | FunctionLiteral): string | undefined => {
    const type = node.type && !node.typeParameters ? known(node.type) : undefined;
    return type && `(() => ${type})`;
  };
  const member = (holder: string, name: ts.Identifier, type: string): string =>
    `(${holder} extends { ${JSON.stringify(name.text)}: ${type} } ? __R : unknown)`;
  const isEarlierOverload = (name: string, args: readonly ts.Expression[]): boolean => {
    if (/^(first|last|take)$/.test(name)) return args.length === 0;
    const [arg] = args;
    if (args.length !== 1 || name === "select") return !!arg && isFunctionLiteral(arg);
    return name === "find" && (ts.isStringLiteralLikeNode(arg) || ts.isNumericLiteral(arg));
  };
  const typeOf = (node: ts.Expression, isThrough = false): string | undefined => {
    const types = typesRead[+isThrough];
    if (!types.has(node)) types.set(node, readType(node, isThrough));
    return types.get(node);
  };
  const readType = (node: ts.Expression, isThrough: boolean): string | undefined => {
    if (node.kind === kinds.ThisKeyword) return SCOPE_RELATION;
    if (ts.isIdentifier(node)) return typeOfName(node, isThrough);
    if (isFunctionLiteral(node)) return typeOfFunction(node);
    if (ts.isStringLiteralLikeNode(node)) return "string";
    if (/^(Template|TypeOf)Expression$/.test(kinds[node.kind])) return "string";
    if (/^(null|true|false)$/.test(node.getText())) return node.getText();
    if (ts.isNumericLiteral(node)) return "number";
    if (ts.isPropertyAccessExpression(node)) {
      const holder = node.questionDotToken ? undefined : typeOf(node.expression, isThrough);
      if (holder?.includes(SCOPE_RELATION))
        return member(holder, node.name as ts.Identifier, "infer __R");
      return holder && `NonNullable<${holder}>[${JSON.stringify(node.name.text)}]`;
    }
    if (ts.isCallExpression(node)) {
      if (node.questionDotToken) return undefined;
      const callee = isApplied(node.expression) ? node.expression.expression : node.expression;
      const type = typeOf(callee, isThrough);
      if (!type?.includes(SCOPE_RELATION)) return wrap("ReturnType", type);
      if (!ts.isPropertyAccessExpression(callee)) return undefined;
      const { expression: holder, name } = callee;
      const signature = isEarlierOverload(name.text, node.arguments)
        ? "{ (...args: any): infer __R; (...args: any): any }"
        : "(...args: any) => infer __R";
      return member(typeOf(holder, isThrough)!, name as ts.Identifier, signature);
    }
    if (ts.isNewExpression(node)) return wrap("InstanceType", typeOf(node.expression));
    if (ts.isBinaryExpression(node)) return typeOfBinary(node, isThrough);
    const { expression: inner, type } = node as ts.AsExpression;
    switch (node.kind) {
      case kinds.ConditionalExpression:
        return combined(read(node), isThrough);
      case kinds.PostfixUnaryExpression:
      case kinds.PrefixUnaryExpression:
        if (node.getText().startsWith("!")) return "boolean";
        if (/^\+[^+]/.test(node.getText())) return "number";
        return numeric(typeOf((node as ts.PrefixUnaryExpression).operand));
      case kinds.ArrayLiteralExpression: {
        const types = (node as ts.ArrayLiteralExpression).elements.map((e) => typeOf(e, isThrough));
        return `(${types.map((type) => type ?? "unknown").join(" | ") || "unknown"})[]`;
      }
      case kinds.AsExpression: {
        const isConst = isThrough || type.getText() === "const";
        return (isConst ? undefined : known(type)) ?? typeOf(inner, isThrough);
      }
      case kinds.ParenthesizedExpression:
      case kinds.SatisfiesExpression:
        return typeOf(inner, isThrough);
      case kinds.NonNullExpression:
        return wrap("NonNullable", typeOf(inner, isThrough));
      case kinds.AwaitExpression:
        return wrap("Awaited", typeOf(inner, isThrough));
      default:
        return undefined;
    }
  };
  const read = (node: ts.Expression): ScopeReturn[] => {
    if (node.kind === kinds.ParenthesizedExpression)
      return read((node as ts.ParenthesizedExpression).expression);
    if (node.kind === kinds.ConditionalExpression) {
      const { whenTrue, whenFalse } = node as ts.ConditionalExpression;
      return [...read(whenTrue), ...read(whenFalse)];
    }
    if (ts.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      const narrow = {
        "&&": (type: string) =>
          `(${type} extends infer __T ? __T extends string ? "" : __T extends number ? 0 : Extract<__T, null | undefined | false> : never)`,
        "||": (type: string) => `Exclude<${type}, null | undefined | false | 0 | "">`,
        "??": (type: string) => `NonNullable<${type}>`,
      }[operatorToken.getText()];
      if (narrow) {
        const kept = read(left).map((arm) =>
          Object.fromEntries(Object.entries(arm).map(([key, type]) => [key, type && narrow(type)])),
        );
        return [...kept, ...read(right)];
      }
    }
    const declared = ts.isIdentifier(node) ? readConst(node) : undefined;
    if (declared) return declared;
    const type = typeOf(node);
    const through = typeOf(node, true);
    const isCast = node.kind === kinds.AsExpression && known((node as ts.AsExpression).type);
    return [{ type, ...(!isCast && through !== type && { through }) }];
  };
  if (!ts.isBlock(fn.body)) return read(fn.body);
  const returns: ScopeReturn[] = [];
  const visit = (node: ts.Node): void => {
    if ((node as Partial<ts.FunctionDeclaration>).parameters) return;
    const { expression } = node as ts.ReturnStatement;
    if (node.kind === kinds.ReturnStatement)
      returns.push(...(expression ? read(expression) : [{ type: "undefined" }]));
    else node.forEachChild(visit);
  };
  visit(fn.body);
  if (isFallenThrough(fn.body)) returns.push({ type: "undefined" });
  return returns;
}

function isKnown(type: string | undefined): boolean {
  return type !== undefined && !/^(unknown|any)$/.test(type);
}

function isLeft(root: ts.Node): boolean {
  const visit = (node: ts.Node, isNested: boolean): boolean => {
    if ((node as Partial<ts.FunctionDeclaration>).parameters) return false;
    if (node.kind === ts.SyntaxKind.BreakStatement)
      return !isNested || (node as ts.BreakStatement).label !== undefined;
    const isTarget = node !== root && /^(For|While|Do|Switch)/.test(ts.SyntaxKind[node.kind]);
    return node.forEachChild((child) => visit(child, isNested || isTarget) || undefined) ?? false;
  };
  return visit(root, false);
}

function isFallenThrough(node: ts.Node | undefined): boolean {
  if (!node) return true;
  const kinds = ts.SyntaxKind;
  if (/^(Return|Throw|Break|Continue)/.test(kinds[node.kind])) return false;
  const { statements } = node as Partial<ts.Block>;
  if (statements) return statements.every(isFallenThrough);
  if (node.kind === kinds.IfStatement) {
    const { thenStatement, elseStatement } = node as ts.IfStatement;
    return isFallenThrough(thenStatement) || isFallenThrough(elseStatement);
  }
  if (node.kind === kinds.TryStatement) {
    const { tryBlock, catchClause, finallyBlock } = node as ts.TryStatement;
    if (finallyBlock && !isFallenThrough(finallyBlock)) return false;
    return isFallenThrough(tryBlock) || (!!catchClause && isFallenThrough(catchClause.block));
  }
  if (isLeft(node)) return true;
  if (node.kind === kinds.SwitchStatement) {
    const { clauses } = (node as ts.SwitchStatement).caseBlock;
    const isTotal = clauses.some(({ kind }) => kind === kinds.DefaultClause);
    return !isTotal || isFallenThrough(clauses.at(-1));
  }
  if (node.kind === kinds.ForStatement) return !!(node as ts.ForStatement).condition;
  const isLoop = node.kind === kinds.WhileStatement || node.kind === kinds.DoStatement;
  return !isLoop || (node as ts.WhileStatement).expression.kind !== kinds.TrueKeyword;
}

function isApplied(callee: ts.Expression): callee is ts.PropertyAccessExpression {
  return ts.isPropertyAccessExpression(callee) && /^(call|apply)$/.test(callee.name.text);
}

function renderScopeParam(p: ts.ParameterDeclaration, typeText: TypeText): string {
  const name = p.name.getText();
  const type = p.type && typeText(p.type);
  if (p.dotDotDotToken) return `...${name}: ${!type || type === "unknown" ? "unknown[]" : type}`;
  const optional = p.questionToken != null || p.initializer != null ? "?" : "";
  if (type) return `${name}${optional}: ${type}`;
  if (!p.initializer) return `${name}: unknown`;
  return `${name}${optional}: ${inferLiteralType(p.initializer)}`;
}

function inferLiteralType(expr: ts.Expression): string {
  switch (expr.kind) {
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
      return "boolean";
    case ts.SyntaxKind.NumericLiteral:
      return "number";
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
      return "string";
    default:
      return "unknown";
  }
}

function readEnumCall(call: ts.CallExpression): EnumCall | null {
  const [attrArg, mapArg, optsArg] = call.arguments;
  if (!attrArg || !ts.isStringLiteralLikeNode(attrArg)) return null;
  if (!mapArg) return null;
  const values = readEnumValues(mapArg);
  if (!values) return null;
  return {
    kind: "enum",
    attr: attrArg.text,
    values,
    mappedValues: readEnumMappedValues(mapArg),
    options: readRecordLiteral(optsArg),
  };
}

function readEnumMappedValues(node: ts.Expression): string[] {
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((_, i) => String(i));
  if (!ts.isObjectLiteralExpression(node)) return [];
  const out: string[] = [];
  for (const p of node.properties) {
    if (!ts.isPropertyAssignment(p)) return [];
    const v = p.initializer;
    if (ts.isNumericLiteral(v)) out.push(v.text);
    else if (
      ts.isPrefixUnaryExpression(v) &&
      v.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(v.operand)
    )
      out.push(`-${v.operand.text}`);
    else if (ts.isStringLiteralLikeNode(v)) out.push(JSON.stringify(v.text));
    else return [];
  }
  return [...new Set(out)];
}

function readEnumValues(node: ts.Expression): string[] | null {
  if (ts.isObjectLiteralExpression(node)) return objectKeys(node);
  if (ts.isArrayLiteralExpression(node)) {
    const out: string[] = [];
    for (const el of node.elements) {
      if (!ts.isStringLiteralLikeNode(el)) return null;
      out.push(el.text);
    }
    return out;
  }
  return null;
}

function isExtendOf(node: ts.Expression, receiver: string): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "extend" &&
    node.arguments[0] !== undefined &&
    unwrapped(node.arguments[0]).getText() === receiver
  );
}

function readStateMachineCall(call: ts.CallExpression, onThis: boolean): StateMachineCall {
  const args = [...call.arguments];
  const isLiteral = (arg: ts.Expression): boolean =>
    ts.isStringLiteralLikeNode(arg) || ts.isObjectLiteralExpression(arg) || isFunctionLiteral(arg);
  const isNameRead = !args[0] || isLiteral(args[0]);
  const first = args[0] && !ts.isObjectLiteralExpression(args[0]) && !isFunctionLiteral(args[0]);
  const nameArg = first ? args.shift() : undefined;
  const name = nameArg && ts.isStringLiteralLikeNode(nameArg) ? nameArg.text : undefined;
  const options = args[0] && ts.isObjectLiteralExpression(args[0]) ? args.shift() : undefined;
  const areOptionsRead = options !== undefined || args.length === 0 || isLiteral(args[0]);
  const block = args.find(isFunctionLiteral);

  const attribute = readNameOption(options, "attribute");
  const namespace = readNameOption(options, "namespace");
  const integration = propertyValue(options, "integration");
  const isActiveRecord =
    !integration ||
    (ts.isStringLiteralLikeNode(integration) && integration.text === "active-record");
  const byDefault = !propertyValue(options, "action") && isActiveRecord;
  const action = readNameOption(options, "action") ?? (byDefault && "save");

  const names: MachineNames = { states: new Set(), events: new Set(), valuedStates: new Set() };
  if (block || args.length === 0) addNames(names.states, propertyValue(options, "initial"));
  if (block) readMachineBlock(block, names);
  return {
    kind: "stateMachine",
    name: isNameRead ? name : ANY_STATE_MACHINE,
    attribute: attribute || undefined,
    namespace: namespace || undefined,
    action: action || undefined,
    plural: readNameOption(options, "plural") ?? undefined,
    scopes: areOptionsRead && isActiveRecord,
    states: [...names.states],
    events: [...names.events],
    valuedStates: [...names.valuedStates],
    onThis,
    unread: !isNameRead || !areOptionsRead || attribute === false || namespace === false,
  };
}

function readAasmCall(call: ts.CallExpression): AasmCall {
  const args = [...call.arguments];
  const nameArg = args[0] && ts.isStringLiteralLikeNode(args[0]) ? args[0] : undefined;
  if (nameArg) args.shift();
  const options = args[0] && ts.isObjectLiteralExpression(args[0]) ? args.shift() : undefined;
  const block = args[0] && isFunctionLiteral(args[0]) ? args[0] : undefined;

  const name = nameArg?.text ?? "default";
  const isNamed = propertyValue(options, "namespace")?.kind === ts.SyntaxKind.TrueKeyword;
  const namespace = isNamed ? name : readNameOption(options, "namespace");
  const states = new Set<string>();
  const events = new Set<string>();
  if (block) {
    eachMethodCall(block, (method, given) => {
      if (method === "state") for (const arg of given) addNames(states, arg);
      if (method === "event") addNames(events, given[0]);
    });
  }
  return {
    kind: "aasm",
    name,
    namespace: namespace || undefined,
    createScopes: propertyValue(options, "createScopes")?.kind !== ts.SyntaxKind.FalseKeyword,
    states: [...states],
    events: [...events],
    unread: (args.length > 0 && !block) || namespace === false,
  };
}

interface MachineNames {
  states: Set<string>;
  events: Set<string>;
  valuedStates: Set<string>;
}

const STATE_KEYS = ["from", "to", "exceptFrom", "exceptTo"];
const EVENT_KEYS = ["on", "exceptOn"];
const GUARD_KEYS = [
  "if",
  "unless",
  "ifState",
  "unlessState",
  "ifAllStates",
  "unlessAllStates",
  "ifAnyState",
  "unlessAnyState",
];
const CONDITION_KEYS = [...GUARD_KEYS, "before", "around", "after", "do"];
const CALLBACK_KEYS = [
  ...EVENT_KEYS,
  ...GUARD_KEYS,
  "do",
  "bindToObject",
  "terminator",
  "afterCommit",
];

function readMachineBlock(block: FunctionLiteral, names: MachineNames): void {
  eachMethodCall(block, (method, args) => {
    const last = args.at(-1);
    const inner = last && isFunctionLiteral(last) ? last : undefined;
    switch (method) {
      case "state":
      case "otherStates":
        for (const arg of args) {
          addNames(names.states, arg);
          if (args.some((a) => isIntegerLiteral(propertyValue(a, "value")))) {
            addNames(names.valuedStates, arg);
          }
        }
        if (inner) {
          eachMethodCall(inner, (called, given) => {
            if (called !== "transition") return;
            for (const arg of given) {
              for (const key of STATE_KEYS) addNames(names.states, propertyValue(arg, key));
              addNames(names.events, propertyValue(arg, "on"));
            }
          });
        }
        break;
      case "event":
      case "on":
        for (const arg of args) addNames(names.events, arg);
        if (inner) {
          eachMethodCall(inner, (called, given) => {
            if (called === "transition") addRequirements(names.states, given[0], CONDITION_KEYS);
          });
        }
        break;
      case "transition": {
        const on = propertyValue(args[1], "on");
        addNames(names.events, on ?? propertyValue(args[0], "on"));
        addRequirements(
          names.states,
          args[0],
          on ? CONDITION_KEYS : [...EVENT_KEYS, ...CONDITION_KEYS],
        );
        break;
      }
      case "beforeTransition":
      case "afterTransition":
      case "aroundTransition":
        for (const arg of args) addRequirements(names.states, arg, CALLBACK_KEYS);
        break;
    }
  });
}

type FunctionLiteral = ts.ArrowFunction | ts.FunctionExpression;

function isFunctionLiteral(node: ts.Node): node is FunctionLiteral {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

function eachMethodCall(
  block: FunctionLiteral,
  read: (method: string, args: readonly ts.Expression[]) => void,
): void {
  const receiver = block.parameters[0]?.name.getText();
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === receiver
    ) {
      read(node.expression.name.text, node.arguments);
    }
    node.forEachChild(visit);
  };
  visit(block.body);
}

function addNames(out: Set<string>, node: ts.Expression | undefined): void {
  if (!node) return;
  if (ts.isStringLiteralLikeNode(node)) {
    out.add(node.text);
  } else if (ts.isArrayLiteralExpression(node)) {
    for (const el of node.elements) addNames(out, el);
  } else if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "except"
  ) {
    addNames(out, node.arguments[0]);
  }
}

function addRequirements(
  out: Set<string>,
  node: ts.Expression | undefined,
  reserved: readonly string[],
): void {
  if (!node) return;
  if (ts.isNewExpression(node) && node.expression.getText() === "Map") {
    const pairs = node.arguments?.[0];
    if (pairs) addNames(out, pairs);
    return;
  }
  if (!ts.isObjectLiteralExpression(node)) return;
  const explicit = objectKeys(node).some((key) => STATE_KEYS.includes(key));
  for (const p of node.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    const key =
      ts.isIdentifier(p.name) || ts.isStringLiteralLikeNode(p.name) ? p.name.text : undefined;
    if (explicit ? !STATE_KEYS.includes(key ?? "") : reserved.includes(key ?? "")) continue;
    if (!explicit && key !== undefined) out.add(key);
    addNames(out, p.initializer);
  }
}

function isUndefined(node: ts.Expression): boolean {
  return ts.isIdentifier(node) && node.text === "undefined";
}

function propertyValue(node: ts.Expression | undefined, key: string): ts.Expression | undefined {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined;
  for (const p of node.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    if ((ts.isIdentifier(p.name) || ts.isStringLiteralLikeNode(p.name)) && p.name.text === key) {
      return isUndefined(p.initializer) ? undefined : p.initializer;
    }
  }
  return undefined;
}

function isIntegerLiteral(node: ts.Expression | undefined): boolean {
  return /^-?\d+$/.test(node?.getText() ?? "");
}

function readNameOption(options: ts.Expression | undefined, key: string): string | null | false {
  if (!options || !ts.isObjectLiteralExpression(options)) return null;
  for (const p of options.properties) {
    if (ts.isPropertyAssignment(p)) continue;
    const { name } = p as Partial<ts.NamedMemberBase>;
    if (!name || name.getText() === key) return false;
  }
  const value = propertyValue(options, key);
  if (!value || value.kind === ts.SyntaxKind.NullKeyword) return null;
  if (value.kind === ts.SyntaxKind.FalseKeyword) return null;
  return ts.isStringLiteralLikeNode(value) ? value.text : false;
}

function readRecordLiteral(node: ts.Expression | undefined): RecordLiteral {
  if (!node || !ts.isObjectLiteralExpression(node)) return {};
  const out: RecordLiteral = {};
  for (const prop of node.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key =
      prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteralLikeNode(prop.name))
        ? prop.name.text
        : null;
    if (!key) continue;
    out[key] = prop.initializer.getText();
  }
  return out;
}

/** @internal */
export function findIncludeCalls(sourceFile: ts.SourceFile): IncludeCall[] {
  let includeImported = false;
  for (const stmt of sourceFile.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    if (!ts.isStringLiteralLikeNode(stmt.moduleSpecifier)) continue;
    if (stmt.moduleSpecifier.text !== "@blazetrails/activesupport") continue;
    const named = stmt.importClause?.namedBindings;
    if (named && ts.isNamedImports(named)) {
      for (const el of named.elements) {
        const importedName = el.propertyName?.text ?? el.name.text;
        if (importedName === "include" && el.name.text === "include") includeImported = true;
      }
    }
  }
  if (!includeImported) return [];

  interface DeclaredClass {
    exported: boolean;
    typeParams: string;
  }
  const declaredClasses = new Map<string, DeclaredClass>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isClassDeclaration(stmt) || !stmt.name) continue;
    const exported = (stmt.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    let typeParams = "";
    if (stmt.typeParameters && stmt.typeParameters.length > 0) {
      const first = stmt.typeParameters[0].pos;
      const last = stmt.typeParameters[stmt.typeParameters.length - 1].end;
      typeParams = `<${sourceFile.text.slice(first, last)}>`;
    }
    declaredClasses.set(stmt.name.text, { exported, typeParams });
  }

  const out: IncludeCall[] = [];
  for (const stmt of sourceFile.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const call = stmt.expression;
    if (!ts.isCallExpression(call)) continue;
    if (!ts.isIdentifier(call.expression) || call.expression.text !== "include") continue;
    const [classArg, modArg] = call.arguments;
    if (!classArg || !modArg) continue;
    if (!ts.isIdentifier(classArg)) continue;
    const meta = declaredClasses.get(classArg.text);
    if (!meta) continue;
    if (!isTypeofQueryable(modArg)) continue;
    out.push({
      className: classArg.text,
      moduleExpr: modArg.getText(),
      classExported: meta.exported,
      classTypeParams: meta.typeParams,
    });
  }
  return out;
}

function isTypeofQueryable(expr: ts.Expression): boolean {
  if (ts.isIdentifier(expr)) return true;
  if (ts.isPropertyAccessExpression(expr)) return isTypeofQueryable(expr.expression);
  return false;
}

function objectKeys(obj: ts.ObjectLiteralExpression): string[] {
  const keys: string[] = [];
  for (const p of obj.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLikeNode(p.name))) {
      keys.push(p.name.text);
    }
  }
  return keys;
}
