import * as ts from "typescript-5";
import type { FileResult, ItemResult, RubyFile, RubyMacro, RubyOwner } from "./app-compare.js";
import { declaredNames, isSameName, propertyName, unwrap } from "./controllers.js";
import { exportedName, rubyFileToTs, snakeToCamel } from "./conventions.js";
import { ExtractCache } from "./extract-cache.js";
import type { App } from "./load-config.js";
import { underscore, type Inflections } from "./readiness.js";
import { UNINFLECTED, print, schemaItems } from "./schema.js";
import { File } from "./sibling.js";

type Options = Record<string, unknown>;
type Fn = ts.ArrowFunction | ts.FunctionExpression;

type Receivers = ReadonlyMap<string, Options>;

type AppMacros = NonNullable<App["levels"]["models"]["macros"]>;

export interface TsMacro {
  owner: string;
  macro: string;
  name: string;
  options: Options;
}

export const NON_LITERAL = "<non-literal>";

export const LAMBDA = "<lambda>";

const ASSOCIATIONS = ["hasMany", "hasOne", "belongsTo", "hasAndBelongsToMany", "delegatedType"];

const COLUMN_NAMED = ["enum", "hasSecurePassword", "store", "storeAccessor", "serialize"];
const ATTACHED = ["scope", "hasOneAttached", "hasManyAttached", "hasRichText"];
const NAMED = ["hasSecureToken", "attribute", "generatesTokenFor", "aliasAttribute"];
const ATTRIBUTES = [...ATTACHED, ...NAMED, ...COLUMN_NAMED];

const SEVERAL =
  /^(delegate|include|normalizes|encrypts|attrReadonly|acceptsNestedAttributesFor|validates?|validates[A-Z]\w*|(before|after|around)[A-Z]\w*)$/;

const ATTRIBUTE_NAMED =
  /^(validates(?!With$)\w*|normalizes|encrypts|attribute|aliasAttribute|attrReadonly|hasSecureToken)$/;

const DEFAULT_NAMES: Options = { hasSecurePassword: "password", hasSecureToken: "token" };

const SUPERCLASS = "extends";

const MACHINE_ITEM = /^aasm (state|event)$/;

export const CODE_KEYS = [
  "afterAdd",
  "afterRemove",
  "as",
  "beforeAdd",
  "beforeRemove",
  "dependent",
  "exceptOn",
  "if",
  "inverseOf",
  "on",
  "rejectIf",
  "source",
  "through",
  "to",
  "unless",
];

