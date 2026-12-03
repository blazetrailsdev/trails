import ts from "typescript-5";
import { createVirtualizedProgram, type TscPlugin } from "@blazetrails/tsc-core";
import { modelsPlugins } from "../models-plugins.js";
import {
  SchemaGenerator,
  createFormatter,
  createParser,
  DEFAULT_CONFIG,
  type CompletedConfig,
  type Schema,
} from "ts-json-schema-generator";
import { camelize } from "@blazetrails/activesupport";
import { statusCode as rackStatusCode } from "@blazetrails/rack";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { openapiClient } from "./openapi-client.js";

export interface OpenapiRoute {
  verb: string;
  path: string;
  reqs: string;
}

export interface OpenapiResult {
  document: Record<string, unknown>;
  output?: string;
  warnings: string[];
  changes?: string[];
}

interface Body {
  alias: string;
  text: string;
  component?: string;
  array?: boolean;
  type?: ts.Type;
}

interface Render {
  type: ts.Type;
  node: ts.Node;
}

interface Pending {
  target: Record<string, unknown>;
  key: string;
  wrap: (schema: unknown) => unknown;
  aliases: Body[];
  where: string;
}

const PRINT = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType;
const SCOPED = ts.TypeFormatFlags.NoTruncation;
const ALIAS = "TrailsOpenapi";

const IMPORT_TYPE =
  /import\("(?![^"]*\.json")((?:\.{0,2}\/|[A-Za-z]:\/)[^"]+?)(?:\.[cm]?[jt]s)?"(?:, \{[^)]*\})?\)/g;
const OPTIONAL = /\([^()]*\)/;
const UNTYPED = new Set(["unknown", "any", "Record<string, unknown>", "Record<string, any>"]);

export class OpenapiFormatter {
  readonly routes: OpenapiRoute[] = [];

  header(): void {}
  sectionTitle(): void {}
  noRoutes(): void {}
  section(routes: OpenapiRoute[]): void {
    this.routes.push(...routes);
  }
  result(): OpenapiRoute[] {
    return this.routes;
  }
}

