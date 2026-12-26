import * as ts from "typescript-5";
import { rubyMethodToTsIgnoringSkip, snakeToCamel } from "./conventions.js";

export type Conditions = Record<string, string[] | null>;

export interface Filter {
  macro: string;
  name: string;
  conditions: Conditions;
}

export interface TsFilters {
  filters: Filter[];
  permits: string[];
}

export const FILTER_MACROS: readonly string[] = ["", "prepend_", "append_", "skip_"].flatMap(
  (prefix) => ["before", "after", "around"].map((kind) => `${prefix}${kind}_action`),
);

const INLINE = "{ }";
const CONDITIONS = ["only", "except", "if", "unless"];
const PARAMS_READERS = ["require", "fetch", "get", "dig", "expect"];

function unwrap(node: ts.Expression): ts.Expression {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isAwaitExpression(node)
  ) {
    return unwrap(node.expression);
  }
  return node;
}

function literal(node: ts.Expression | undefined): string | null {
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}

function literals(node: ts.Expression): string[] | null {
  const names = ts.isArrayLiteralExpression(node) ? node.elements.map(literal) : [literal(node)];
  return names.every((n) => n !== null) ? names : null;
}

function propertyName(property: ts.ObjectLiteralElementLike): string | null {
  const { name } = property;
  return name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null;
}

function conditionsOf(options: ts.ObjectLiteralExpression): Conditions {
  const conditions: Conditions = {};
  for (const property of options.properties) {
    if (ts.isSpreadAssignment(property)) conditions["**"] = null;
    const key = propertyName(property);
    if (key === null || !CONDITIONS.includes(key)) continue;
    conditions[key] = ts.isPropertyAssignment(property)
      ? literals(unwrap(property.initializer))
      : null;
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
      names.push(INLINE);
    }
  }
  return (names.length === 0 ? [""] : names).map((name) => ({ macro, name, conditions }));
}

function nest(path: string, name: string): string {
  return path === "" ? name : `${path}[${name}]`;
}

function paramsPath(expression: ts.Expression): string | null {
  const node = unwrap(expression);
  if (ts.isIdentifier(node)) return node.text === "params" ? "" : null;
  if (ts.isPropertyAccessExpression(node)) return node.name.text === "params" ? "" : null;
  let base: string | null = null;
  let args: readonly ts.Expression[] = [];
  if (ts.isElementAccessExpression(node)) {
    base = paramsPath(node.expression);
    args = [node.argumentExpression];
  } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const { name, expression: receiver } = node.expression;
    if (!PARAMS_READERS.includes(name.text)) return null;
    base = paramsPath(receiver);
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
      if (key === null || !ts.isPropertyAssignment(property)) return [nest(path, key ?? "*")];
      return permittedValue(nest(path, key), unwrap(property.initializer));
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

export function tsFilters(
  source: string,
  fileName: string,
  macros: readonly string[] = FILTER_MACROS,
): TsFilters {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ESNext, false);
  const found: TsFilters = { filters: [], permits: [] };
  const names = new Set(macros.map((macro) => snakeToCamel(macro)));
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression: receiver } = node.expression;
      if (names.has(name.text)) found.filters.push(...filtersOf(name.text, node, sf));
      if (name.text === "permit" || name.text === "expect") {
        const path = paramsPath(receiver);
        const filters = node.arguments
          .map(unwrap)
          .flatMap((arg) => (ts.isArrayLiteralExpression(arg) ? [...arg.elements] : [arg]));
        if (path !== null || name.text === "permit") {
          found.permits.push(...permitted(path ?? "*", filters));
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

export function filterName({ macro, name, conditions }: Filter): string {
  const options = Object.entries(conditions).map(([key, names]) => {
    if (key === "**") return "**";
    return `${key}: ${names === null ? "…" : `[${names.join(", ")}]`}`;
  });
  return [`${macro} ${name}`.trim(), ...options].join(", ");
}

function isSameName(ruby: string, port: string): boolean {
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
    const [names, ported] = [ruby[key], port[key]];
    if (names === null || ported === null) return true;
    if (names.length !== ported.length) return false;
    return names.every((n) => ported.some((p) => isSameName(n, p)));
  });
}

export function matchFilters(ruby: readonly Filter[], port: readonly Filter[]): boolean[] {
  const left = [...port];
  return ruby.map((filter) => {
    const i = left.findIndex(
      (ported) =>
        ported.macro === snakeToCamel(filter.macro) &&
        isSameCallback(filter.name, ported.name) &&
        isSameConditions(filter.conditions, ported.conditions),
    );
    if (i !== -1) left.splice(i, 1);
    return i !== -1;
  });
}

function isSameKey(ruby: string, port: string): boolean {
  const [a, b] = [ruby, port].map((key) => snakeToCamel(key));
  const isUnder = (any: string, key: string): boolean =>
    any.startsWith("*[") && key.endsWith(any.slice(1));
  return a === b || isUnder(a, b) || isUnder(b, a);
}

export function isPermitted(key: string, permits: readonly string[]): boolean {
  return permits.some((permit) => isSameKey(key, permit));
}