function isOptions(value: unknown): value is Options {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFunction(node: ts.Node): node is Fn {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

function isNullish(node: ts.Expression): boolean {
  const isUndefined = ts.isIdentifier(node) && node.text === "undefined";
  return isUndefined || node.kind === ts.SyntaxKind.NullKeyword;
}

function deepMerge(hash: Options, other: Options): Options {
  const merged = { ...hash };
  for (const [key, value] of Object.entries(other)) {
    const own = Object.hasOwn(hash, key) ? hash[key] : undefined;
    merged[key] = isOptions(own) && isOptions(value) ? deepMerge(own, value) : value;
  }
  return merged;
}

export function literal(expression: ts.Expression): unknown {
  const node = unwrap(expression);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const value = literal(node.operand);
    return typeof value === "number" ? -value : NON_LITERAL;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (isNullish(node)) return node.kind === ts.SyntaxKind.NullKeyword ? null : undefined;
  if (ts.isArrayLiteralExpression(node)) return literals(node.elements);
  if (ts.isObjectLiteralExpression(node)) return pairs(node);
  return NON_LITERAL;
}

function literals(nodes: readonly ts.Expression[]): unknown {
  return nodes.some(ts.isSpreadElement) ? NON_LITERAL : nodes.map(literal);
}

function pairs(object: ts.ObjectLiteralExpression): Options {
  const read = object.properties.map((property): [string, unknown] => {
    if (ts.isSpreadAssignment(property)) return ["**", NON_LITERAL];
    const { name } = property;
    const key = ts.isNumericLiteral(name) ? name.text : propertyName(property);
    const isWritten = ts.isPropertyAssignment(property);
    return [key ?? NON_LITERAL, isWritten ? literal(property.initializer) : NON_LITERAL];
  });
  return Object.fromEntries(read.filter(([, value]) => value !== undefined));
}

function optionsOf(node: ts.Expression | undefined): Options {
  if (!node || isNullish(node) || isFunction(node)) return {};
  return ts.isObjectLiteralExpression(node) ? pairs(node) : { "**": NON_LITERAL };
}

function dotted(node: ts.Expression): string {
  if (ts.isIdentifier(node)) return node.text;
  if (!ts.isPropertyAccessExpression(node)) return NON_LITERAL;
  const base = dotted(node.expression);
  return base === NON_LITERAL ? base : `${base}.${node.name.text}`;
}

function nameOf(node: ts.Expression): string {
  if (ts.isStringLiteralLike(node)) return node.text.replace(/^:/, "");
  const name = dotted(node);
  return /^[A-Z]/.test(name) ? name : NON_LITERAL;
}

function isBuiltIn(macro: string): boolean {
  return SEVERAL.test(macro) || [...ASSOCIATIONS, ...ATTRIBUTES].includes(macro);
}

function severalRows(
  macro: string,
  args: readonly ts.Expression[],
  inherited: Options,
): Omit<TsMacro, "owner">[] {
  const isLoneBlock = args.length === 1 && isFunction(args[0]);
  const given = args.find(ts.isObjectLiteralExpression);
  const options = isLoneBlock ? {} : deepMerge(inherited, optionsOf(given));
  const flat = args.flatMap((arg) =>
    ts.isArrayLiteralExpression(arg) ? arg.elements.map(unwrap) : [arg],
  );
  let named = flat.filter((arg) => !ts.isObjectLiteralExpression(arg) && !isNullish(arg));
  if (/^validates/.test(macro)) named = named.filter((arg) => !isFunction(arg));
  const unnamed = isBuiltIn(macro) ? NON_LITERAL : "";
  const names = named.length === 0 ? [unnamed] : named.map(nameOf);
  return names.map((name) => ({ macro, name, options }));
}

function singleRow(
  macro: string,
  args: readonly ts.Expression[],
  inherited: Options,
): Omit<TsMacro, "owner"> {
  const isNamed = args.length > 0 && !ts.isObjectLiteralExpression(args[0]);
  const first = isNamed ? args[0] : undefined;
  const rest = isNamed ? args.slice(1) : args;
  const fallback = String(DEFAULT_NAMES[macro] ?? NON_LITERAL);
  const name = first === undefined || isNullish(first) ? fallback : nameOf(first);
  const written = rest.find(ts.isObjectLiteralExpression);
  const positional = rest.filter((arg) => !ts.isObjectLiteralExpression(arg) && !isNullish(arg));
  const withOptions = (options: Options): Omit<TsMacro, "owner"> => ({ macro, name, options });

  if (macro === "scope") return withOptions({});
  if (macro === "enum") {
    const [values, options] = rest;
    if (values === undefined) return withOptions(inherited);
    const isMerged = options === undefined && ts.isObjectLiteralExpression(values);
    const read = literal(values);
    if (isMerged) return withOptions({ values: deepMerge(inherited, read as Options) });
    return withOptions({ values: read, ...deepMerge(inherited, optionsOf(options)) });
  }
  if (macro === "storeAccessor") {
    const keys = literals(
      positional.flatMap((arg) => (ts.isArrayLiteralExpression(arg) ? [...arg.elements] : [arg])),
    );
    return withOptions({ keys, ...deepMerge(inherited, optionsOf(written)) });
  }
  if (macro === "attribute" || macro === "aliasAttribute") {
    const key = macro === "attribute" ? "castType" : "oldName";
    const value = positional.length > 0 ? { [key]: literal(positional[0]) } : {};
    return withOptions({ ...value, ...deepMerge(inherited, optionsOf(written)) });
  }
  if (macro === "serialize") {
    const coder = positional.length > 0 ? { classNameOrCoder: literal(positional[0]) } : {};
    return withOptions({ ...coder, ...deepMerge(inherited, optionsOf(written)) });
  }
  if (ASSOCIATIONS.includes(macro)) {
    const hasScope = rest.length > 0 && positional[0] === rest[0];
    const options = deepMerge(inherited, optionsOf(written ?? rest[1]));
    return withOptions({ ...(hasScope ? { scope: literal(rest[0]) } : {}), ...options });
  }
  return withOptions(deepMerge(inherited, optionsOf(written ?? rest[0])));
}

function receiverName(node: ts.Expression | undefined): string {
  if (node?.kind === ts.SyntaxKind.ThisKeyword) return "this";
  return node && ts.isIdentifier(node) ? node.text : "";
}

function parameterName(fn: ts.SignatureDeclarationBase | undefined): string | null {
  const name = fn?.parameters[0]?.name;
  return name && ts.isIdentifier(name) ? name.text : null;
}

function isStatic(member: ts.ClassElement): boolean {
  const modifiers = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
  return (modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.StaticKeyword);
}

function includedHook(node: ts.Node): (ts.SignatureDeclarationBase & { body?: ts.Node }) | null {
  const isProperty = ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node);
  if (!ts.isMethodDeclaration(node) && !isProperty) return null;
  const { name } = node;
  const key = ts.isComputedPropertyName(name) ? name.expression : name;
  if (!ts.isIdentifier(key) || key.text !== "included") return null;
  if (ts.isMethodDeclaration(node)) return node;
  return node.initializer && isFunction(node.initializer) ? node.initializer : null;
}

const machineItem = (machine: string, call: string, name: unknown) => ({
  macro: `aasm ${call}`,
  name: `${machine === "default" ? "" : `${machine}.`}${typeof name === "string" ? name : NON_LITERAL}`,
  options: {},
});

function rubyMachineItems(row: RubyMacro): RubyMacro[] {
  const { name: machine, statements = [] } = row;
  return statements.flatMap(({ line, ...statement }) => {
    if (statement.call === null) {
      return rubyMachineItems({ ...row, statements: statement.statements });
    }
    if (statement.call !== "state" && statement.call !== "event") return [];
    const { call, args } = statement;
    const names = call === "state" ? args : args.slice(0, 1);
    return names.map((name) => ({ ...machineItem(machine, call, name), line }));
  });
}

function tsMachineItems(args: readonly ts.Expression[]): Omit<TsMacro, "owner">[] {
  const [first] = args;
  const isNamed = first && !ts.isObjectLiteralExpression(first) && !isFunction(first);
  const machine = !isNamed ? "default" : ts.isStringLiteralLike(first) ? first.text : NON_LITERAL;
  const block = args.find(isFunction);
  const receiver = parameterName(block);
  const found: Omit<TsMacro, "owner">[] = [];
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    if (!ts.isCallExpression(node)) return;
    const callee = unwrap(node.expression);
    if (!ts.isPropertyAccessExpression(callee)) return;
    const call = callee.name.text;
    if (receiverName(unwrap(callee.expression)) !== receiver) return;
    if (call !== "state" && call !== "event") return;
    const names = node.arguments.map(unwrap).filter((arg) => !ts.isObjectLiteralExpression(arg));
    for (const name of call === "state" ? names : names.slice(0, 1)) {
      found.push(machineItem(machine, call, literal(name)));
    }
  };
  if (block && receiver !== null) ts.forEachChild(block.body, visit);
  return found;
}