export function openapiDocument(
  program: ts.Program,
  routes: readonly OpenapiRoute[],
  info: { title: string; version: string } = { title: "API", version: "1.0.0" },
  plugins: readonly TscPlugin[] = [],
): OpenapiResult {
  const checker = program.getTypeChecker();
  const warnings: string[] = [];
  const pending: Pending[] = [];
  const sources: { file: ts.SourceFile; text: string }[] = [];
  const paths: Record<string, Record<string, unknown>> = {};
  const components = new Map<string, { alias: string; type: ts.Type; key: string }>();
  const named = new Map<ts.Type, string>();
  const print = (type: ts.Type, node: ts.Node, depth = 0): string => {
    const body = settled(checker, type);
    if (!shaped(checker, body)) return checker.typeToString(body, node, SCOPED);
    if (depth > 8) return "unknown";
    const inner = (member: ts.Type): string => print(member, node, depth + 1);
    if (checker.isArrayType(body)) {
      return `(${inner(checker.getTypeArguments(body as ts.TypeReference)[0])})[]`;
    }
    if (body.isUnion()) {
      const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
      return [...body.types]
        .sort((a, b) => (a.flags & nullish ? 1 : 0) - (b.flags & nullish ? 1 : 0))
        .map(inner)
        .join(" | ");
    }
    if (body.isIntersection()) return `(${body.types.map(inner).join(" & ")})`;
    const members = checker.getPropertiesOfType(body).map((prop) => {
      const optional = prop.flags & ts.SymbolFlags.Optional ? "?" : "";
      return `${JSON.stringify(prop.name)}${optional}: ${inner(checker.getTypeOfSymbol(prop))}`;
    });
    for (const info of checker.getIndexInfosOfType(body)) {
      members.push(`[key: ${checker.typeToString(info.keyType)}]: ${inner(info.type)}`);
    }
    return `{ ${members.join("; ")} }`;
  };
  const source = (text: string, node: ts.Node): string => {
    const alias = `${ALIAS}${sources.length}`;
    sources.push({
      file: node.getSourceFile(),
      text: `export type ${alias} = ${text.replace(IMPORT_TYPE, 'import("$1.js")')};`,
    });
    return alias;
  };
  const component = (model: { name: string; type: ts.Type }, node: ts.Node): string => {
    const key = checker.typeToString(model.type, undefined, PRINT);
    let name = model.name;
    while (components.has(name) && components.get(name)!.key !== key) {
      name = `${name}_${fnv(key)}`;
    }
    named.set(model.type, name);
    if (!components.has(name)) {
      const aliased = model.type.aliasSymbol !== undefined;
      const at = aliased ? node : (model.type.symbol?.declarations?.[0] ?? node);
      const text =
        aliased && !shaped(checker, model.type)
          ? checker.typeToString(model.type, node, SCOPED | ts.TypeFormatFlags.InTypeAlias)
          : print(model.type, at);
      components.set(name, { alias: source(text, at), type: model.type, key });
      for (const inner of nestedModels(checker, model.type)) component(inner, at);
    }
    return name;
  };
  const body = ({ type, node }: Render, text: string): Body => {
    const model = componentFor(checker, type);
    if (!model) {
      for (const inner of nestedModels(checker, type)) component(inner, node);
      return { alias: source(text, node), text, type };
    }
    const name = component(model, node);
    return { alias: components.get(name)!.alias, text, component: name, array: model.array };
  };

  for (const route of routes) {
    const [endpoint] = route.reqs.split(" ");
    const hash = endpoint.indexOf("#");
    if (hash === -1) continue;
    const controller = endpoint.slice(0, hash);
    const action = endpoint.slice(hash + 1);
    const where = `${camelize(controller)}Controller#${camelize(action, false)}`;
    const method = findAction(program, controller, action);
    const bare = new Map<string, boolean>();
    const renders = method
      ? findRenders(checker, method, where, warnings, bare)
      : new Map<string, Render[]>();
    const reads = method ? findParams(checker, method) : undefined;
    const responses: Record<string, unknown> = {};
    const op: Record<string, unknown> = { operationId: `${controller}#${action}`, responses };
    const parameters = pathParameters(route.path);
    if (parameters.length > 0) op.parameters = parameters;
    if (reads) {
      const documented = new Set(parameters.map(({ name }) => name as string));
      const verbs = route.verb.split("|");
      const members: string[] = [];
      let required = false;
      if (reads.permit) {
        const { key, names } = reads.permit;
        const fetched = new Set([
          ...reads.permitInner,
          ...(key === undefined ? [] : (reads.inner.get(key) ?? [])),
        ]);
        const inner = [...reads.permit.members].map(([name, member]) =>
          fetched.has(name)
            ? member.replace(`${JSON.stringify(name)}?:`, `${JSON.stringify(name)}:`)
            : member,
        );
        if (key === undefined) members.push(...inner);
        else members.push(`${JSON.stringify(key)}: { ${inner.join("; ")} }`);
        for (const name of names) documented.add(name);
        required =
          key !== undefined || [...reads.permit.members.keys()].some((name) => fetched.has(name));
      }
      if (verbs.some((verb) => verb === "POST" || verb === "PUT" || verb === "PATCH")) {
        for (const [key, scalar] of reads.scalars) {
          if (documented.has(key)) continue;
          documented.add(key);
          required ||= scalar.required;
          const text =
            propertyShape(
              checker,
              scalar.params,
              key,
              scalar.node,
              reads.binary,
              reads.inner.get(key) ?? new Set(),
            ) ?? scalar.fallback;
          members.push(`${JSON.stringify(key)}${scalar.required ? "" : "?"}: ${text}`);
        }
      }
      for (const key of reads.permitKeys) {
        if (!reads.permit?.members.has(key)) {
          warnings.push(`${where}: params read not documented (${key})`);
        }
      }
      for (const key of reads.keys) {
        if (!documented.has(key)) warnings.push(`${where}: params read not documented (${key})`);
      }
      if (members.length > 0) {
        const text = `{ ${members.join("; ")} }`;
        const type = reads.binary.length > 0 ? "multipart/form-data" : "application/json";
        const requestBody = { required, content: { [type]: {} } };
        op.requestBody = requestBody;
        pending.push({
          target: requestBody,
          key: "content",
          wrap: (schema) => ({ [type]: { schema: binaryFormat(schema, reads.binary) } }),
          aliases: [{ alias: source(text, method!), text }],
          where,
        });
      } else if (reads.raw) {
        const { json, type, node } = reads.raw;
        const content = json ? "application/json" : "application/octet-stream";
        const requestBody: Record<string, unknown> = {
          required: false,
          content: { [content]: {} },
        };
        op.requestBody = requestBody;
        if (!json) {
          requestBody.content = { [content]: { schema: { type: "string", format: "binary" } } };
        } else if (type === undefined || UNTYPED.has(print(type, node))) {
          warnings.push(`${where}: request body is untyped`);
        } else {
          pending.push({
            target: requestBody,
            key: "content",
            wrap: (schema) => ({ [content]: { schema } }),
            aliases: [body({ type, node }, print(type, node))],
            where,
          });
        }
      }
    }
    for (const [status, types] of renders) {
      const aliases: Pending["aliases"] = [];
      for (const render of types) {
        const { type } = render;
        const text = print(type, render.node);
        if (UNTYPED.has(text) || type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
          warnings.push(`${where}: json body is untyped (${text})`);
          aliases.length = 0;
          break;
        }
        aliases.push(body(render, text));
      }
      responses[status] = { description: status, content: { "application/json": {} } };
      if (aliases.length > 0) {
        pending.push({
          target: responses,
          key: status,
          wrap: (schema) => ({ description: status, content: { "application/json": { schema } } }),
          aliases,
          where,
        });
      }
    }
    for (const [status, redirect] of bare) {
      responses[status] ??= redirect
        ? { description: status, headers: { Location: { schema: { type: "string" } } } }
        : { description: status };
    }
    if (renders.size === 0 && bare.size === 0) responses.default = { description: "default" };
    for (const verb of route.verb.split("|")) {
      if (verb === "") continue;
      (paths[openapiPath(route.path)] ??= {})[verb.toLowerCase()] = op;
    }
  }

  const document: Record<string, unknown> = { openapi: "3.1.0", info, paths };
  if (pending.length > 0) {
    const schemas = generateSchemas(program, sources, plugins);
    const used: Record<string, unknown> = {};
    const hoist = (rendered: ts.Type | undefined, schema: unknown, depth = 0): unknown => {
      if (!rendered || depth > 8 || schema === null || typeof schema !== "object") return schema;
      const type = settled(checker, rendered);
      const name = depth > 0 ? named.get(type) : undefined;
      if (name !== undefined && schemas[components.get(name)!.alias] !== undefined) {
        use(name);
        return { $ref: `#/components/schemas/${name}` };
      }
      const node = schema as Record<string, unknown>;
      if (type.isUnion()) {
        const arms = type.types.filter(
          (arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)),
        );
        if (arms.length !== 1) return schema;
        if (!Array.isArray(node.anyOf)) return hoist(arms[0], schema, depth);
        return {
          ...node,
          anyOf: node.anyOf.map((arm) =>
            (arm as { type?: unknown }).type === "null" ? arm : hoist(arms[0], arm, depth),
          ),
        };
      }
      if (checker.isArrayType(type) && node.items !== undefined) {
        const [element] = checker.getTypeArguments(type as ts.TypeReference);
        return { ...node, items: hoist(element, node.items, depth + 1) };
      }
      if (!(type.flags & ts.TypeFlags.Object) || node.properties === undefined) return schema;
      const properties = { ...(node.properties as Record<string, unknown>) };
      for (const prop of checker.getPropertiesOfType(type)) {
        if (!(prop.name in properties)) continue;
        properties[prop.name] = hoist(
          checker.getTypeOfSymbol(prop),
          properties[prop.name],
          depth + 1,
        );
      }
      return { ...node, properties };
    };
    const use = (name: string): void => {
      if (name in used) return;
      const { alias, type } = components.get(name)!;
      used[name] = null;
      used[name] = hoist(type, schemas[alias]);
    };
    for (const { target, key, wrap, aliases, where } of pending) {
      const unnamed = aliases.find(({ alias }) => schemas[alias] === undefined);
      if (unnamed) {
        warnings.push(`${where}: json body type cannot be named (${unnamed.text})`);
        continue;
      }
      const [first, ...rest] = aliases.map(({ alias, component, array, type }) => {
        if (component === undefined) return hoist(type, schemas[alias]);
        use(component);
        const ref = { $ref: `#/components/schemas/${component}` };
        return array ? { type: "array", items: ref } : ref;
      });
      target[key] = wrap(rest.length === 0 ? first : { oneOf: [first, ...rest] });
    }
    if (Object.keys(used).length > 0) document.components = { schemas: used };
  }

  return { document: canonical(document) as Record<string, unknown>, warnings };
}

