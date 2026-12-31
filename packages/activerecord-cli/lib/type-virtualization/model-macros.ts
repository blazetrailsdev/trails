import * as ts from "./ts-ast.js";
import { unwrapped } from "./walker.js";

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

export interface MacroMembers {
  interfaces?: readonly { from: string; name: string }[];
  members?: readonly { name: string; type: string; static?: boolean }[];
  scopes?: readonly string[];
  imports?: readonly string[];
}

export type ModelMacro = (
  args: readonly MacroArgument[],
  model: { readonly className: string },
) => MacroMembers;

export type ModelMacros = ReadonlyMap<string, readonly ModelMacro[]>;

export interface MacroCall {
  kind: "macro";
  name: string;
  args: readonly MacroArgument[];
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
  className: string,
  macros: ModelMacros | undefined,
): Required<MacroMembers> {
  const found = (macros?.get(call.name) ?? []).map((macro) => macro(call.args, { className }));
  return {
    interfaces: found.flatMap(({ interfaces = [] }) => interfaces),
    members: found.flatMap(({ members = [] }) => members),
    scopes: found.flatMap(({ scopes = [] }) => scopes),
    imports: found.flatMap(({ imports = [] }) => imports),
  };
}

/** @noRailsEquivalent PERMANENT */
export function readMacroCall(name: string, call: ts.CallExpression): MacroCall {
  return { kind: "macro", name, args: call.arguments.map(readArgument) };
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
    options[name.text] = ts.isPropertyAssignment(property)
      ? readArgument(property.initializer)
      : UNKNOWN;
  }
  return options;
}