export function tsMacros(source: string, file: string, appMacros: AppMacros = {}): TsMacro[] {
  const own = Object.keys(appMacros).map((macro) => snakeToCamel(macro));
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, false);
  const found: TsMacro[] = [];

  const visitHook = (node: ts.Node, owner: string): boolean => {
    const hook = includedHook(node);
    const name = hook && parameterName(hook);
    if (hook?.body && name) visit(hook.body, owner, new Map([[name, {}]]));
    return hook !== null;
  };

  const visitClass = (node: ts.ClassLikeDeclaration, owner: string): void => {
    const receivers = new Map([["this", {}]]);
    const parent = node.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword);
    const superclass = parent ? nameOf(unwrap(parent.types[0].expression)) : NON_LITERAL;
    if (superclass !== NON_LITERAL) {
      found.push({ owner, macro: SUPERCLASS, name: superclass, options: {} });
    }
    for (const member of node.members) {
      if (ts.isClassStaticBlockDeclaration(member)) visit(member.body, owner, receivers);
      if (isStatic(member) && visitHook(member, owner)) continue;
      if (!ts.isPropertyDeclaration(member) || !member.initializer || !isStatic(member)) continue;
      const isNested = ts.isClassExpression(member.initializer);
      const name = isNested ? (propertyName(member) ?? owner) : owner;
      visit(member.initializer, name, receivers);
    }
  };

  const visitCall = (node: ts.CallExpression, owner: string, receivers: Receivers): void => {
    const args = node.arguments.map(unwrap);
    const callee = unwrap(node.expression);
    const [target, ...rest] = args;
    const add = (rows: Omit<TsMacro, "owner">[], to = owner): void => {
      found.push(...rows.map((row) => ({ owner: to, ...row })));
    };
    if (ts.isPropertyAccessExpression(callee)) {
      const macro = callee.name.text;
      if (macro === "included" && rest[0] && isFunction(rest[0])) {
        const concern = unwrap(callee.expression);
        const host = receiverName(ts.isCallExpression(concern) ? concern.arguments[0] : concern);
        return visit(rest[0].body, host, new Map([["this", {}]]));
      }
      if (macro === "call" && nameOf(callee.expression).endsWith(".appendFeatures") && rest[0]) {
        return add(severalRows("include", args.slice(0, 1), {}), receiverName(rest[0]));
      }
      const inherited = receivers.get(receiverName(unwrap(callee.expression)));
      if (inherited && macro === "aasm") return add(tsMachineItems(args));
      const isSeveral = SEVERAL.test(macro) || (own.includes(macro) && !isBuiltIn(macro));
      if (inherited && isSeveral) return add(severalRows(macro, args, inherited));
      if (inherited && isBuiltIn(macro)) return add([singleRow(macro, args, inherited)]);
      if (macro === "call" && receiverName(callee.expression) === "delegate" && target) {
        const isPrototype =
          ts.isPropertyAccessExpression(target) && target.name.text === "prototype";
        const host = isPrototype ? target.expression : target;
        if (receivers.has(receiverName(host))) return add(severalRows("delegate", rest, {}));
      }
    }
    if (ts.isIdentifier(callee) && target) {
      const host = receiverName(target);
      const inherited = receivers.get(host);
      if (callee.text === "include" && inherited) return add(severalRows("include", rest, {}));
      if (callee.text === "include" && receivers.size === 0 && /^[A-Z]/.test(host)) {
        return add(severalRows("include", rest, {}), host);
      }
      const [options, block] = rest;
      if (callee.text === "withOptions" && inherited && block && isFunction(block)) {
        const merged = deepMerge(inherited, optionsOf(options));
        const isRebound = ts.isFunctionExpression(block) && block.parameters.length === 0;
        const name = isRebound ? "this" : parameterName(block);
        return visit(
          block.body,
          owner,
          name === null ? receivers : new Map(receivers).set(name, merged),
        );
      }
    }
    for (const arg of args) {
      visit(ts.isArrowFunction(arg) ? arg.body : arg, owner, receivers);
    }
    visit(callee, owner, receivers);
  };

  const visit = (node: ts.Node, owner: string, receivers: Receivers): void => {
    if (ts.isClassLike(node)) return visitClass(node, node.name?.text ?? owner);
    if (ts.isCallExpression(node)) return visitCall(node, owner, receivers);
    if (visitHook(node, owner) || ts.isFunctionLike(node)) return;
    const isModule = ts.isVariableDeclaration(node) && receivers.size === 0;
    const name = isModule && ts.isIdentifier(node.name) ? node.name.text : owner;
    ts.forEachChild(node, (child) => visit(child, name, receivers));
  };
  visit(sf, "", new Map());
  return found;
}