function settled(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  return checker.getAwaitedType(type) ?? type;
}

function shaped(checker: ts.TypeChecker, type: ts.Type): boolean {
  const body = settled(checker, type);
  if (checker.isArrayType(body)) {
    return shaped(checker, checker.getTypeArguments(body as ts.TypeReference)[0]);
  }
  if (body.isUnionOrIntersection()) return body.types.some((member) => shaped(checker, member));
  if (!(body.flags & ts.TypeFlags.Object)) return false;
  if (body.symbol?.escapedName === ts.InternalSymbolName.Class) return true;
  if (!((body as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped)) return false;
  const infos = checker.getIndexInfosOfType(body);
  return infos.length === 0 || infos.some((info) => shaped(checker, info.type));
}

function componentFor(
  checker: ts.TypeChecker,
  type: ts.Type,
): { name: string; type: ts.Type; array: boolean } | undefined {
  let array = false;
  if (checker.isArrayType(type)) {
    type = checker.getTypeArguments(type as ts.TypeReference)[0];
    array = true;
  }
  type = settled(checker, type);
  const args = type.aliasTypeArguments ?? [];
  if (type.aliasSymbol && args.length > 0) {
    const model = isModel(args[0]) ? args[0] : args.find(isModel);
    if (!model) return undefined;
    const options = args
      .filter((arg) => arg !== model)
      .map((arg) => checker.typeToString(arg, undefined, SCOPED))
      .join(", ");
    const name = options === "" ? model.symbol.name : `${model.symbol.name}_${fnv(options)}`;
    return { name, type, array };
  }
  return isModel(type) ? { name: type.symbol.name, type, array } : undefined;
}

function nestedModels(
  checker: ts.TypeChecker,
  root: ts.Type,
): { name: string; type: ts.Type; array: boolean }[] {
  const found: { name: string; type: ts.Type; array: boolean }[] = [];
  const seen = new Set<ts.Type>([root]);
  const visit = (type: ts.Type, depth: number): void => {
    if (depth > 8) return;
    const arms = type.isUnion() ? type.types : [type];
    for (const arm of arms) {
      const inner = settled(
        checker,
        checker.isArrayType(arm) ? checker.getTypeArguments(arm as ts.TypeReference)[0] : arm,
      );
      if (seen.has(inner) || !(inner.flags & ts.TypeFlags.Object)) continue;
      seen.add(inner);
      const model = componentFor(checker, inner);
      if (model) {
        found.push(model);
        continue;
      }
      if (inner.symbol?.declarations?.some((d) => d.getSourceFile().isDeclarationFile)) continue;
      for (const prop of checker.getPropertiesOfType(inner)) {
        visit(checker.getTypeOfSymbol(prop), depth + 1);
      }
    }
  };
  for (const prop of root.flags & ts.TypeFlags.Object ? checker.getPropertiesOfType(root) : []) {
    visit(checker.getTypeOfSymbol(prop), 1);
  }
  if (checker.isArrayType(root) || root.isUnion()) visit(root, 0);
  return found;
}

function isModel(type: ts.Type): boolean {
  return (
    (type.flags & ts.TypeFlags.Object) !== 0 &&
    type.symbol !== undefined &&
    type.symbol.escapedName !== ts.InternalSymbolName.Class &&
    (type.symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.Class)) !== 0 &&
    (type.symbol.declarations ?? []).some((declaration) => {
      const file = declaration.getSourceFile();
      return !file.isDeclarationFile && !file.fileName.includes("/node_modules/");
    })
  );
}

