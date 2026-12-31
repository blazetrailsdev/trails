import * as ts from "./ts-ast.js";
import {
  eachMethodCall,
  isFunctionLiteral,
  isUndefined,
  unwrapped,
  type ClassInfo,
  type RuntimeCall,
} from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export const UNKNOWN: unique symbol = Symbol.for("@blazetrails/unknown-argument");

export type MacroArgument =
  | string
  | number
  | boolean
  | null
  | typeof UNKNOWN
  | readonly MacroArgument[]
  | { readonly [option: string]: MacroArgument };

/** @noRailsEquivalent PERMANENT */
export type MacroBlock = () => readonly {
  readonly name: string;
  readonly args: readonly (MacroArgument | MacroBlock)[];
}[];

export interface MacroMembers {
  interfaces?: readonly { from: string; name: string; typeArgument?: string }[];
  members?: readonly { name: string; type: string; static?: boolean; readonly?: boolean }[];
  scopes?: readonly string[];
  imports?: readonly string[];
}

type MacroArguments = readonly (MacroArgument | MacroBlock)[];

/** @noRailsEquivalent PERMANENT */
export interface MacroModel {
  readonly className: string;
  readonly calls: readonly MacroArguments[];
  readonly inheritedCalls: readonly MacroArguments[];
}

export type ModelMacro = (args: MacroArguments, model: MacroModel) => MacroMembers;

export type ModelMacros = ReadonlyMap<string, readonly ModelMacro[]>;

export interface MacroCall {
  kind: "macro";
  name: string;
  args: MacroArguments;
}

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
  { name: className, calls }: Pick<ClassInfo, "name" | "calls">,
  inherited: readonly MacroCall[] | undefined,
  macros: ModelMacros | undefined,
): Required<MacroMembers> {
  const argsOf = (among: readonly RuntimeCall[] = []): MacroArguments[] =>
    among.flatMap((c) => (c.kind === "macro" && c.name === call.name ? [c.args] : []));
  const model = { className, calls: argsOf(calls), inheritedCalls: argsOf(inherited) };
  const found = (macros?.get(call.name) ?? []).map((macro) => macro(call.args, model));
  return {
    interfaces: found.flatMap(({ interfaces = [] }) => interfaces),
    members: found.flatMap(({ members = [] }) => members),
    scopes: found.flatMap(({ scopes = [] }) => scopes),
    imports: found.flatMap(({ imports = [] }) => imports),
  };
}

/** @noRailsEquivalent PERMANENT */
export function readMacroCall(name: string, call: ts.CallExpression): MacroCall {
  return { kind: "macro", name, args: readArguments(call.arguments) };
}

function readArguments(args: readonly ts.Expression[]): MacroArguments {
  return args.map((arg) => {
    const block = unwrapped(arg);
    if (!isFunctionLiteral(block)) return readArgument(block);
    const calls: ReturnType<MacroBlock>[number][] = [];
    eachMethodCall(block, (name, given) => calls.push({ name, args: readArguments(given) }));
    return () => calls;
  });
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
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(readArgument);
  if (!ts.isObjectLiteralExpression(node)) return UNKNOWN;
  const options: Record<string, MacroArgument> = {};
  for (const property of node.properties) {
    const { name } = property as Partial<ts.PropertyAssignment>;
    if (!name) return UNKNOWN;
    if (!ts.isIdentifier(name) && !ts.isStringLiteralLikeNode(name)) return UNKNOWN;
    if (isUndefined((property as Partial<ts.PropertyAssignment>).initializer)) continue;
    options[name.text] = ts.isPropertyAssignment(property)
      ? readArgument(property.initializer)
      : UNKNOWN;
  }
  return options;
}
