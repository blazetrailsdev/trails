import * as ts from "./ts-ast.js";
import {
  eachMethodCall,
  isFunctionLiteral,
  isUndefined,
  unwrapped,
  type AssociationCall,
  type ClassInfo,
} from "./walker.js";
import { cpathOf, type ConstantTableRows } from "./constant-table.js";

/** @noRailsEquivalent PERMANENT */
export const UNKNOWN: unique symbol = Symbol.for("@blazetrails/unknown-argument");

export type MacroArgument =
  | string
  | number
  | boolean
  | null
  | undefined
  | typeof UNKNOWN
  | readonly MacroArgument[]
  | { readonly [option: string]: MacroArgument };

/** @noRailsEquivalent PERMANENT */
export const METHOD_CALL: unique symbol = Symbol.for("@blazetrails/method-call");

/** @noRailsEquivalent PERMANENT */
export const CONSTANT: unique symbol = Symbol.for("@blazetrails/constant");

/** @noRailsEquivalent PERMANENT */
export type ConstantOf = (name: ts.Identifier) => string | undefined;

/** @noRailsEquivalent PERMANENT */
export type PartialArgument =
  | string
  | number
  | boolean
  | null
  | undefined
  | typeof UNKNOWN
  | readonly PartialArgument[]
  | { readonly [METHOD_CALL]: { readonly name: string; readonly args: PartialArguments } }
  | { readonly [CONSTANT]: string }
  | {
      readonly [option: string]: PartialArgument;
      readonly [UNKNOWN]?: readonly (readonly PartialArgument[])[];
    };

type Block<Argument> = () => readonly {
  readonly name: string;
  readonly args: readonly (Argument | Block<Argument>)[];
}[];

/** @noRailsEquivalent PERMANENT */
export type MacroBlock = Block<MacroArgument>;

type PartialArguments = readonly (PartialArgument | Block<PartialArgument>)[];

/** @noRailsEquivalent PERMANENT */
export interface WrittenInterface {
  readonly name: string;
  readonly shape?: { readonly [key: string]: string | typeof UNKNOWN };
}

export interface MacroMembers {
  interfaces?: readonly {
    from: string;
    name: string;
    typeArgument?: string;
    members?: (type: string) => readonly { name: string; type: string }[];
    repeatable?: boolean;
    included?: boolean;
  }[];
  members?: readonly { name: string; type: string; static?: boolean; readonly?: boolean }[];
  scopes?: readonly (string | { name: string; params: readonly string[] })[];
  stringAttributes?: readonly string[];
  associations?: readonly {
    kind: AssociationCall["kind"];
    name: string;
    className: string | { readonly [CONSTANT]: string };
  }[];
  imports?: readonly string[];
  unlessDefined?: boolean;
}

type MacroArguments = readonly (MacroArgument | MacroBlock)[];

interface MacroClass {
  readonly partialCalls: readonly PartialArguments[];
  readonly writtenInterfaces: readonly WrittenInterface[];
}

/** @noRailsEquivalent PERMANENT */
export interface MacroModel extends MacroClass {
  readonly className: string;
  readonly superName?: string;
  readonly baseClass: string;
  readonly calls: readonly MacroArguments[];
  readonly inheritedCalls: readonly MacroArguments[];
  readonly superclasses: readonly MacroClass[];
}

export type ModelMacro = (
  args: MacroArguments,
  model: MacroModel,
) => MacroMembers | readonly MacroMembers[];

export type ModelMacros = ReadonlyMap<string, readonly ModelMacro[]>;

export interface MacroCall {
  kind: "macro";
  name: string;
  args: MacroArguments;
  partialArgs: PartialArguments;
  extended: boolean;
}

/** @noRailsEquivalent PERMANENT */
export type CallingClass = Pick<
  ClassInfo,
  "name" | "fileName" | "calls" | "writtenInterfaces" | "abstract"
> &
  Partial<Pick<ClassInfo, "includedCalls">>;

/** @noRailsEquivalent PERMANENT */
export function modelMacros(modules: Iterable<Readonly<Record<string, unknown>>>): ModelMacros {
  const macros = new Map<string, ModelMacro[]>();
  for (const module of modules) {
    for (const [name, macro] of Object.entries(module)) {
      if (typeof macro !== "function") continue;
      const registered = macros.get(name) ?? [];
      if (!registered.includes(macro as ModelMacro)) registered.push(macro as ModelMacro);
      macros.set(name, registered);
    }
  }
  return macros;
}

/** @noRailsEquivalent PERMANENT */
export function membersOf(
  call: MacroCall,
  info: CallingClass,
  superclasses: readonly CallingClass[],
  macros: ModelMacros | undefined,
  superName?: string,
  constantTable: ConstantTableRows = new Map(),
): MacroMembers[] {
  const callsOf = ({ calls }: CallingClass): MacroCall[] =>
    calls.filter((c): c is MacroCall => c.kind === "macro" && c.name === call.name);
  const read = (klass: CallingClass) => ({
    partialCalls: callsOf(klass).map((c) => c.partialArgs),
    writtenInterfaces: klass.writtenInterfaces,
  });
  const own = callsOf(info);
  const firstNonAbstract = superclasses.map((klass) => klass.abstract).lastIndexOf(true) + 1;
  const base = superclasses[firstNonAbstract] ?? info;
  const model = {
    ...read(info),
    className: info.name,
    superName,
    baseClass: cpathOf(constantTable, base.fileName, base.name) ?? base.name,
    calls: own.map((c) => c.args),
    inheritedCalls: superclasses.flatMap(callsOf).map((c) => c.args),
    superclasses: superclasses.map(read),
  };
  const isTyped = own.every((c) => c.extended);
  return (macros?.get(call.name) ?? [])
    .flatMap((macro) => macro(call.args, model))
    .map((added) => {
      if (!isTyped) return added;
      const isOther = (m: { name: string; static?: boolean }) => !m.static || m.name !== call.name;
      return { ...added, members: added.members?.filter(isOther) };
    });
}