export function camelizeKeys(options: Options): Options {
  return Object.fromEntries(
    Object.entries(options).map(([key, value]) => [
      snakeToCamel(key),
      isOptions(value) ? camelizeKeys(value) : value,
    ]),
  );
}

function labelled({ macro, options }: Pick<TsMacro, "macro" | "options">): Options {
  const { values } = options;
  if (macro !== "enum" || !Array.isArray(values)) return options;
  if (values.includes(NON_LITERAL)) return { ...options, values: NON_LITERAL };
  return { ...options, values: Object.fromEntries(values.map((label, i) => [String(label), i])) };
}

export function untagged<T>(tagged: T): T {
  return JSON.parse(JSON.stringify(tagged), (_, value) => {
    if (isOptions(value) && ("$regexp" in value || "$range" in value)) return NON_LITERAL;
    if (typeof value !== "string") return value;
    return value.replace(LAMBDA, NON_LITERAL).replace(/^:(?=\w)/, "");
  }) as T;
}

function camelized(macro: RubyMacro): Options {
  const options = labelled({ macro: macro.macro, options: untagged(macro.options) });
  const isEnum = macro.macro === "enum" && isOptions(options.values);
  return { ...camelizeKeys(options), ...(isEnum ? { values: options.values } : {}) };
}

