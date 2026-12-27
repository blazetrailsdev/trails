import * as ts from "typescript-5";
import { rubyMethodToTsIgnoringSkip, snakeToCamel } from "./conventions.js";

export type Conditions = Record<string, string[] | null>;

export interface Filter {
  macro: string;
  name: string;
  value?: string;
  conditions: Conditions;
}

export interface TsFilters {
  filters: Filter[];
  permits: string[];
}

export const FILTER_MACROS: readonly string[] = ["", "prepend_", "append_", "skip_"].flatMap(
  (prefix) => ["before", "after", "around"].map((kind) => `${prefix}${kind}_action`),
);

const CONDITIONS = /^(only|except|if|unless|wait|attempts|queue|priority|jitter|report|every)$/;
const STREAMS = ["streamFrom", "streamFor", "streamOrRejectFor"];
const PARAMS_READERS = ["require", "fetch", "get", "dig", "expect"];

export function unwrap(node: ts.Expression): ts.Expression {
  const isWrapper = ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node);
  if (isWrapper || ts.isAssertionExpression(node)) return unwrap(node.expression);
  if (ts.isAwaitExpression(node) || ts.isNonNullExpression(node)) return unwrap(node.expression);
  return node;
}

function literal(node: ts.Expression | undefined): string | null {
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}

function scalar(node: ts.Expression): string | null {
  if (ts.isNumericLiteral(node)) return node.text;
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) {
    return node.operator === ts.SyntaxKind.MinusToken ? `-${node.operand.text}` : null;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return "true";
  if (node.kind === ts.SyntaxKind.FalseKeyword) return "false";
  return node.kind === ts.SyntaxKind.NullKeyword ? "nil" : literal(node);
}

function literals(node: ts.Expression): string[] | null {
  const names = ts.isArrayLiteralExpression(node) ? node.elements.map(scalar) : [scalar(node)];
  return names.every((n) => n !== null) ? names : null;
}

export function propertyName(property: { readonly name?: ts.PropertyName }): string | null {
  const { name } = property;
  return name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null;
}

export function declaredNames(sf: ts.SourceFile): string[] {
  return sf.statements.flatMap((stmt) => {
    if (ts.isClassDeclaration(stmt) && stmt.name) return [stmt.name.text];
    if (!ts.isVariableStatement(stmt)) return [];
    return stmt.declarationList.declarations.flatMap(({ name }) =>
      ts.isIdentifier(name) ? [name.text] : [],
    );
  });
}

function conditionsOf(options: ts.ObjectLiteralExpression): Conditions {
  const conditions: Conditions = {};
  for (const property of options.properties) {
    if (ts.isSpreadAssignment(property)) conditions["**"] = null;
    const key = propertyName(property);
    if (key === null || !CONDITIONS.test(key)) continue;
    const isWritten = ts.isPropertyAssignment(property);
    conditions[key] = isWritten ? literals(unwrap(property.initializer)) : null;
  }
  return conditions;
}

function filtersOf(macro: string, call: ts.CallExpression, sf: ts.SourceFile): Filter[] {
  const names: string[] = [];
  const conditions: Conditions = {};
  for (const arg of call.arguments.map(unwrap)) {
    const target = ts.isNewExpression(arg) ? unwrap(arg.expression) : arg;
    if (ts.isObjectLiteralExpression(arg)) {
      Object.assign(conditions, conditionsOf(arg));
    } else if (ts.isStringLiteralLike(arg)) {
      names.push(`:${arg.text.replace(/^:/, "")}`);
    } else if (ts.isIdentifier(target) || ts.isPropertyAccessExpression(target)) {
      const constant = target.getText(sf);
      if (/^[A-Z]/.test(constant)) names.push(constant);
      else conditions["**"] = null;
    } else {
      names.push(ts.isSpreadElement(arg) ? "*" : (scalar(arg) ?? "{ }"));
    }
  }
  return (names.length === 0 ? [""] : names).map((name) => ({ macro, name, conditions }));
}

function text(expression: ts.Expression): string {
  const node = unwrap(expression);
  if (!ts.isTemplateExpression(node)) return scalar(node) ?? "…";
  return node.head.text + node.templateSpans.map((span) => `…${span.literal.text}`).join("");
}

function valuesOf(macro: string, call: ts.CallExpression): Filter[] {
  const args = call.arguments.map(unwrap);
  if (macro !== "default") {
    return args.slice(0, 1).map((arg) => ({ macro, name: "", value: text(arg), conditions: {} }));
  }
  const properties = args
    .filter(ts.isObjectLiteralExpression)
    .flatMap((arg) => [...arg.properties]);
  return properties.map((property) => ({
    macro,
    name: propertyName(property) ?? "**",
    value: ts.isPropertyAssignment(property) ? text(property.initializer) : "…",
    conditions: {},
  }));
}

function nest(path: string, name: string): string {
  return path === "" ? name : `${path}[${name}]`;
}

type Paths = Map<string, string | null>;

function paramsPath(expression: ts.Expression, paths: Paths): string | null {
  const node = unwrap(expression);
  if (ts.isIdentifier(node)) return paths.get(node.text) ?? null;
  if (ts.isPropertyAccessExpression(node)) return node.name.text === "params" ? "" : null;
  let base: string | null = null;
  let args: readonly ts.Expression[] = [];
  if (ts.isElementAccessExpression(node)) {
    base = paramsPath(node.expression, paths);
    args = [node.argumentExpression];
  } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const { name, expression: receiver } = node.expression;
    if (!PARAMS_READERS.includes(name.text)) return null;
    base = paramsPath(receiver, paths);
    args = name.text === "dig" ? node.arguments : node.arguments.slice(0, 1);
  }
  const names = args.map(literal);
  if (base === null || !names.every((n) => n !== null)) return null;
  return names.reduce(nest, base);
}