function fnv(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = canonical((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

interface ParamsReads {
  permit?: { key?: string; members: Map<string, string>; names: string[] };
  scalars: Map<string, { params: ts.Type; node: ts.Node; fallback: string; required: boolean }>;
  inner: Map<string, Set<string>>;
  permitInner: Set<string>;
  permitKeys: Set<string>;
  keys: Set<string>;
  binary: string[][];
  raw?: { json: boolean; type?: ts.Type; node: ts.Node };
}

const READS = new Set(["get", "fetch", "require"]);

function findParams(checker: ts.TypeChecker, method: ts.MethodDeclaration): ParamsReads {
  const klass = method.parent;
  const seen = new Set<ts.Node>();
  const reads: ParamsReads = {
    scalars: new Map(),
    inner: new Map(),
    permitInner: new Set(),
    permitKeys: new Set(),
    keys: new Set(),
    binary: [],
  };
  const literalKey = (node: ts.CallExpression): string | undefined =>
    node.arguments.length >= 1 && ts.isStringLiteralLike(node.arguments[0])
      ? node.arguments[0].text
      : undefined;
  const bound = (node: ts.Expression): ts.Expression | undefined => {
    if (!ts.isIdentifier(node)) return node;
    const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration;
    return declaration && ts.isVariableDeclaration(declaration)
      ? declaration.initializer
      : undefined;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (
      ts.isPropertyAccessExpression(node) &&
      (node.name.text === "body" || node.name.text === "rawPost") &&
      (ts.isPropertyAccessExpression(node.expression) || ts.isIdentifier(node.expression)) &&
      (ts.isIdentifier(node.expression) ? node.expression : node.expression.name).text === "request"
    ) {
      reads.raw ??= rawRead(checker, node);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const receiver = bound(callee.expression);
      const nested =
        receiver !== undefined &&
        ts.isCallExpression(receiver) &&
        ts.isPropertyAccessExpression(receiver.expression) &&
        READS.has(receiver.expression.name.text);
      const onPermit =
        receiver !== undefined &&
        ts.isCallExpression(receiver) &&
        ts.isPropertyAccessExpression(receiver.expression) &&
        (receiver.expression.name.text === "permit" ||
          (receiver.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
            receiver.expression.name.text.endsWith("Params")));
      if (onPermit && READS.has(callee.name.text)) {
        const inner = literalKey(node);
        if (inner !== undefined) {
          reads.permitKeys.add(inner);
          if (
            callee.name.text === "require" ||
            (callee.name.text === "fetch" && node.arguments.length === 1)
          ) {
            reads.permitInner.add(inner);
          }
        }
      }
      if (nested && READS.has(callee.name.text)) {
        const outer = literalKey(receiver);
        const inner = literalKey(node);
        if (
          outer !== undefined &&
          inner !== undefined &&
          (callee.name.text === "require" ||
            (callee.name.text === "fetch" && node.arguments.length === 1))
        ) {
          reads.inner.set(outer, (reads.inner.get(outer) ?? new Set()).add(inner));
        }
      }
      if (
        READS.has(callee.name.text) &&
        !nested &&
        !onPermit &&
        isParameters(checker.getTypeAtLocation(callee.expression))
      ) {
        const key = literalKey(node);
        const parent = node.parent;
        const permitted =
          ts.isPropertyAccessExpression(parent) &&
          parent.name.text === "permit" &&
          ts.isCallExpression(parent.parent);
        if (key !== undefined) {
          reads.keys.add(key);
          if (!permitted) {
            const params = checker.getTypeAtLocation(callee.expression);
            const fallback = checker.typeToString(checker.getTypeAtLocation(node), node, SCOPED);
            const required =
              callee.name.text === "require" ||
              (callee.name.text === "fetch" && node.arguments.length === 1);
            const prior = reads.scalars.get(key);
            reads.scalars.set(key, {
              params,
              node,
              fallback,
              required: required || prior?.required === true,
            });
          }
        }
      }
      if (callee.name.text === "permit" && reads.permit === undefined) {
        const type = checker.getTypeAtLocation(node);
        const receiver = bound(callee.expression);
        const key =
          receiver !== undefined &&
          ts.isCallExpression(receiver) &&
          ts.isPropertyAccessExpression(receiver.expression) &&
          receiver.expression.name.text === "require" &&
          receiver.arguments.length === 1
            ? literalKey(receiver)
            : undefined;
        const path = key === undefined ? [] : [key];
        const members = paramsMembers(checker, type, node, path, reads.binary);
        if (members !== undefined) {
          const names = checker
            .getTypeArguments(type as ts.TypeReference)[0]
            .getProperties()
            .map((prop) => prop.name);
          reads.permit = {
            key,
            members: new Map(names.map((name, i) => [name, members[i]])),
            names: key === undefined ? names : [key],
          };
        }
      }
      if (
        callee.expression.kind === ts.SyntaxKind.ThisKeyword &&
        callee.name.text.endsWith("Params") &&
        ts.isClassLike(klass)
      ) {
        for (const member of klass.members) {
          if (
            ts.isMethodDeclaration(member) &&
            member.body &&
            !seen.has(member) &&
            member.name.getText() === callee.name.text
          ) {
            seen.add(member);
            ts.forEachChild(member.body, visit);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  seen.add(method);
  if (method.body) ts.forEachChild(method.body, visit);
  return reads;
}

function rawRead(checker: ts.TypeChecker, read: ts.Node, depth = 0): ParamsReads["raw"] {
  let node: ts.Node = read;
  while (node.parent && !ts.isStatement(node.parent)) {
    node = node.parent;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "parse" &&
      checker.getSymbolAtLocation(node.expression.expression)?.name === "JSON" &&
      node.arguments[0] !== undefined &&
      node.arguments[0].pos <= read.pos &&
      read.end <= node.arguments[0].end
    ) {
      let parsed: ts.Node = node;
      while (ts.isParenthesizedExpression(parsed.parent)) parsed = parsed.parent;
      const outer = parsed.parent;
      const declared =
        ts.isAsExpression(outer) || ts.isSatisfiesExpression(outer)
          ? outer.type
          : ts.isVariableDeclaration(outer)
            ? outer.type
            : undefined;
      if (declared === undefined) return { json: true, node };
      const type = checker.getTypeFromTypeNode(declared);
      return type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)
        ? { json: true, node }
        : { json: true, type, node: declared };
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && depth < 4) {
      const name = node.name;
      const binding = checker.getSymbolAtLocation(name);
      let scope: ts.Node = node;
      while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
      let found: ParamsReads["raw"];
      const visit = (inner: ts.Node): void => {
        if (found?.json) return;
        if (
          ts.isIdentifier(inner) &&
          inner !== name &&
          checker.getSymbolAtLocation(inner) === binding
        ) {
          const use = rawRead(checker, inner, depth + 1);
          if (use?.json) found = use;
        }
        ts.forEachChild(inner, visit);
      };
      visit(scope);
      if (found) return found;
    }
  }
  return { json: false, node: read };
}

function isParameters(type: ts.Type): boolean {
  return type.symbol?.name === "Parameters" && (type.flags & ts.TypeFlags.Object) !== 0;
}

function propertyShape(
  checker: ts.TypeChecker,
  params: ts.Type,
  key: string,
  node: ts.Node,
  binary: string[][],
  required: ReadonlySet<string>,
): string | undefined {
  if (!isParameters(params)) return undefined;
  const [shape] = checker.getTypeArguments(params as ts.TypeReference);
  const prop = shape?.getProperty(key);
  if (!prop) return undefined;
  const type = checker.getTypeOfSymbol(prop);
  return (
    paramsShape(checker, type, node, [key], binary) ??
    uploadShape(checker, type, [key], binary) ??
    optionalMembers(checker, type, node, required) ??
    checker.typeToString(type, node, SCOPED)
  );
}

function paramsMembers(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  path: string[],
  binary: string[][],
): string[] | undefined {
  if (!isParameters(type)) return undefined;
  const [shape] = checker.getTypeArguments(type as ts.TypeReference);
  if (!shape) return undefined;
  return shape.getProperties().map((prop) => {
    const propType = checker.getTypeOfSymbol(prop);
    let text = paramsShape(checker, propType, node, [...path, prop.name], binary);
    if (text === undefined) text = uploadShape(checker, propType, [...path, prop.name], binary);
    text ??= checker.typeToString(propType, node, SCOPED);
    return `${JSON.stringify(prop.name)}?: ${text}`;
  });
}

function paramsShape(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  path: string[],
  binary: string[][],
): string | undefined {
  if (checker.isArrayType(type)) {
    const element = checker.getTypeArguments(type as ts.TypeReference)[0];
    const inner = paramsShape(checker, element, node, [...path, "[]"], binary);
    return inner === undefined ? undefined : `(${inner})[]`;
  }
  if (type.isUnion()) {
    const arms = type.types.map((arm) => paramsShape(checker, arm, node, path, binary));
    return arms.some((arm) => arm === undefined) ? undefined : arms.join(" | ");
  }
  const members = paramsMembers(checker, type, node, path, binary);
  return members === undefined ? undefined : `{ ${members.join("; ")} }`;
}

function uploadShape(
  checker: ts.TypeChecker,
  type: ts.Type,
  path: string[],
  binary: string[][],
): string | undefined {
  const arms = type.isUnion()
    ? type.types.filter((arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)))
    : [type];
  if (arms.length !== 1) return undefined;
  const [arm] = arms;
  if (checker.isArrayType(arm)) {
    const element = checker.getTypeArguments(arm as ts.TypeReference)[0];
    const inner = uploadShape(checker, element, [...path, "[]"], binary);
    return inner === undefined ? undefined : `${inner}[]`;
  }
  if (arm.symbol?.name !== "UploadedFile") return undefined;
  binary.push(path);
  return "string";
}

function optionalMembers(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  required: ReadonlySet<string> = new Set(),
): string | undefined {
  const arms = type.isUnion()
    ? type.types.filter((arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)))
    : [type];
  if (arms.length !== 1) return undefined;
  const [arm] = arms;
  if (
    !(arm.flags & ts.TypeFlags.Object) ||
    !((arm as ts.ObjectType).objectFlags & ts.ObjectFlags.Anonymous) ||
    arm.getCallSignatures().length > 0
  ) {
    return undefined;
  }
  const props = checker.getPropertiesOfType(arm);
  if (props.length === 0) return undefined;
  const members = props.map((prop) => {
    const propType = checker.getTypeOfSymbol(prop);
    const text =
      optionalMembers(checker, propType, node) ?? checker.typeToString(propType, node, SCOPED);
    return `${JSON.stringify(prop.name)}${required.has(prop.name) ? "" : "?"}: ${text}`;
  });
  return `{ ${members.join("; ")} }`;
}

function propertyName(name: ts.PropertyName | undefined): string | undefined {
  return name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) ? name.text : undefined;
}

function binaryFormat(schema: unknown, paths: readonly string[][]): unknown {
  for (const path of paths) {
    let node = schema as { properties?: Record<string, unknown>; items?: unknown } | undefined;
    for (const key of path) {
      node = (key === "[]" ? node?.items : node?.properties?.[key]) as typeof node;
    }
    if (node !== undefined) Object.assign(node, { format: "binary" });
  }
  return schema;
}

export function openapiChanges(
  committed: Record<string, unknown>,
  generated: Record<string, unknown>,
): string[] {
  const changes: string[] = [];
  const entries = (document: Record<string, unknown>): Map<string, string> => {
    const map = new Map<string, string>();
    const paths = (document.paths ?? {}) as Record<string, Record<string, unknown>>;
    for (const [path, ops] of Object.entries(paths)) {
      for (const [verb, op] of Object.entries(ops)) {
        map.set(`${verb.toUpperCase()} ${path}`, JSON.stringify(canonical(op)));
      }
    }
    const schemas = ((document.components ?? {}) as { schemas?: Record<string, unknown> }).schemas;
    for (const [name, schema] of Object.entries(schemas ?? {})) {
      map.set(`components.schemas.${name}`, JSON.stringify(canonical(schema)));
    }
    for (const key of Object.keys(document)) {
      if (key !== "paths" && key !== "components")
        map.set(key, JSON.stringify(canonical(document[key])));
    }
    return map;
  };
  const before = entries(committed);
  const after = entries(generated);
  for (const [key, value] of before) {
    if (!after.has(key)) changes.push(`- ${key}`);
    else if (after.get(key) !== value) changes.push(`~ ${key}`);
  }
  for (const key of after.keys()) if (!before.has(key)) changes.push(`+ ${key}`);
  return changes;
}

function findAction(
  program: ts.Program,
  controller: string,
  action: string,
): ts.MethodDeclaration | undefined {
  const className = `${camelize(controller.split("/").at(-1)!)}Controller`;
  const file = `/controllers/${controller.replace(/_/g, "-")}-controller`;
  const methodName = camelize(action, false);
  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue;
    if (sourceFile.fileName.replace(/\.[cm]?[jt]s$/, "").endsWith(file) === false) continue;
    for (const statement of sourceFile.statements) {
      if (!ts.isClassDeclaration(statement) || statement.name?.text !== className) continue;
      for (const member of statement.members) {
        if (ts.isMethodDeclaration(member) && member.name.getText(sourceFile) === methodName) {
          return member;
        }
      }
    }
  }
  return undefined;
}

function findRenders(
  checker: ts.TypeChecker,
  method: ts.MethodDeclaration,
  where: string,
  warnings: string[],
  bare: Map<string, boolean>,
): Map<string, Render[]> {
  const renders = new Map<string, Render[]>();
  const statuses = (node: ts.Expression): string[] => {
    const codes = statusCodes(checker, node);
    if (codes.includes("default")) {
      warnings.push(`${where}: status ${node.getText()} is not a known status code`);
    }
    return codes;
  };
  const helpers = new Set<ts.MethodDeclaration>([method]);
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "render" &&
      node.arguments.length > 0 &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      let json: ts.Expression | undefined;
      let codes = ["200"];
      for (const prop of node.arguments[0].properties) {
        if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
        if (prop.name.text === "json") json = prop.initializer;
        if (prop.name.text === "status") codes = statuses(prop.initializer);
      }
      if (json) {
        const instances = instantiated(checker, checker.getTypeAtLocation(json), json, helpers);
        for (const status of codes) {
          const types = renders.get(status) ?? [];
          for (const type of instances) {
            if (!types.some((render) => render.type === type)) types.push({ type, node: json });
          }
          renders.set(status, types);
        }
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "head" &&
      node.arguments.length > 0
    ) {
      const options = node.arguments[1];
      const location =
        options !== undefined &&
        ts.isObjectLiteralExpression(options) &&
        options.properties.some((prop) => propertyName(prop.name) === "location");
      for (const status of statuses(node.arguments[0])) bare.set(status, location);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "redirectTo"
    ) {
      const status = (options: ts.Expression | undefined): ts.Expression | undefined => {
        if (options === undefined || !ts.isObjectLiteralExpression(options)) return undefined;
        const prop = options.properties.find(
          (member) => ts.isPropertyAssignment(member) && propertyName(member.name) === "status",
        );
        return prop && ts.isPropertyAssignment(prop) ? prop.initializer : undefined;
      };
      const given = status(node.arguments[0]) ?? status(node.arguments[1]);
      const codes = given === undefined ? ["302"] : statuses(given);
      for (const status of codes) bare.set(status, true);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword
    ) {
      const helper = checker.getSymbolAtLocation(node.expression)?.valueDeclaration;
      if (helper && ts.isMethodDeclaration(helper) && helper.body && !helpers.has(helper)) {
        helpers.add(helper);
        ts.forEachChild(helper.body, visit);
      }
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) ts.forEachChild(method.body, visit);
  return renders;
}

function instantiated(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  helpers: ReadonlySet<ts.MethodDeclaration>,
  seen = new Set<ts.Type>(),
): ts.Type[] {
  if (!(type.flags & ts.TypeFlags.TypeParameter)) return [type];
  if (seen.has(type)) return [];
  seen.add(type);
  let fn: ts.Node | undefined = node.parent;
  while (
    fn &&
    !(
      ts.isFunctionLike(fn) && fn.typeParameters?.some((p) => checker.getTypeAtLocation(p) === type)
    )
  ) {
    fn = fn.parent;
  }
  if (!fn) return [type];
  let callee: ts.Symbol | undefined;
  if (ts.isArrowFunction(fn) && ts.isVariableDeclaration(fn.parent)) {
    callee = checker.getSymbolAtLocation(fn.parent.name);
  } else if (ts.isMethodDeclaration(fn)) {
    callee = checker.getSymbolAtLocation(fn.name);
  } else {
    return [type];
  }
  const index = fn.parameters.findIndex(
    (param) => param.type && checker.getTypeAtLocation(param.type) === type,
  );
  const found: ts.Type[] = [];
  let called = false;
  const visit = (inner: ts.Node): void => {
    if (
      ts.isCallExpression(inner) &&
      checker.getSymbolAtLocation(inner.expression) === callee &&
      inner.arguments[index] !== undefined
    ) {
      called = true;
      const argument = inner.arguments[index];
      found.push(
        ...instantiated(checker, checker.getTypeAtLocation(argument), argument, helpers, seen),
      );
    }
    ts.forEachChild(inner, visit);
  };
  if (index !== -1) {
    for (const helper of helpers) if (helper.body) visit(helper.body);
  }
  return called ? found : [type];
}

function statusCodes(checker: ts.TypeChecker, node: ts.Expression): string[] {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (ts.isConditionalExpression(node)) {
    return [
      ...new Set([...statusCodes(checker, node.whenTrue), ...statusCodes(checker, node.whenFalse)]),
    ];
  }
  if (ts.isNumericLiteral(node) || ts.isStringLiteralLike(node))
    return [statusCode(ts.isNumericLiteral(node) ? Number(node.text) : node.text)];
  const type = checker.getTypeAtLocation(node);
  const members = type.isUnion() ? type.types : [type];
  if (!members.every((member) => member.isNumberLiteral() || member.isStringLiteral())) {
    return ["default"];
  }
  return [...new Set(members.map((member) => statusCode(member.value)))];
}

function statusCode(value: string | number): string {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 100 && value <= 599 ? String(value) : "default";
  }
  try {
    return String(rackStatusCode(value));
  } catch {
    return "default";
  }
}

function openapiPath(path: string): string {
  let required = path;
  while (OPTIONAL.test(required)) required = required.replace(OPTIONAL, "");
  return required.replace(/[:*](\w+)/g, "{$1}");
}

function pathParameters(path: string): Record<string, unknown>[] {
  return [...openapiPath(path).matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
}

function generateSchemas(
  program: ts.Program,
  sources: readonly { file: ts.SourceFile; text: string }[],
  plugins: readonly TscPlugin[],
): Record<string, Schema> {
  const options = program.getCompilerOptions();
  const host = ts.createCompilerHost(options, true);
  const readFile = host.readFile.bind(host);
  const virtual = new Map<string, string>();
  for (const { file, text } of sources) {
    const name = file.fileName;
    const current = virtual.get(name) ?? readFile(name);
    if (current !== undefined) virtual.set(name, `${current}\n${text}`);
  }
  const getSourceFile = host.getSourceFile.bind(host);
  host.readFile = (name) => virtual.get(name) ?? readFile(name);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    virtual.has(name)
      ? ts.createSourceFile(name, virtual.get(name)!, languageVersion, true)
      : getSourceFile(name, languageVersion, ...rest);
  const typed = createVirtualizedProgram({
    rootNames: program.getRootFileNames(),
    options,
    plugins,
    host,
  });
  const config: CompletedConfig = {
    ...DEFAULT_CONFIG,
    additionalProperties: true,
    expose: "none",
    topRef: false,
    jsDoc: "none",
    skipTypeCheck: true,
  };
  const generator = new SchemaGenerator(
    typed,
    createParser(typed, config),
    createFormatter(config),
    config,
  );
  const schemas: Record<string, Schema> = {};
  for (const fileName of virtual.keys()) {
    const sourceFile = typed.getSourceFile(fileName)!;
    const unresolved = new Set(
      ts
        .getPreEmitDiagnostics(typed, sourceFile)
        .map((d) => sourceFile.getLineAndCharacterOfPosition(d.start ?? 0).line),
    );
    for (const statement of sourceFile.statements) {
      if (!ts.isTypeAliasDeclaration(statement) || !statement.name.text.startsWith(ALIAS)) continue;
      if (unresolved.has(sourceFile.getLineAndCharacterOfPosition(statement.getStart()).line))
        continue;
      let generated: Schema;
      try {
        generated = generator.createSchemaFromNodes([statement]);
      } catch {
        continue;
      }
      const {
        $schema: _,
        definitions,
        ...schema
      } = JSON.parse(JSON.stringify(generated)) as Schema;
      schemas[statement.name.text] =
        definitions && Object.keys(definitions).length > 0 ? { ...schema, definitions } : schema;
    }
  }
  return schemas;
}

export async function buildOpenapi(
  opts: { cwd: string; project?: string; output?: string; check?: boolean; client?: boolean } = {
    cwd: ".",
  },
): Promise<OpenapiResult> {
  const path = getPath();
  const fs = getFs();
  const cwd = path.resolve(opts.cwd);
  const actionpack = "@blazetrails/actionpack";
  const { RoutesInspector } = (await import(actionpack)) as {
    RoutesInspector: new (routes: Iterable<unknown>) => {
      format(formatter: OpenapiFormatter): OpenapiRoute[];
    };
  };
  for (const ext of ["ts", "js"]) {
    const application = path.join(cwd, `config/application.${ext}`);
    if (await fs.exists(application)) {
      await import(path.pathToFileURL!(application).href);
      break;
    }
  }
  const application = TopLevel.Trails?.application;
  if (application && !application.initialized()) await application.initializeBang();
  if (application && (await application.reloadRoutesUnlessLoaded()) === false) {
    for (const ext of ["ts", "js"]) {
      const routesFile = path.join(cwd, `config/routes.${ext}`);
      if (await fs.exists(routesFile)) {
        await rbFLoad(routesFile);
        break;
      }
    }
  }
  const routeSet = (
    application as { routes?(): { routes(): Iterable<unknown> } } | undefined
  )?.routes?.();
  const routes = routeSet
    ? new RoutesInspector(routeSet.routes()).format(new OpenapiFormatter())
    : [];
  const configPath = path.resolve(cwd, opts.project ?? "tsconfig.json");
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, path.dirname(configPath));
  const plugins = await modelsPlugins(cwd, parsed.fileNames);
  const program = createVirtualizedProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    plugins,
  });
  const result = openapiDocument(program, routes, undefined, plugins);
  const output = path.resolve(cwd, opts.output ?? "tmp/openapi.json");
  const text = JSON.stringify(result.document, null, 2) + "\n";
  const client = path.join(cwd, "app/javascript/api.generated.ts");
  const clientText = openapiClient(result.document);
  if (opts.check) {
    const committed = (await fs.exists(output)) ? await fs.readFile(output, "utf8") : undefined;
    const changes =
      committed === text
        ? []
        : committed === undefined
          ? [`+ ${output}`]
          : openapiChanges(JSON.parse(committed) as Record<string, unknown>, result.document);
    if (committed !== undefined && committed !== text && changes.length === 0) {
      changes.push("~ formatting");
    }
    if (opts.client) {
      const committedClient = (await fs.exists(client))
        ? await fs.readFile(client, "utf8")
        : undefined;
      if (committedClient === undefined) changes.push(`+ ${client}`);
      else if (committedClient !== clientText) changes.push(`~ ${client}`);
    }
    return { ...result, output, changes };
  }
  await fs.mkdir!(path.dirname(output), { recursive: true });
  await fs.writeFile!(output, text);
  if (opts.client) {
    await fs.mkdir!(path.dirname(client), { recursive: true });
    await fs.writeFile!(client, clientText);
  }
  return { ...result, output };
}