function isSameSpelling(ruby: string, port: string): boolean {
  return isSameName(ruby, port) || isSameName(ruby, snakeToCamel(port));
}

export function printed(value: unknown): string {
  return print(value).replaceAll(`"${NON_LITERAL}"`, "…");
}

export function compareOptions(macro: string, ruby: Options, port: Options) {
  const mismatched: { key: string; detail: string }[] = [];
  const presenceOnly: string[] = [];
  const codeKeys = macro === "delegate" ? [...CODE_KEYS, "prefix"] : CODE_KEYS;
  const compare = (mine: unknown, theirs: unknown, path: string, isCode: boolean): void => {
    if (mine !== undefined && theirs !== undefined) {
      if (mine === NON_LITERAL || theirs === NON_LITERAL) return void presenceOnly.push(path);
      if (isOptions(mine) && isOptions(theirs)) return compareKeys(mine, theirs, path);
      if (Array.isArray(mine) && Array.isArray(theirs) && mine.length === theirs.length) {
        return mine.forEach((value, i) => compare(value, theirs[i], `${path}[${i}]`, isCode));
      }
      if (mine === theirs) return;
      if (typeof mine === "string" && typeof theirs === "string") {
        if ((isCode || theirs.startsWith(":")) && isSameSpelling(mine, theirs)) return;
      }
    }
    mismatched.push({ key: path, detail: `${printed(mine)} → ${printed(theirs)}` });
  };
  const compareKeys = (mine: Options, theirs: Options, at: string): void => {
    for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const [a, b] = [mine, theirs].map((o) => (Object.hasOwn(o, key) ? o[key] : undefined));
      const isCode = codeKeys.includes(key) && at !== "values";
      compare(a, b, at === "" ? key : `${at}.${key}`, isCode);
    }
  };
  compareKeys(ruby, port, "");
  return { mismatched, presenceOnly };
}

function isSameConstant(ruby: string, port: string, isWhole: boolean): boolean {
  const names = ruby.replace(/^::/, "").split("::");
  if (!isWhole) return names.at(-1) === port.split(".").at(-1);
  const flat = port.replaceAll(".", "");
  return names.some((_, i) => i < names.length - 1 && names.slice(i).join("") === flat);
}

function isSameMacro(
  ruby: RubyMacro,
  port: TsMacro,
  columns: ReadonlySet<string>,
  isWhole: boolean,
): boolean {
  const isSuperclass = port.macro === SUPERCLASS && ruby.macro === "include";
  if (!isSuperclass && snakeToCamel(ruby.macro) !== port.macro) return false;
  if (ruby.name === NON_LITERAL || port.name === NON_LITERAL) return ruby.name === port.name;
  const isAttribute = ATTRIBUTE_NAMED.test(port.macro) && columns.has(ruby.name);
  const isData = COLUMN_NAMED.includes(port.macro) || MACHINE_ITEM.test(port.macro);
  if (isAttribute || isData) return ruby.name === port.name;
  return isSameSpelling(ruby.name, port.name) || isSameConstant(ruby.name, port.name, isWhole);
}

function labelOf(owner: string, { macro, name }: Pick<TsMacro, "macro" | "name">): string {
  return `${owner} ${macro} ${name === NON_LITERAL ? "{ }" : name}`.trim();
}

function pairOwners(
  ruby: readonly string[],
  macros: readonly TsMacro[],
  declared: readonly string[],
  rubyOwners: readonly string[],
): Map<string, string> {
  const port = [...new Set(macros.map((m) => m.owner))];
  const names = new Map(ruby.map((o) => [o, exportedName(o, rubyOwners, [...port, ...declared])]));
  const paired = new Map([...names].filter(([, name]) => port.includes(name)));
  const rubyLeft = ruby.filter((o) => !paired.has(o) && !declared.includes(names.get(o)!));
  const portLeft = port.filter(
    (o) =>
      ![...names.values()].includes(o) &&
      macros.some((m) => m.owner === o && m.macro !== SUPERCLASS),
  );
  if (rubyLeft.length === 1 && portLeft.length === 1) paired.set(rubyLeft[0], portLeft[0]);
  return paired;
}