function permitted(path: string, filters: readonly ts.Expression[]): string[] {
  return filters.map(unwrap).flatMap((filter) => {
    const name = literal(filter);
    if (name !== null) return [nest(path, name.replace(/^:/, ""))];
    if (ts.isArrayLiteralExpression(filter)) return permitted(`${path}[]`, filter.elements);
    if (!ts.isObjectLiteralExpression(filter)) return [nest(path, "*")];
    return filter.properties.flatMap((property) => {
      const key = propertyName(property);
      const at = key === null ? path : nest(path, key);
      if (key === null || !ts.isPropertyAssignment(property)) return [nest(at, "*")];
      return permittedValue(at, unwrap(property.initializer));
    });
  });
}

function permittedValue(path: string, value: ts.Expression): string[] {
  if (ts.isArrayLiteralExpression(value)) {
    return value.elements.length === 0 ? [`${path}[]`] : permitted(path, value.elements);
  }
  if (ts.isObjectLiteralExpression(value) && value.properties.length === 0) return [`${path}{}`];
  return permitted(path, [value]);
}

export function tsFilters(source: string, file: string, macros = FILTER_MACROS): TsFilters {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, false);
  const found: TsFilters = { filters: [], permits: [] };
  const names = new Set(macros.map((macro) => snakeToCamel(macro)));
  let paths: Paths = new Map([["params", ""]]);
  const visit = (node: ts.Node): void => {
    const saved = paths;
    if (ts.isFunctionLike(node)) {
      paths = new Map(saved);
      for (const { name } of node.parameters) if (ts.isIdentifier(name)) paths.delete(name.text);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression: receiver } = node.expression;
      if (names.has(name.text)) found.filters.push(...filtersOf(name.text, node, sf));
      if (name.text === "default" || STREAMS.includes(name.text)) {
        found.filters.push(...valuesOf(name.text, node));
      }
      if (name.text === "permit" || name.text === "expect") {
        const path = paramsPath(receiver, paths);
        const filters = node.arguments
          .map(unwrap)
          .flatMap((arg) => (ts.isArrayLiteralExpression(arg) ? [...arg.elements] : [arg]));
        if (path !== null || name.text === "permit") {
          found.permits.push(...permitted(path ?? "*", filters));
        }
      }
    }
    ts.forEachChild(node, visit);
    paths = saved;
    const [name, value] = ts.isVariableDeclaration(node)
      ? [node.name, node.initializer]
      : ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ? [node.left, node.right]
        : [];
    if (name && value && ts.isIdentifier(name)) paths.set(name.text, paramsPath(value, paths));
  };
  visit(sf);
  return found;
}

export function filterName({ macro, name, value, conditions }: Filter): string {
  if (value !== undefined) {
    const key = name === "" ? "" : `${name}: `;
    return `${macro} ${key}${value === "…" ? value : JSON.stringify(value)}`;
  }
  const options = Object.entries(conditions).map(([key, names]) =>
    key === "**" ? key : `${key}: ${names === null ? "…" : `[${names.join(", ")}]`}`,
  );
  return [`${macro} ${name}`.trim(), ...options].join(", ");
}

export function isSameName(ruby: string, port: string): boolean {
  const [name, ported] = [ruby, port].map((n) => n.replace(/^:/, ""));
  return name === ported || (rubyMethodToTsIgnoringSkip(name) ?? []).includes(ported);
}

function isSameCallback(ruby: string, port: string): boolean {
  if (ruby.startsWith(":") && port.startsWith(":")) return isSameName(ruby, port);
  return ruby.split("::").at(-1) === port.split(".").at(-1);
}

function isSameConditions(ruby: Conditions, port: Conditions): boolean {
  const keys = Object.keys(ruby);
  if (keys.sort().join() !== Object.keys(port).sort().join()) return false;
  return keys.every((key) => {
    const [names, found] = [ruby[key], port[key]];
    if (names === null || found === null) return names === found;
    return names.length === found.length && names.every((n) => found.some((p) => isSameName(n, p)));
  });
}

function matchEach<R, P>(ruby: readonly R[], port: readonly P[], isSame: (r: R, p: P) => boolean) {
  const left = [...port];
  return ruby.map((item) => {
    const i = left.findIndex((ported) => isSame(item, ported));
    return i !== -1 && left.splice(i, 1).length > 0;
  });
}

export function matchFilters(ruby: readonly Filter[], port: readonly Filter[]): boolean[] {
  return matchEach(ruby, port, (r, p) => {
    if (snakeToCamel(r.macro) !== p.macro || r.value !== p.value) return false;
    if (r.value !== undefined) return snakeToCamel(r.name) === snakeToCamel(p.name);
    return isSameCallback(r.name, p.name) && isSameConditions(r.conditions, p.conditions);
  });
}

export function matchPermits(ruby: readonly { name: string }[], port: readonly string[]) {
  return matchEach(ruby, port, (r, p) => snakeToCamel(r.name) === snakeToCamel(p));
}