/** @noRailsEquivalent PERMANENT */
export function isInheritedConcern(
  call: MacroCall,
  { interfaces = [] }: MacroMembers,
  superclasses: readonly CallingClass[],
): boolean {
  const moduleOf = ({ partialArgs }: MacroCall) => Object(partialArgs[0])[CONSTANT];
  return (
    call.name === "include" &&
    interfaces.some(({ included }) => included) &&
    superclasses
      .flatMap(({ calls }) => calls)
      .some((c) => c.kind === "macro" && c.name === "include" && moduleOf(c) === moduleOf(call))
  );
}

/** @noRailsEquivalent PERMANENT */
export function stringAttributes(
  info: CallingClass,
  superclasses: readonly CallingClass[],
  macros: ModelMacros | undefined,
): Set<string> {
  const names = new Set<string>();
  for (const name of macros?.keys() ?? []) {
    const isCalled = ({ calls }: CallingClass): boolean =>
      calls.some((c) => c.kind === "macro" && c.name === name);
    const chain = [...superclasses, info];
    const nearest = chain.map(isCalled).lastIndexOf(true);
    for (const call of chain[nearest]?.calls ?? []) {
      if (call.kind !== "macro" || call.name !== name) continue;
      const above = chain.slice(0, nearest);
      for (const added of membersOf(call, chain[nearest], above, macros))
        for (const attribute of added.stringAttributes ?? []) names.add(attribute);
    }
  }
  return names;
}

/** @noRailsEquivalent PERMANENT */
export function readMacroCall(
  name: string,
  call: ts.CallExpression,
  constantOf: ConstantOf,
  extended = false,
): MacroCall {
  return {
    kind: "macro",
    name,
    args: readArguments(call.arguments, readArgument),
    partialArgs: readArguments(call.arguments, (arg) => readPartialArgument(arg, constantOf)),
    extended,
  };
}

/** @noRailsEquivalent PERMANENT */
export function readIncludeCall(constant: string): MacroCall {
  return {
    kind: "macro",
    name: "include",
    args: [UNKNOWN],
    partialArgs: [{ [CONSTANT]: constant }],
    extended: false,
  };
}

function readArguments<Argument>(
  args: readonly ts.Expression[],
  read: (arg: ts.Expression) => Argument,
): (Argument | Block<Argument>)[] {
  return args.map((arg) => {
    const block = unwrapped(arg);
    if (!isFunctionLiteral(block)) return read(block);
    const calls: ReturnType<Block<Argument>>[number][] = [];
    eachMethodCall(block, (name, given) => calls.push({ name, args: readArguments(given, read) }));
    return () => calls;
  });
}

function readPartialArgument(expression: ts.Expression, constantOf: ConstantOf): PartialArgument {
  const read = (arg: ts.Expression): PartialArgument => readPartialArgument(arg, constantOf);
  const node = unwrapped(expression);
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(read);
  if (ts.isNewExpression(node)) {
    const args = readArguments(node.arguments ?? [], read);
    return { [METHOD_CALL]: { name: node.expression.getText(), args } };
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const { text } = node.expression.name;
    const args = readArguments(node.arguments, read);
    return { [METHOD_CALL]: { name: text, args } };
  }
  const constant = ts.isIdentifier(node) ? constantOf(node) : undefined;
  if (constant !== undefined) return { [CONSTANT]: constant };
  if (!ts.isObjectLiteralExpression(node)) return readArgument(node);
  const options: Record<string, PartialArgument> = {};
  const unnamed: PartialArgument[][] = [];
  for (const property of node.properties) {
    const { name } = property as Partial<ts.PropertyAssignment>;
    const value = ts.isPropertyAssignment(property) ? read(property.initializer) : UNKNOWN;
    if (name && (ts.isIdentifier(name) || ts.isStringLiteralLikeNode(name)))
      options[name.text] = value;
    else unnamed.push(name ? [value] : []);
  }
  return unnamed.length > 0 ? { ...options, [UNKNOWN]: unnamed } : options;
}

function readArgument(expression: ts.Expression): MacroArgument {
  const node = unwrapped(expression);
  if (ts.isStringLiteralLikeNode(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (isUndefined(node)) return undefined;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(readArgument);
  if (!ts.isObjectLiteralExpression(node)) return UNKNOWN;
  const options: Record<string, MacroArgument> = {};
  for (const property of node.properties) {
    const { name } = property as Partial<ts.PropertyAssignment>;
    if (!name) return UNKNOWN;
    if (!ts.isIdentifier(name) && !ts.isStringLiteralLikeNode(name)) return UNKNOWN;
    options[name.text] = ts.isPropertyAssignment(property)
      ? readArgument(property.initializer)
      : UNKNOWN;
  }
  return options;
}