function comparedKeys(options: Options, keys: readonly string[] | undefined): Options {
  if (keys === undefined) return options;
  const named = keys.map((key) => snakeToCamel(key));
  return Object.fromEntries(
    Object.entries(options).filter(([key]) => key === "**" || named.includes(key)),
  );
}

interface MacroContext {
  columnsOf?: (owner: string) => ReadonlySet<string>;
  appMacros?: AppMacros;
  owners?: Readonly<Record<string, RubyOwner>>;
  declared?: readonly string[];
}

export function compareMacros(
  models: Readonly<Record<string, readonly RubyMacro[]>>,
  port: readonly TsMacro[],
  { columnsOf = () => new Set(), appMacros = {}, owners = {}, declared = [] }: MacroContext = {},
): Pick<FileResult, "items" | "extra"> {
  const rows = Object.entries(models).flatMap(([owner, macros]) =>
    macros
      .flatMap((macro) => (macro.statements ? rubyMachineItems(macro) : [macro]))
      .map((macro) => ({ owner, macro })),
  );
  const rubyOwners = [...new Set(rows.map((row) => row.owner))];
  const paired = pairOwners(rubyOwners, port, declared, Object.keys(owners));
  const left = new Set(port);
  for (const ported of port.filter((p) => p.macro === SUPERCLASS)) {
    const isInherited = rubyOwners.some((owner) => {
      const superclass = owners[owner]?.superclass ?? null;
      if (superclass === null || paired.get(owner) !== ported.owner) return false;
      return [true, false].some((isWhole) => isSameConstant(superclass, ported.name, isWhole));
    });
    if (isInherited) left.delete(ported);
  }
  const claimed = new Map<(typeof rows)[number], ReturnType<typeof compareOptions>>();
  for (const pass of [0, 1, 2, 3]) {
    const [isExact, isWhole] = [pass < 2, pass % 2 === 0];
    for (const row of rows.filter((r) => !claimed.has(r))) {
      const { macro } = row.macro;
      const keys = Object.hasOwn(appMacros, macro) ? appMacros[macro] : undefined;
      const options = comparedKeys(camelized(row.macro), keys);
      for (const ported of left) {
        if (ported.owner !== paired.get(row.owner)) continue;
        if (!isSameMacro(row.macro, ported, columnsOf(row.owner), isWhole)) continue;
        const compared = compareOptions(
          ported.macro,
          options,
          comparedKeys(labelled(ported), keys),
        );
        if (isExact && compared.mismatched.length > 0) continue;
        claimed.set(row, compared);
        left.delete(ported);
        break;
      }
    }
  }
  const items = rows.flatMap((row): ItemResult[] => {
    const item = {
      name: labelOf(row.owner, row.macro),
      line: row.macro.line,
      kind: "macro",
    } as const;
    const compared = claimed.get(row);
    if (!compared) return [{ ...item, status: "missing" }];
    const presenceOnly = [
      ...(row.macro.name === NON_LITERAL ? ["name"] : []),
      ...compared.presenceOnly,
    ];
    return [
      { ...item, status: "matched", ...(presenceOnly.length > 0 ? { presenceOnly } : {}) },
      ...compared.mismatched.map(({ key, detail }): ItemResult => {
        return {
          ...item,
          name: `${item.name} ${key}`,
          kind: "option",
          status: "mismatched",
          detail,
        };
      }),
    ];
  });
  const extra = [...left].filter((ported) => ported.macro !== SUPERCLASS);
  return { items, extra: extra.map((ported) => labelOf(ported.owner, ported)) };
}

export function modelColumns(
  rubyFiles: Readonly<Record<string, RubyFile>>,
  { acronyms, inflector: { pluralize, singularize } }: Inflections,
): (owner: string) => ReadonlySet<string> {
  const tables = new Map<string, Set<string>>();
  const all = new Set<string>();
  for (const { schema } of Object.values(rubyFiles)) {
    for (const { name, options } of schema ? schemaItems(schema, UNINFLECTED) : []) {
      if (!("type" in options)) continue;
      const [column] = name.split(".").slice(-1);
      const table = name.slice(0, -column.length - 1);
      tables.set(table, (tables.get(table) ?? new Set()).add(column));
      all.add(column);
    }
  }
  const owners = new Map<string, RubyOwner>();
  const reopened = Object.values(rubyFiles).flatMap((f) => Object.entries(f.owners ?? {}));
  for (const [name, owner] of reopened) {
    const known = owners.get(name);
    const superclass = known?.superclass ?? owner.superclass;
    const abstract = known?.abstract || owner.abstract;
    owners.set(name, { ...known, ...owner, superclass, abstract });
  }
  const singletons = Object.values(rubyFiles).flatMap((f) => f.methods.filter((m) => m.singleton));
  const isPrefixed = (scope: string) =>
    singletons.some((m) => m.owner === scope && m.name === "table_name_prefix");
  const tableOf = (name: string, seen: readonly string[] = []): string | null | undefined => {
    const { class: isClass, superclass, table, abstract } = owners.get(name) ?? {};
    if (!isClass || superclass === undefined || seen.includes(name)) return undefined;
    if (table !== undefined) return table || undefined;
    if (superclass === null) return "";
    const scopes = name.split("::").map((_, i, names) => names.slice(0, -1 - i).join("::"));
    const parent = (superclass.startsWith("::") ? [""] : scopes)
      .map((scope) => `${scope}::${superclass.replace(/^::/, "")}`.replace(/^::/, ""))
      .find((constant) => constant !== name && owners.has(constant));
    if (parent === undefined && !/^(::)?ActiveRecord::Base$/.test(superclass)) return undefined;
    const inherited = parent === undefined ? null : tableOf(parent, [...seen, name]);
    if (inherited !== null || abstract) return inherited;
    const tableIn = (scope: string) => tableOf(scope, [...seen, name]);
    const scope =
      scopes.find((s) => isPrefixed(s) || ![undefined, ""].includes(tableIn(s)!)) ?? name;
    const prefix = isPrefixed(scope) ? `${underscore(scope, acronyms)}_` : "";
    const parentTable = owners.get(scopes[0])?.abstract ? null : tableIn(scopes[0]);
    if (parentTable === undefined && owners.get(scopes[0])?.class) return undefined;
    const contained = parentTable ? `${singularize(parentTable)}_` : "";
    return `${prefix}${contained}${pluralize(underscore(name.split("::").at(-1)!, acronyms))}`;
  };
  return (owner) => {
    const table = tableOf(owner);
    return table === "" ? new Set() : (tables.get(table ?? "") ?? all);
  };
}

export async function compareModels(
  app: Pick<App, "tsRoot"> & Partial<Pick<App, "levels">>,
  rubyFiles: Record<string, RubyFile>,
  inflections: Inflections,
  cache: ExtractCache = new ExtractCache(),
): Promise<FileResult[]> {
  const results: FileResult[] = [];
  const { macros: appMacros } = app.levels?.models ?? {};
  const columnsOf = modelColumns(rubyFiles, inflections);
  for (const [rubyFile, { models = {}, owners }] of Object.entries(rubyFiles)) {
    if (Object.keys(models).length === 0) continue;
    const tsFile = rubyFileToTs(rubyFile);
    const file = File.join(app.tsRoot, tsFile);
    const isPorted = await File.isExistAsync(file);
    let port: { macros: TsMacro[]; declared: string[] } = { macros: [], declared: [] };
    if (isPorted) {
      const source = await File.readAsync(file);
      const read = { [tsFile]: source };
      const parse = () => {
        const sf = ts.createSourceFile(tsFile, source, ts.ScriptTarget.ESNext, false);
        const macros = tsMacros(source, tsFile, appMacros);
        return { [tsFile]: { macros, declared: declaredNames(sf) } };
      };
      port = (await cache.fetch("models", read, parse))[tsFile];
    }
    const { macros, declared } = port;
    const compared = compareMacros(models, macros, { columnsOf, appMacros, owners, declared });
    if (compared.items.length === 0 && compared.extra.length === 0) continue;
    results.push({ rubyFile, tsFile: isPorted ? tsFile : null, surface: "models", ...compared });
  }
  return results;
}
